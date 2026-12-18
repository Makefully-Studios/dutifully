import fs from 'node:fs/promises';
import Cheer from './Cheer.js';
import Transcript from './Transcript.js';
import getFileData from '../helpers/getFileData.js';
import getJSON from '../helpers/getJSON.js';
import {resolveJobExports} from '../helpers/jobExports.js';
import {ensureDir, readdirOrEmpty} from '../helpers/dirs.js';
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
    filter = (fileType, file) => (file.indexOf('.') !== 0) && (file.slice(-(fileType.length + 1)) === `.${fileType}`),
    AUDIO_SRC_EXTS = ['mp3', 'webm', 'weba'],
    stripExt = (file) => file.replace(/\.[^.]+$/, ''),
    mapReduction = (map, list) => list.reduce((obj, file) => {
        const
            id = stripExt(file);

        obj[id] = map[id];
        return obj;
    }, {}),
    Transcription = class Transcription extends Cheer {
        constructor (data) {
            super(data);
            this.fsPort = data.fsPort ?? createNodeFs();
        }

        async prepare (data) {
            this.differenceOnly = false;
            this.updateList = null;
            await this.replaceConfigPathWithJSON('script', 'files');
            
            const
                {files, voice} = this.config,
                standardizedFiles = {},
                transcripts = {};
            
            Object.keys(files).forEach((key) => {
                const
                    transcript = new Transcript(files[key], {voice});

                standardizedFiles[key] = transcript.toJSON();
                transcripts[key] = transcript;
            });
            this.config.files = standardizedFiles;
            this.transcripts = transcripts;

            return super.prepare(data);
        }

        async checkDifference () {
            const
                {config, transcripts, fsPort, contents, service} = this,
                {files, format = 'json', exports, output, src} = config,
                exportFormats = resolveJobExports({format, exports}, 'transcription', {
                    defaultFormats: [format || 'json']
                }),
                manifestPath = resolveManifestPath({service, config, contents}),
                manifest = await loadManifest(fsPort, manifestPath),
                hashes = {},
                list = [],
                srcIds = new Set();

            if (output) {
                await ensureDir(output);
            }

            for (const ext of AUDIO_SRC_EXTS) {
                for (const file of (await readdirOrEmpty(src)).filter(filter.bind(null, ext))) {
                    const
                        id = stripExt(file),
                        sourceHash = await fileContentHash(`${src}${file}`),
                        caption = files?.[id],
                        transcript = caption != null ? transcripts[id] : null,
                        inputHash = hashPayload({
                            source: sourceHash,
                            caption: transcript ? transcript.toJSON() : null,
                            formats: exportFormats
                        });

                    srcIds.add(id);
                    hashes[file] = {inputHash, id};

                    if (!entryMatches(manifest, `audio:${id}`, inputHash)) {
                        list.push(file);
                    }
                }
            }

            const
                jsonState = exportFormats.includes('json')
                    ? {file: await getFileData(`${output}captions.json`, 'json').catch(() => null)}
                    : null,
                eventsJsonExisting = exportFormats.includes('json') ? await getJSON(`${output}events.json`) : null,
                eventsFile = eventsJsonExisting ? await getFileData(`${output}events.json`, 'json') : null,
                mergeCaptions = async (newCaptions = false) => {
                    const
                        staleIds = new Set();

                    if (jsonState?.file?.data) {
                        Object.keys(jsonState.file.data).forEach((id) => {
                            if (!id.endsWith('.events') && !srcIds.has(id)) {
                                staleIds.add(id);
                            }
                        });
                    }

                    for (const ext of exportFormats) {
                        if (ext === 'json') {
                            continue;
                        }
                        for (const name of await readdirOrEmpty(output)) {
                            if (name.endsWith(`.${ext}`) && !name.includes('.events.')) {
                                const
                                    id = stripExt(name);

                                if (!srcIds.has(id)) {
                                    staleIds.add(id);
                                }
                            }
                        }
                    }

                    for (const caption of staleIds) {
                        if (jsonState?.file) {
                            jsonState.file.removeKey(caption);
                            eventsFile?.removeKey(caption);
                        } else {
                            for (let i = 0; i < exportFormats.length; i++) {
                                const
                                    fileType = exportFormats[i];

                                if (fileType !== 'json') {
                                    await fs.rm(`${output}${caption}.${fileType}`, {force: true});
                                    await fs.rm(`${output}${caption}.events.${fileType}`, {force: true});

                                    if (fileType === 'webm') {
                                        await fs.rm(`${output}${caption}.weba`, {force: true});
                                    }
                                }
                            }
                        }

                        console.log(`Removed "${caption}"`);
                    }

                    if (jsonState?.file) {
                        if (newCaptions) {
                            jsonState.file.mergeData(await getJSON(`${output}captions.json`));

                            const
                                updated = this.updateList ?? [],
                                newEvents = await getJSON(`${output}events.json`) ?? {};

                            updated.forEach((filename) => {
                                const
                                    id = stripExt(filename);

                                eventsFile?.removeKey(id);
                            });

                            if (eventsFile) {
                                eventsFile.mergeData(newEvents);
                                if (Object.keys(eventsFile.data ?? {}).length === 0) {
                                    await fs.rm(eventsFile.path, {force: true});
                                } else {
                                    await eventsFile.save();
                                }
                            } else if (Object.keys(newEvents).length === 0) {
                                await fs.rm(`${output}events.json`, {force: true});
                            }
                        }

                        await jsonState.file.save();
                    }

                    return staleIds.size;
                };

            if (exportFormats.length === 1) {
                config.format = exportFormats[0];
                delete config.exports;
            } else {
                config.exports = exportFormats;
                delete config.format;
            }

            this.differenceOnly = true;
            this.exportFormats = exportFormats;
            this.manifest = manifest;
            this.manifestPath = manifestPath;
            this.inputHashes = hashes;
            this.mergeCaptions = mergeCaptions;

            if (list.length === 0) {
                if (await mergeCaptions()) {
                    throw Error('Old captions removed, but no new captions required generation.');
                } else {
                    throw Error('Captions already up to date.');
                }
            }

            this.updateList = list;
            config.files = mapReduction(files, list);

            for (let i = 0; i < exportFormats.length; i++) {
                const
                    fileType = exportFormats[i];

                if (fileType !== 'json' && fileType !== 'mp3' && fileType !== 'webm') {
                    for (let j = 0; j < list.length; j++) {
                        const
                            id = stripExt(list[j]);

                        await fs.rm(`${output}${id}.events.${fileType}`, {force: true});
                    }
                }
            }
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

            if (this.mergeCaptions) {
                await this.mergeCaptions(true);
            }

            for (const filename of list) {
                const
                    info = inputHashes?.[filename];

                if (info) {
                    updates[`audio:${info.id}`] = {hash: info.inputHash, key: 'TranscriptionHash'};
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

export default Transcription;
