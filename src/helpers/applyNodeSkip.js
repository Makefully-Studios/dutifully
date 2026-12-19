import path from 'node:path';
import {createNodeFs} from '../ports/nodeFs.js';
import {ensureDir} from './dirs.js';
import {
    createManifest,
    loadManifest,
    mergeManifest,
    resolveManifestPath,
    saveManifest
} from './manifest.js';
import {assessBuiltUnits, collectManifestUpdates, rebuildPostWriteUnits} from './serviceSkip.js';
import {createNodeSkipIo} from './nodeSkipIo.js';

const
    applyNodeSkip = async (handler, {
        kind,
        output,
        skipMessage,
        build,
        needsSrcOutput = true
    }) => {
        const
            {config, contents, service} = handler,
            src = config.src;

        if (needsSrcOutput && (!src || !output)) {
            console.warn(`${service} difference check needs src and output; running all.`);
            return null;
        }

        if (output) {
            await ensureDir(output);
        }

        const
            fsPort = handler.fsPort ?? createNodeFs(),
            io = createNodeSkipIo(output),
            built = await build(io),
            manifestPath = resolveManifestPath({service, config, contents}),
            manifest = await loadManifest(fsPort, manifestPath),
            assessed = await assessBuiltUnits({
                units: built.units,
                manifest,
                io
            });

        handler.fsPort = fsPort;
        handler.manifest = manifest;
        handler.manifestPath = manifestPath;
        handler.skipKind = kind;
        handler.skipUnits = built.units;
        handler.skipHashKey = built.hashKey;
        handler.skipIo = io;

        if (assessed.current) {
            throw new Error(skipMessage);
        }

        handler.differenceOnly = assessed.stale.length > 0 && assessed.stale.length < built.units.length
            ? true
            : Boolean(assessed.stale.length);
        handler.updateList = assessed.stale;
        handler.presentList = assessed.present;

        if (!built.units.length) {
            handler.differenceOnly = false;
            handler.updateList = null;
        }

        return assessed;
    },
    archiveListedFiles = (archive, root, names = []) => {
        for (const name of names) {
            archive.file(path.join(root, name), {name});
        }
    },
    persistNodeSkipManifest = async (handler, {kind, mediaFiles = []} = {}) => {
        const
            {config, contents, service, fsPort, skipHashKey} = handler,
            output = config.output,
            io = handler.skipIo ?? createNodeSkipIo(output);
        let
            units = handler.skipUnits ?? [];

        if (kind === 'ffmpeg' || kind === 'metadata') {
            units = await rebuildPostWriteUnits({
                kind,
                config,
                io,
                units,
                mediaFiles
            });
            handler.skipUnits = units;
        }

        const
            stale = new Set(handler.updateList ?? units.map((unit) => unit.id)),
            written = units.filter((unit) => !handler.updateList || stale.has(unit.id)),
            updates = collectManifestUpdates(written, skipHashKey);

        if (!Object.keys(updates).length) {
            return;
        }

        const
            pathForManifest = handler.manifestPath ?? resolveManifestPath({service, config, contents}),
            next = mergeManifest(
                handler.manifest ?? createManifest(service),
                updates,
                [],
                service
            );

        await saveManifest(fsPort ?? createNodeFs(), pathForManifest, next);
        handler.manifest = next;
        handler.manifestPath = pathForManifest;
    };

export {
    applyNodeSkip,
    archiveListedFiles,
    persistNodeSkipManifest
};
