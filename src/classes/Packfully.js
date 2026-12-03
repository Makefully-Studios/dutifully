const
    path = require('path'),
    Cheer = require('./Cheer'),
    {
        HASH_KEYS,
        hashPayload,
        fileContentHash,
        writeImageHashes,
        listImageFiles
    } = require('../helpers/imageHash'),
    {assessImageOutputs, manifestUpdatesFor} = require('../helpers/imageDiff'),
    {
        loadManifest,
        saveManifest,
        mergeManifest,
        createManifest,
        resolveManifestPath
    } = require('../helpers/manifest'),
    {createNodeFs} = require('../ports/nodeFs'),
    {ensureDir, readdirOrEmpty} = require('../helpers/dirs'),
    {resolveJobExports} = require('../helpers/jobExports'),
    HASH_KEY = HASH_KEYS.packfully,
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
    Packfully = class Packfully extends Cheer {
        constructor (data) {
            super(data);
            this.diffMode = data.diffMode ?? data.contents?.diffMode ?? 'dual';
            this.fsPort = data.fsPort ?? createNodeFs();
        }

        async checkDifference () {
            const
                {config, diffMode, fsPort, contents, service} = this,
                {src, output, options = {}, format, exports: exportList, files: fileOptions = {}} = config;

            if (!src || !output) {
                console.warn('Packfully difference check needs src and output; running all.');
                return;
            }

            await ensureDir(output);

            const
                sprites = (await listImageFiles(src)).sort(),
                byteHashes = {};

            for (const name of sprites) {
                byteHashes[name] = await fileContentHash(path.join(src, name));
            }

            const
                prefix = options.prefix || config.prefix || 'packed',
                inputHash = hashPayload({
                    sprites: byteHashes,
                    options,
                    formats: listFormats({format, exports: exportList, options}),
                    files: fileOptions
                }),
                existing = (await readdirOrEmpty(output))
                    .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.png'))
                    .sort(),
                expected = existing.length ? existing : [`${prefix}-0.png`],
                manifestPath = resolveManifestPath({service, config, contents}),
                manifest = await loadManifest(fsPort, manifestPath),
                {current, missing, present} = await assessImageOutputs({
                    mode: diffMode,
                    outputDir: output,
                    expectedOutputs: expected,
                    inputHash,
                    hashKey: HASH_KEY,
                    manifest
                });

            this.inputHash = inputHash;
            this.prefix = prefix;
            this.manifest = manifest;
            this.manifestPath = manifestPath;

            // Skip only when we already have atlas PNGs and every one matches.
            if (existing.length && current && missing.length === 0 && present.length === existing.length) {
                throw new Error('All packfully outputs already up to date.');
            }
        }

        beforeSend (archive) {
            const
                {src} = this.config;

            if (src) {
                archive.directory(src, false);
            }
            super.beforeSend(archive);
        }

        async afterExport (...args) {
            const
                {config, inputHash, prefix = 'packed', fsPort, service, contents, manifestPath} = this,
                {output} = config;

            if (!output || !inputHash) {
                super.afterExport(...args);
                return;
            }

            const
                atlases = (await readdirOrEmpty(output))
                    .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.png'));

            await writeImageHashes({
                outputDir: output,
                files: atlases,
                inputHash,
                hashKey: HASH_KEY
            });

            // Drop prior atlas entries for this prefix that were removed, then stamp current set.
            const
                prior = this.manifest?.entries ?? {},
                remove = Object.keys(prior).filter(
                    (name) => name.startsWith(`${prefix}-`) && name.endsWith('.png') && !atlases.includes(name)
                ),
                pathForManifest = manifestPath ?? resolveManifestPath({service, config, contents}),
                next = mergeManifest(
                    this.manifest ?? createManifest(service),
                    manifestUpdatesFor(atlases, inputHash, HASH_KEY),
                    remove,
                    service
                );

            await saveManifest(fsPort, pathForManifest, next);
            this.manifest = next;
            this.manifestPath = pathForManifest;

            super.afterExport(...args);
        }
    };

module.exports = Packfully;
