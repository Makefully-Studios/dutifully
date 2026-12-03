/**
 * Browser sharp / packfully / stackfully — manifest-only diffs + VFS uploads.
 */

const
    {applyServiceAuth} = require('../../helpers/applyServiceAuth'),
    {
        loadManifest,
        saveManifest,
        mergeManifest,
        createManifest,
        resolveManifestPath
    } = require('../../helpers/manifest'),
    {resolveJobExports} = require('../../helpers/jobExports'),
    {runYap} = require('../../yap/fetchYap'),
    {packDirectory, packFiles, listAllFiles} = require('../packVfs'),
    {pathJoin, leafName} = require('../paths'),
    {hashFile} = require('../hashBytes'),
    {hashPayload} = require('../hashPayload'),
    {predictSharpOutputs} = require('../predictSharp'),
    {assessImageOutputsManifest} = require('../imageDiff'),
    {writeResults} = require('../writeResults'),
    manifestUpdatesFor = (files, inputHash, hashKey) => {
        const
            updates = {};

        for (const name of files) {
            if (inputHash) {
                updates[name] = {hash: inputHash, key: hashKey};
            }
        }

        return updates;
    },
    HASH_KEYS = {
        sharp: 'CheerfullySharpHash',
        packfully: 'CheerfullyPackfullyHash',
        stackfully: 'CheerfullyStackfullyHash'
    },
    IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'tiff', 'tif', 'gif']),
    isImage = (name) => IMAGE_EXTS.has(leafName(name).split('.').pop()?.toLowerCase()),
    RESIZE_KEYS = ['width', 'height', 'fit', 'withoutEnlargement', 'position', 'background', 'kernel'],
    normalizeOptions = (opts = {}) => {
        const
            out = {...opts},
            flat = {};

        for (const key of RESIZE_KEYS) {
            if (out[key] != null) {
                flat[key] = out[key];
                delete out[key];
            }
        }
        if (Object.keys(flat).length) {
            out.resize = {...(out.resize || {}), ...flat};
        }
        return out;
    },
    fileOptionsFor = (fileOptions, name) => {
        const
            base = leafName(name),
            id = base.replace(/\.[^.]+$/, ''),
            raw = fileOptions[name] ?? fileOptions[base] ?? fileOptions[id];

        if (raw == null || typeof raw === 'string') {
            return {};
        }
        return raw.options ? {...raw, ...raw.options} : raw;
    },
    packfullyAlias = (format) => {
        const
            id = String(format || 'texturepacker').toLowerCase();

        switch (id) {
        case 'texturepacker':
        case 'json-hash':
        case 'jsonhash':
        case 'pixi':
        case 'phaser-hash':
        case 'phaserhash':
            return 'texturepacker';
        case 'json-array':
        case 'jsonarray':
        case 'phaser-array':
        case 'phaserarray':
            return 'json-array';
        case 'createjs':
        case 'easeljs':
            return 'createjs';
        case 'spine':
        case 'atlas':
            return 'spine';
        default:
            return id;
        }
    },
    listFormats = (job = {}) => {
        const
            raw = job.exports ?? job.format ?? job.options?.format,
            normalizedJob = raw === undefined
                ? job
                : {
                    ...job,
                    exports: (Array.isArray(raw) ? raw : [raw]).map(packfullyAlias),
                    format: undefined
                },
            list = resolveJobExports(normalizedJob, 'packfully', {defaultFormats: ['texturepacker']});

        return [...new Set(list.map(packfullyAlias))];
    },
    collectLayerInputs = (layers = []) => {
        const
            names = [];

        for (const layer of layers) {
            if (typeof layer === 'string') {
                names.push(layer);
            } else if (layer?.input) {
                names.push(layer.input);
            }
        }
        return names;
    },
    existsInOutput = (fsPort, output) => async (name) => {
        try {
            await fsPort.access(pathJoin(output, name));
            return true;
        } catch (e) {
            return false;
        }
    },
    listImageNames = async (fsPort, src) => {
        const
            all = await listAllFiles(fsPort, src);

        return all.filter(isImage).sort();
    },
    runSharpJob = async (ctx) => {
        const
            {cheerfullyService, jobConfig, contents, fsPort, zip, fetchImpl, onStatus} = ctx,
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            {src, output, options = {}, files: fileOptions = {}} = config;

        if (!src || !output) {
            console.warn('Sharp difference check needs src and output; running all.');
        }

        const
            sources = src ? await listImageNames(fsPort, src) : [],
            stale = [],
            updateMap = {},
            hashes = {},
            manifestPath = resolveManifestPath({service: cheerfullyService, config, contents}),
            manifest = await loadManifest(fsPort, manifestPath),
            exists = existsInOutput(fsPort, output);

        for (const name of sources) {
            const
                merged = normalizeOptions({...options, ...fileOptionsFor(fileOptions, name)}),
                inputHash = hashPayload({
                    source: await hashFile(fsPort, pathJoin(src, name)),
                    options: merged
                }),
                expected = predictSharpOutputs(name, merged),
                {current} = await assessImageOutputsManifest({
                    expectedOutputs: expected,
                    inputHash,
                    manifest,
                    exists
                });

            hashes[name] = {inputHash, expected};
            if (!current) {
                stale.push(name);
                updateMap[name] = expected;
            }
        }

        if (sources.length && !stale.length) {
            console.warn('All sharp outputs already up to date.');
            return {skipped: true};
        }

        if (fileOptions && typeof fileOptions === 'object') {
            const
                next = {};

            for (const key of Object.keys(fileOptions)) {
                const
                    match = stale.find((s) => s === key || leafName(s) === leafName(key) ||
                        s.replace(/\.[^.]+$/, '') === key);

                if (match) {
                    next[key] = fileOptions[key];
                }
            }
            config.files = next;
        }

        const
            extraFiles = stale.length
                ? await packFiles(fsPort, stale, {root: src})
                : (src ? await packDirectory(fsPort, src) : {}),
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
            updates = {};

        for (const name of (stale.length ? stale : sources)) {
            const
                info = hashes[name];

            if (info?.inputHash && info.expected?.length) {
                Object.assign(updates, manifestUpdatesFor(info.expected, info.inputHash, HASH_KEYS.sharp));
            }
        }

        if (Object.keys(updates).length) {
            await saveManifest(
                fsPort,
                manifestPath,
                mergeManifest(manifest ?? createManifest(cheerfullyService), updates, [], cheerfullyService)
            );
        }

        return {
            skipped: false,
            generated: stale,
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    },
    runPackfullyJob = async (ctx) => {
        const
            {cheerfullyService, jobConfig, contents, fsPort, zip, fetchImpl, onStatus} = ctx,
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            {src, output, options = {}, format, exports: exportList, files: fileOptions = {}} = config;

        if (!src || !output) {
            console.warn('Packfully difference check needs src and output; running all.');
        }

        const
            sprites = src ? await listImageNames(fsPort, src) : [],
            byteHashes = {};

        for (const name of sprites) {
            byteHashes[name] = await hashFile(fsPort, pathJoin(src, name));
        }

        const
            prefix = options.prefix || config.prefix || 'packed',
            inputHash = hashPayload({
                sprites: byteHashes,
                options,
                formats: listFormats({format, exports: exportList, options}),
                files: fileOptions
            }),
            existing = (await fsPort.list(output || '.'))
                .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.png'))
                .sort(),
            expected = existing.length ? existing : [`${prefix}-0.png`],
            manifestPath = resolveManifestPath({service: cheerfullyService, config, contents}),
            manifest = await loadManifest(fsPort, manifestPath),
            {current} = await assessImageOutputsManifest({
                expectedOutputs: expected,
                inputHash,
                manifest,
                exists: existsInOutput(fsPort, output)
            });

        if (existing.length && current) {
            console.warn('All packfully outputs already up to date.');
            return {skipped: true};
        }

        const
            extraFiles = src ? await packDirectory(fsPort, src) : {},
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
            atlases = (await fsPort.list(output || '.'))
                .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.png')),
            prior = manifest?.entries ?? {},
            remove = Object.keys(prior).filter(
                (name) => name.startsWith(`${prefix}-`) && name.endsWith('.png') && !atlases.includes(name)
            );

        await saveManifest(
            fsPort,
            manifestPath,
            mergeManifest(
                manifest ?? createManifest(cheerfullyService),
                manifestUpdatesFor(atlases, inputHash, HASH_KEYS.packfully),
                remove,
                cheerfullyService
            )
        );

        return {skipped: false, choreId: yapResult.choreId, logs: yapResult.logs};
    },
    runStackfullyJob = async (ctx) => {
        const
            {cheerfullyService, jobConfig, contents, fsPort, zip, fetchImpl, onStatus} = ctx,
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            {src, output, options = {}, outputs = {}, files: fileOptions = {}} = config,
            sourceFiles = src ? await listImageNames(fsPort, src) : [],
            sourceHashes = {},
            staleOutputs = {},
            hashes = {},
            names = Object.keys(outputs),
            manifestPath = resolveManifestPath({service: cheerfullyService, config, contents}),
            manifest = await loadManifest(fsPort, manifestPath),
            exists = existsInOutput(fsPort, output);

        for (const name of sourceFiles) {
            sourceHashes[name] = await hashFile(fsPort, pathJoin(src, name));
        }

        for (const outName of names) {
            const
                recipe = outputs[outName] || {},
                layerInputs = collectLayerInputs(recipe.layers),
                layerHashes = {};

            for (const input of layerInputs) {
                const
                    base = leafName(input),
                    key = sourceHashes[input] != null
                        ? input
                        : (sourceHashes[base] != null ? base : null);

                if (key) {
                    layerHashes[input] = sourceHashes[key];
                } else if (fileOptions[input]?.composite || fileOptions[base]?.composite) {
                    layerHashes[input] = `composite:${input}`;
                } else {
                    layerHashes[input] = `missing:${input}`;
                }
            }

            const
                inputHash = hashPayload({
                    options,
                    output: outName,
                    recipe,
                    layers: layerHashes
                }),
                {current} = await assessImageOutputsManifest({
                    expectedOutputs: [outName],
                    inputHash,
                    manifest,
                    exists
                });

            hashes[outName] = inputHash;
            if (!current) {
                staleOutputs[outName] = recipe;
            }
        }

        const
            staleNames = Object.keys(staleOutputs);

        if (names.length && !staleNames.length) {
            console.warn('All stackfully outputs already up to date.');
            return {skipped: true};
        }

        config.outputs = staleNames.length ? staleOutputs : outputs;

        const
            extraFiles = src ? await packDirectory(fsPort, src) : {},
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
            list = staleNames.length ? staleNames : names,
            updates = {};

        for (const name of list) {
            if (hashes[name]) {
                Object.assign(updates, manifestUpdatesFor([name], hashes[name], HASH_KEYS.stackfully));
            }
        }

        if (Object.keys(updates).length) {
            await saveManifest(
                fsPort,
                manifestPath,
                mergeManifest(manifest ?? createManifest(cheerfullyService), updates, [], cheerfullyService)
            );
        }

        return {
            skipped: false,
            generated: list,
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    };

module.exports = {
    runSharpJob,
    runPackfullyJob,
    runStackfullyJob
};
