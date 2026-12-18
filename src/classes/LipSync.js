import fs from 'node:fs/promises';
import Cheer from './Cheer.js';
import getJSON from '../helpers/getJSON.js';
import {resolveJobExports, isWebMExt} from '../helpers/jobExports.js';
import {ensureDir, ensureParentDir, readdirOrEmpty} from '../helpers/dirs.js';
import {fileContentHash, hashPayload} from '../helpers/imageHash.js';
import {createNodeFs} from '../ports/nodeFs.js';
import {
    loadManifest,
    saveManifest,
    mergeManifest,
    createManifest,
    resolveManifestPath,
    entryMatches
} from '../helpers/manifest.js';

const
    fileExt = (file) => {
        const
            i = file.lastIndexOf('.');

        return i >= 0 ? file.slice(i + 1).toLowerCase() : '';
    },
    filter = (fileType, file) => {
        if (file.indexOf('.') === 0) {
            return false;
        }

        const
            ext = fileExt(file);

        if (fileType === 'webm') {
            return isWebMExt(ext);
        }

        return ext === fileType;
    },
    AUDIO_SRC_EXTS = ['mp3', 'webm', 'weba'],
    stripExt = (file) => file.replace(/\.[^.]+$/, ''),
    sortKeys = (obj) => Object.keys(obj).sort().reduce((s, key) => {
        s[key] = obj[key];
        return s;
    }, {}),
    mapReduction = (map, list) => list.reduce((obj, file) => {
        const
            id = stripExt(file);

        obj[id] = map[id];
        return obj;
    }, {}),
    LipSync = class LipSync extends Cheer {
        constructor (data) {
            super(data);
            this.fsPort = data.fsPort ?? createNodeFs();
        }

        async prepare (data) {
            this.differenceOnly = false;
            this.updateList = null;
            await this.replaceConfigPathWithJSON('script', 'files');
            return super.prepare(data);
        }

        async checkDifference () {
            const
                {config, service, fsPort, contents} = this,
                {files = {}, options = {}, output, src, exports: configExports} = config,
                exportFormats = resolveJobExports({
                    exports: configExports,
                    options
                }, service, {defaultFormats: ['json']}),
                usesJsonAggregate = exportFormats.includes('json'),
                file = 'mouthCues.json',
                manifestPath = resolveManifestPath({service, config, contents}),
                manifest = await loadManifest(fsPort, manifestPath),
                hashes = {},
                srcIds = new Set(),
                list = [];

            if (output) {
                await ensureDir(output);
            }

            const
                raw = usesJsonAggregate ? await getJSON(`${output}${file}`) ?? {} : null,
                mergeLipSync = async (newLipSync = false) => {
                    const
                        staleIds = new Set();

                    if (raw) {
                        Object.keys(raw).forEach((key) => {
                            if (!srcIds.has(key)) {
                                staleIds.add(key);
                            }
                        });
                    }

                    for (const formatId of exportFormats) {
                        if (formatId === 'json') {
                            continue;
                        }

                        for (const name of await readdirOrEmpty(output)) {
                            if (filter(formatId, name)) {
                                const
                                    id = stripExt(name);

                                if (!srcIds.has(id)) {
                                    staleIds.add(id);
                                }
                            }
                        }
                    }

                    for (const key of staleIds) {
                        if (raw) {
                            delete raw[key];
                        }

                        for (let i = 0; i < exportFormats.length; i++) {
                            const
                                formatId = exportFormats[i];

                            if (formatId !== 'json') {
                                await fs.rm(`${output}${key}.${formatId}`, {force: true});

                                if (formatId === 'webm') {
                                    await fs.rm(`${output}${key}.weba`, {force: true});
                                }
                            }
                        }

                        console.log(`Removed "${key}"`);
                    }

                    if (raw) {
                        await ensureParentDir(`${output}${file}`);
                        await fs.writeFile(`${output}${file}`, JSON.stringify(sortKeys({
                            ...raw,
                            ...newLipSync ? await getJSON(`${output}${file}`) ?? {} : {}
                        }), null, 4));
                    }

                    return staleIds.size;
                };

            for (const ext of AUDIO_SRC_EXTS) {
                for (const fileName of (await readdirOrEmpty(src)).filter(filter.bind(null, ext))) {
                    const
                        id = stripExt(fileName),
                        sourceHash = await fileContentHash(`${src}${fileName}`),
                        inputHash = hashPayload({
                            source: sourceHash,
                            formats: exportFormats,
                            service
                        });

                    srcIds.add(id);
                    hashes[fileName] = {inputHash, id};

                    if (!entryMatches(manifest, `lipsync:${id}`, inputHash)) {
                        list.push(fileName);
                    }
                }
            }

            if (exportFormats.length === 1) {
                config.options = {
                    ...options,
                    exportFormat: exportFormats[0]
                };
                delete config.exports;
            } else {
                config.exports = exportFormats;
                config.options = {
                    ...options,
                    exportFormat: undefined,
                    f: undefined
                };
            }

            this.differenceOnly = true;
            this.exportFormats = exportFormats;
            this.manifest = manifest;
            this.manifestPath = manifestPath;
            this.inputHashes = hashes;
            this.mergeLipSync = mergeLipSync;

            if (list.length === 0) {
                if (await mergeLipSync()) {
                    throw Error('Old lip-sync removed, but no new ones required generation.');
                } else {
                    throw Error('Lip-sync already up to date.');
                }
            }
            this.updateList = list;
            config.files = mapReduction(files, list);
        }

        beforeSend (archive) {
            const
                {src} = this.config;

            if (this.differenceOnly) {
                this.updateList.forEach((file) => archive.file(`${src}${file}`, {
                    name: file
                }));
            } else {
                archive.directory(src, false);
            }
            super.beforeSend(archive);
        }

        async afterExport (...args) {
            const
                {updateList, inputHashes, fsPort, service, contents, config, manifestPath} = this,
                list = updateList ?? [],
                updates = {};

            if (this.mergeLipSync) {
                await this.mergeLipSync(true);
            }

            for (const filename of list) {
                const
                    info = inputHashes?.[filename];

                if (info) {
                    updates[`lipsync:${info.id}`] = {hash: info.inputHash, key: 'LipSyncHash'};
                }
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

export default LipSync;
