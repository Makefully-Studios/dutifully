/**
 * Per-type skip adapters: list units, hash identity, predict outputs.
 * IO is injected so Node and browser can share the same rules.
 */

import {assessSkipUnits, collectManifestUpdates, SKIP_HASH_KEYS} from './assessSkip.js';
import {
    fileOptionsFor,
    isClassfullyImage,
    isFfmpegSource,
    isMatrixTranslateJob,
    isRasterizeSource,
    predictClassfullyOutputs,
    predictFfmpegOutputs,
    predictRasterizeOutputs,
    predictTranslateOutputs,
    sameDir,
    stemOf,
    translateLanguages
} from './predictOutputs.js';

const
    slashJoin = (dir, name) => {
        if (!dir) {
            return String(name || '').replace(/\\/g, '/');
        }

        const
            base = String(dir).replace(/\\/g, '/').replace(/\/+$/, ''),
            leaf = String(name || '').replace(/\\/g, '/').replace(/^\/+/, '');

        return leaf ? `${base}/${leaf}` : base;
    },
    hashExisting = async (io, filePath) => {
        try {
            return await io.hashFile(filePath);
        } catch (e) {
            return null;
        }
    },
    assessBuiltUnits = async ({units, manifest, io}) => assessSkipUnits({
        units,
        manifest,
        exists: (name) => io.existsOutput(name)
    }),
    buildTranslateSkip = async ({config, service, io, matrixMode = false, matrixPath = null}) => {
        const
            languages = translateLanguages(config),
            matrix = matrixMode || isMatrixTranslateJob(config);

        if (!languages.length) {
            return {units: [], hashKey: SKIP_HASH_KEYS.translate, matrix};
        }

        if (matrix) {
            const
                sourcePath = matrixPath || config.script,
                sourceHash = sourcePath ? await hashExisting(io, sourcePath) : io.hashPayload(config.matrix || {}),
                identityHash = io.hashPayload({
                    source: sourceHash,
                    language: config.language || '',
                    languages,
                    ignore: config.ignore || [],
                    formats: predictTranslateOutputs(config, {matrix: true}),
                    basename: config.basename || 'strings',
                    service
                });

            return {
                matrix: true,
                hashKey: SKIP_HASH_KEYS.translate,
                units: [{
                    id: 'matrix',
                    expectedOutputs: predictTranslateOutputs(config, {matrix: true}),
                    identityHash
                }]
            };
        }

        const
            units = [];

        for (const language of languages) {
            units.push({
                id: language,
                expectedOutputs: predictTranslateOutputs(config, {language}),
                identityHash: io.hashPayload({
                    files: config.files || {},
                    language: config.language || 'auto',
                    ignore: config.ignore || [],
                    target: language,
                    formats: predictTranslateOutputs(config, {language}),
                    basename: config.basename || 'script',
                    service
                })
            });
        }

        return {
            matrix: false,
            hashKey: SKIP_HASH_KEYS.translate,
            units
        };
    },
    buildClassfullySkip = async ({config, io}) => {
        const
            {src, options = {}, files: fileOptions = {}} = config,
            sources = src ? (await io.listFiles(src)).filter(isClassfullyImage) : [],
            units = [];

        for (const name of sources) {
            const
                merged = {...options, ...fileOptionsFor(fileOptions, name)},
                seed = merged.seed,
                seedHash = (typeof seed === 'string' && seed.toLowerCase().endsWith('.css'))
                    ? await hashExisting(io, io.join(src, seed))
                    : null;

            units.push({
                id: name,
                expectedOutputs: predictClassfullyOutputs(name, options, fileOptions),
                identityHash: io.hashPayload({
                    source: await io.hashFile(io.join(src, name)),
                    options: merged,
                    seedHash
                })
            });
        }

        return {
            hashKey: SKIP_HASH_KEYS.classfully,
            units
        };
    },
    rasterizeFrameCount = async ({outputName, io}) => {
        try {
            const
                data = JSON.parse(await io.readOutput(outputName)),
                frames = data?.frames || data?.animations?.default?.frames;

            return Array.isArray(frames) ? frames.length : 0;
        } catch (e) {
            return 0;
        }
    },
    buildRasterizeSkip = async ({config, io}) => {
        const
            {src} = config,
            sources = src ? (await io.listFiles(src)).filter(isRasterizeSource) : [],
            units = [];

        for (const name of sources) {
            const
                fileOpts = fileOptionsFor(config.files, name),
                merged = {...(config.options || {}), ...(fileOpts.options || {}), ...fileOpts},
                preview = predictRasterizeOutputs(name, config, 0),
                easel = (merged.exportFormat ?? config.exportFormat ?? 'gif') === 'easeljs',
                frameCount = easel ? await rasterizeFrameCount({outputName: preview[0], io}) : 0;

            units.push({
                id: name,
                expectedOutputs: predictRasterizeOutputs(name, config, frameCount),
                identityHash: io.hashPayload({
                    source: await io.hashFile(io.join(src, name)),
                    options: merged
                })
            });
        }

        return {
            hashKey: SKIP_HASH_KEYS.rasterize,
            units
        };
    },
    buildFfmpegSkip = async ({config, io}) => {
        const
            {src, output, options = {}, files: fileOptions = {}} = config,
            inPlace = sameDir(src, output),
            sources = src ? (await io.listFiles(src)).filter(isFfmpegSource) : [],
            units = [];

        for (const name of sources) {
            const
                merged = {...options, ...fileOptionsFor(fileOptions, name)},
                expectedOutputs = predictFfmpegOutputs(name, config),
                outputName = expectedOutputs[0],
                outputHash = await hashExisting(io, io.join(output, outputName)),
                sourceHash = inPlace
                    ? outputHash
                    : await hashExisting(io, io.join(src, name));

            units.push({
                id: name,
                expectedOutputs,
                identityHash: (sourceHash && outputHash)
                    ? io.hashPayload({
                        source: sourceHash,
                        output: outputHash,
                        options: merged,
                        outputName
                    })
                    : null
            });
        }

        return {
            hashKey: SKIP_HASH_KEYS.ffmpeg,
            inPlace,
            units
        };
    },
    metadataRelPath = (name) => String(name || '').replace(/\\/g, '/'),
    buildMetadataSkip = async ({config, io, mediaFiles = []}) => {
        const
            fileTags = config.files || {},
            units = [];

        for (const rel of Object.keys(fileTags)) {
            const
                name = metadataRelPath(rel),
                tags = fileTags[rel] || {},
                media = mediaFiles.find((entry) => (entry.name || '') === name || (entry.name || '') === rel),
                sourcePath = media?.path || (config.src ? io.join(config.src, name) : io.join(config.output || '', name)),
                outputHash = await hashExisting(io, io.join(config.output || config.src || '', name)),
                sourceHash = await hashExisting(io, sourcePath);

            units.push({
                id: name,
                expectedOutputs: [name],
                identityHash: (sourceHash && outputHash)
                    ? io.hashPayload({
                        source: sourceHash,
                        output: outputHash,
                        tags
                    })
                    : null
            });
        }

        return {
            hashKey: SKIP_HASH_KEYS.metadata,
            units
        };
    },
    rebuildPostWriteUnits = async ({kind, config, io, units, mediaFiles = []}) => {
        if (kind === 'ffmpeg') {
            return (await buildFfmpegSkip({config, io})).units;
        }

        if (kind === 'metadata') {
            return (await buildMetadataSkip({config, io, mediaFiles})).units;
        }

        return units;
    };

export {
    slashJoin,
    assessBuiltUnits,
    collectManifestUpdates,
    buildTranslateSkip,
    buildClassfullySkip,
    buildRasterizeSkip,
    buildFfmpegSkip,
    buildMetadataSkip,
    rebuildPostWriteUnits
};
