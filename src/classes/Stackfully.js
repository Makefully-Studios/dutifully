import path from 'node:path';
import Cheer from './Cheer.js';
import {HASH_KEYS, hashPayload, fileContentHash, listImageFiles} from '../helpers/imageHash.js';
import {assessImageOutputs, manifestUpdatesFor} from '../helpers/imageDiff.js';
import {loadManifest, saveManifest, mergeManifest, createManifest, resolveManifestPath} from '../helpers/manifest.js';
import {createNodeFs} from '../ports/nodeFs.js';
import {ensureDir} from '../helpers/dirs.js';

const
    HASH_KEY = HASH_KEYS.stackfully,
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
    Stackfully = class Stackfully extends Cheer {
        constructor (data) {
            super(data);
            this.diffMode = data.diffMode ?? data.contents?.diffMode ?? 'manifest';
            this.fsPort = data.fsPort ?? createNodeFs();
        }

        async checkDifference () {
            const
                {config, fsPort, contents, service} = this,
                {src, output, options = {}, outputs = {}, files: fileOptions = {}} = config;

            if (!src || !output) {
                console.warn('Stackfully difference check needs src and output; running all.');
                return;
            }

            await ensureDir(output);

            const
                sourceFiles = await listImageFiles(src),
                sourceHashes = {},
                staleOutputs = {},
                hashes = {},
                names = Object.keys(outputs),
                manifestPath = resolveManifestPath({service, config, contents}),
                manifest = await loadManifest(fsPort, manifestPath);

            this.manifest = manifest;
            this.manifestPath = manifestPath;

            for (const name of sourceFiles) {
                sourceHashes[name] = await fileContentHash(path.join(src, name));
            }

            for (const outName of names) {
                const
                    recipe = outputs[outName] || {},
                    layerInputs = collectLayerInputs(recipe.layers),
                    layerHashes = {};

                for (const input of layerInputs) {
                    const
                        base = path.basename(input),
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
                    {current} = await assessImageOutputs({
                        outputDir: output,
                        expectedOutputs: [outName],
                        inputHash,
                        hashKey: HASH_KEY,
                        manifest
                    });

                hashes[outName] = inputHash;
                if (!current) {
                    staleOutputs[outName] = recipe;
                }
            }

            const
                staleNames = Object.keys(staleOutputs);

            if (!staleNames.length) {
                throw new Error('All stackfully outputs already up to date.');
            }

            this.inputHashes = hashes;
            this.updateList = staleNames;
            config.outputs = staleOutputs;
            this.differenceOnly = true;
        }

        beforeSend (archive) {
            const
                {src} = this.config;

            if (src) {
                // Always send full src — layer graphs may need shared bases even when
                // some outputs were skipped. Omitting files would break composites.
                archive.directory(src, false);
            }
            super.beforeSend(archive);
        }

        async afterExport (...args) {
            const
                {config, updateList, inputHashes, fsPort, service, contents, manifestPath} = this,
                {output, outputs = {}} = config,
                list = updateList ?? Object.keys(outputs),
                updates = {};

            for (const name of list) {
                const
                    inputHash = inputHashes?.[name];

                if (!inputHash) {
                    continue;
                }
                Object.assign(updates, manifestUpdatesFor([name], inputHash, HASH_KEY));
            }

            if (Object.keys(updates).length) {
                const
                    pathForManifest = manifestPath ?? resolveManifestPath({service, config, contents}),
                    next = mergeManifest(
                        this.manifest ?? createManifest(service),
                        updates,
                        [],
                        service
                    );

                await saveManifest(fsPort, pathForManifest, next);
                this.manifest = next;
                this.manifestPath = pathForManifest;
            }

            super.afterExport(...args);
        }
    };

export default Stackfully;
