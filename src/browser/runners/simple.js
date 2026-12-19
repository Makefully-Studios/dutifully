import {applyServiceAuth} from '../../helpers/applyServiceAuth.js';
import {runYap} from '../../yap/fetchYap.js';
import {packDirectory, packFiles} from '../packVfs.js';
import {leafName, pathJoin} from '../paths.js';
import {writeResults} from '../writeResults.js';
import {createBrowserSkipIo} from '../skipIo.js';
import {
    loadManifest,
    saveManifest,
    mergeManifest,
    createManifest,
    resolveManifestPath
} from '../../helpers/manifest.js';
import {
    assessBuiltUnits,
    collectManifestUpdates,
    rebuildPostWriteUnits,
    buildTranslateSkip,
    buildClassfullySkip,
    buildRasterizeSkip,
    buildFfmpegSkip,
    buildMetadataSkip
} from '../../helpers/serviceSkip.js';
import {fileOptionsFor, MATRIX_EXTS} from '../../helpers/predictOutputs.js';

/**
 * Browser runners for translate, metadata, classfully, rasterize, and ffmpeg.
 * Manifest-only skip checks via the shared helper.
 */

const
    persistBrowserManifest = async ({
        fsPort,
        manifestPath,
        manifest,
        service,
        units,
        hashKey,
        stale
    }) => {
        const
            wanted = stale?.length ? new Set(stale) : null,
            written = units.filter((unit) => !wanted || wanted.has(unit.id)),
            updates = collectManifestUpdates(written, hashKey);

        if (!Object.keys(updates).length) {
            return;
        }

        await saveManifest(
            fsPort,
            manifestPath,
            mergeManifest(manifest ?? createManifest(service), updates, [], service)
        );
    },
    assessJobSkip = async ({
        fsPort,
        output,
        config,
        contents,
        cheerfullyService,
        build
    }) => {
        const
            io = createBrowserSkipIo(fsPort, output),
            built = await build(io),
            manifestPath = resolveManifestPath({service: cheerfullyService, config, contents}),
            manifest = await loadManifest(fsPort, manifestPath),
            assessed = await assessBuiltUnits({
                units: built.units,
                manifest,
                io
            });

        return {
            io,
            built,
            manifestPath,
            manifest,
            assessed
        };
    },
    runSkipped = (message) => {
        console.warn(message);
        return {skipped: true};
    },
    runDirectorySkipJob = async ({
        cheerfullyService,
        jobConfig,
        contents,
        fsPort,
        zip,
        fetchImpl,
        onStatus,
        kind,
        skipMessage,
        build
    }) => {
        const
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            output = config.output || './output/',
            src = config.src,
            skip = await assessJobSkip({
                fsPort,
                output,
                config,
                contents,
                cheerfullyService,
                build: (io) => build({config, io})
            });

        if (skip.assessed.current) {
            return runSkipped(skipMessage);
        }

        const
            stale = skip.assessed.stale,
            partial = stale.length > 0 && stale.length < skip.built.units.length;
        let
            extraFiles = {};

        if (src) {
            extraFiles = (partial || (stale.length && stale.length === skip.built.units.length))
                ? await packFiles(fsPort, stale.length ? stale : await skip.io.listFiles(src), {
                    root: src,
                    basenameEntries: false
                })
                : await packDirectory(fsPort, src);
        }

        if (kind === 'classfully' && src && stale.length) {
            for (const name of stale) {
                const
                    merged = {...(config.options || {}), ...fileOptionsFor(config.files, name)};

                if (typeof merged.seed === 'string' && merged.seed.toLowerCase().endsWith('.css')) {
                    extraFiles[merged.seed] = await fsPort.readBytes(pathJoin(src, merged.seed));
                }
            }
        }

        if (partial && config.files && typeof config.files === 'object') {
            const
                next = {};

            for (const key of Object.keys(config.files)) {
                const
                    match = stale.find((name) => (
                        name === key
                        || name.endsWith(`/${key}`)
                        || leafName(name).replace(/\.[^.]+$/, '') === key
                    ));

                if (match) {
                    next[key] = config.files[key];
                }
            }
            config.files = next;
        }

        const
            yapResult = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                submitHeaders: contents.submitHeaders,
                service: cheerfullyService,
                config,
                extraFiles,
                zip,
                fetchImpl,
                onStatus
            });

        await writeResults(fsPort, output, yapResult.files);

        const
            units = (kind === 'ffmpeg')
                ? await rebuildPostWriteUnits({kind, config, io: skip.io, units: skip.built.units})
                : skip.built.units;

        await persistBrowserManifest({
            fsPort,
            manifestPath: skip.manifestPath,
            manifest: skip.manifest,
            service: cheerfullyService,
            units,
            hashKey: skip.built.hashKey,
            stale
        });

        console.log(`Cheerfully completed "${contents.id}-${cheerfullyService}"`);
        return {
            skipped: false,
            generated: stale,
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    },
    runClassfullyJob = (ctx) => runDirectorySkipJob({
        ...ctx,
        kind: 'classfully',
        skipMessage: 'All classfully outputs already up to date.',
        build: buildClassfullySkip
    }),
    runRasterizeJob = (ctx) => runDirectorySkipJob({
        ...ctx,
        kind: 'rasterize',
        skipMessage: 'All rasterize outputs already up to date.',
        build: buildRasterizeSkip
    }),
    runFfmpegJob = (ctx) => runDirectorySkipJob({
        ...ctx,
        kind: 'ffmpeg',
        skipMessage: 'All ffmpeg outputs already up to date.',
        build: buildFfmpegSkip
    }),
    runTranslateJob = async ({
        cheerfullyService,
        jobConfig,
        contents,
        fsPort,
        zip,
        fetchImpl,
        onStatus
    }) => {
        const
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            output = config.output || './output/',
            scriptPath = config.script,
            extraFiles = {};
        let
            matrixMode = false,
            matrixPath = null;

        if (scriptPath) {
            const
                base = leafName(scriptPath),
                ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1).toLowerCase() : '',
                stem = base.replace(/\.[^.]+$/, '');

            config.basename = config.basename ?? stem;

            if (!config.format && !config.exports) {
                config.format = MATRIX_EXTS.has(ext) ? ext : 'json';
            }

            if (MATRIX_EXTS.has(ext)) {
                matrixMode = true;
                matrixPath = scriptPath;
                config.matrixFile = base;
                delete config.script;
                extraFiles[base] = await fsPort.readBytes(scriptPath);
            } else {
                const
                    text = await fsPort.readText(scriptPath);

                config.files = {
                    ...(config.files || {}),
                    ...JSON.parse(text)
                };
                delete config.script;
            }
        } else if (config.matrixFile) {
            matrixMode = true;
        }

        const
            skip = await assessJobSkip({
                fsPort,
                output,
                config,
                contents,
                cheerfullyService,
                build: (io) => buildTranslateSkip({
                    config,
                    service: cheerfullyService,
                    io,
                    matrixMode,
                    matrixPath
                })
            });

        if (skip.assessed.current) {
            return runSkipped('All translate outputs already up to date.');
        }

        if (!matrixMode && skip.assessed.stale.length) {
            config.languages = [...skip.assessed.stale];
        }

        const
            yapResult = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                submitHeaders: contents.submitHeaders,
                service: cheerfullyService,
                config,
                extraFiles,
                zip,
                fetchImpl,
                onStatus
            });

        await writeResults(fsPort, output, yapResult.files);
        await persistBrowserManifest({
            fsPort,
            manifestPath: skip.manifestPath,
            manifest: skip.manifest,
            service: cheerfullyService,
            units: skip.built.units,
            hashKey: skip.built.hashKey,
            stale: skip.assessed.stale
        });
        console.log(`Cheerfully completed "${contents.id}-${cheerfullyService}"`);
        return {
            skipped: false,
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    },
    runMetadataJob = async ({
        cheerfullyService,
        jobConfig,
        contents,
        fsPort,
        zip,
        fetchImpl,
        onStatus,
        mediaFiles = []
    }) => {
        const
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            output = config.output || './output/',
            src = config.src,
            skip = await assessJobSkip({
                fsPort,
                output,
                config,
                contents,
                cheerfullyService: 'metadata',
                build: (io) => buildMetadataSkip({config, io, mediaFiles})
            });

        if (skip.assessed.current) {
            return runSkipped('All metadata outputs already up to date.');
        }

        const
            stale = skip.assessed.stale;
        let
            extraFiles = {};

        if (stale.length && config.files) {
            const
                next = {};

            for (const name of stale) {
                if (config.files[name]) {
                    next[name] = config.files[name];
                }
            }
            config.files = next;
        }

        if (mediaFiles.length) {
            for (const {path: filePath, name} of mediaFiles) {
                if (!stale.length || stale.includes(name)) {
                    extraFiles[name || leafName(filePath)] = await fsPort.readBytes(filePath);
                }
            }
        } else if (src) {
            extraFiles = stale.length
                ? await packFiles(fsPort, stale, {root: src, basenameEntries: false})
                : await packDirectory(fsPort, src);
        }

        const
            yapResult = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                submitHeaders: contents.submitHeaders,
                service: 'metadata',
                config,
                extraFiles,
                zip,
                fetchImpl,
                onStatus
            });

        await writeResults(fsPort, output, yapResult.files);

        const
            units = await rebuildPostWriteUnits({
                kind: 'metadata',
                config,
                io: skip.io,
                units: skip.built.units,
                mediaFiles
            });

        await persistBrowserManifest({
            fsPort,
            manifestPath: skip.manifestPath,
            manifest: skip.manifest,
            service: 'metadata',
            units,
            hashKey: skip.built.hashKey,
            stale
        });
        console.log(`Cheerfully completed "${contents.id}-metadata"`);
        return {
            skipped: false,
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    };

export {
    runClassfullyJob,
    runRasterizeJob,
    runFfmpegJob,
    runTranslateJob,
    runMetadataJob
};
