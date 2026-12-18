const
    Cheer = require('./Cheer'),
    Metadata = require('./Metadata'),
    Transcript = require('./Transcript'),
    fs = require('fs').promises,
    getFileData = require('../helpers/getFileData'),
    {ensureDir, readdirOrEmpty} = require('../helpers/dirs'),
    {createNodeFs} = require('../ports/nodeFs'),
    {assessVoDiff} = require('../helpers/voDiff'),
    {
        loadManifest,
        saveManifest,
        mergeManifest,
        createManifest,
        resolveManifestPath
    } = require('../helpers/manifest'),
    id3 = require('node-id3').Promise,
    isoLanguageMap = {
        'en-US': 'eng',
        'es-ES': 'spa'
    },
    captionText = (caption) => (Array.isArray(caption) ? caption : [caption])
        .map((cap) => cap?.caption ?? cap ?? null)
        .filter((cap) => cap !== null)
        .join(' '),
    clamp = (text, max) => {
        if (text.length <= max) {
            return text;
        } else {
            const
                arr = text.substring(0, max).split(' ');

            if (arr.length > 1) {
                arr.length -= 1; // remove last word which may be partial.
                return `${arr.join(' ')}...`;
            } else {
                return arr[0];
            }
        }
    },
    appendMP3Meta = async ({album, captions, generated = false, language, output, voice}) => {
        if (output) {
            await ensureDir(output);
        }

        const
            ids = Object.keys(captions);

        for (let i = 0; i < ids.length; i++) {
            const
                id = ids[i],
                text = captionText(captions[id]),
                tags = {
                    album,
                    title: clamp(text, 40),
                    unsynchronisedLyrics: {
                        language: isoLanguageMap[language] ?? 'eng',
                        text
                    }
                };

            await id3.update(tags, `${output}${id}.mp3`);

            if (generated) {
                console.log(`Voice generated for "${id}".`);
            } else {
                console.log(`Voice meta data updated for "${id}".`);
            }
        }
    },
    mapReduction = (map, list) => list.reduce((obj, file) => {
        const
            id = file.substring(0, file.length - 4);

        obj[id] = map[id];
        return obj;
    }, {}),
    TextToSpeech = class extends Cheer {
        constructor (data) {
            const
                {album, encodedBy} = data;

            super(data);
            this.album = album;
            this.encodedBy = encodedBy;
            // 'dual' = manifest preferred, embed fallback (Node default through current major)
            // 'manifest' = manifest only (browser)
            this.diffMode = data.diffMode ?? data.contents?.diffMode ?? 'dual';
            this.fsPort = data.fsPort ?? createNodeFs();
        }

        async prepare (data) {
            await this.replaceConfigPathWithJSON('script', 'files');

            // create standardized transcripts and an accompanying hash for each.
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

            // Server-side metadata stamping (Cheerfully updateMediaMeta).
            this.config.album = this.album;
            this.config.generationHashes = Object.keys(transcripts).reduce((map, id) => {
                map[id] = transcripts[id].getHash({
                    seed: this.encodedBy ?? ''
                });
                return map;
            }, {});

            return super.prepare(data);
        }

        async checkDifference () {
            const
                {album, config, encodedBy = '', transcripts, diffMode, fsPort, contents, service} = this,
                {output, files = {}, language, updateAllMetaData = false} = config;

            if (output) {
                await ensureDir(output);
            }

            const
                expectedHashes = Object.keys(transcripts).reduce((map, id) => {
                    map[id] = transcripts[id].getHash({seed: encodedBy});
                    return map;
                }, {}),
                listedFiles = await readdirOrEmpty(output),
                outputFiles = [];

            for (const file of listedFiles) {
                try {
                    const
                        stat = await fs.stat(`${output}${file}`);

                    if (stat.size > 0) {
                        outputFiles.push(file);
                    }
                } catch (e) { /* missing or unreadable files are dirty */ }
            }

            const
                manifestPath = resolveManifestPath({service, config, contents}),
                manifest = await loadManifest(fsPort, manifestPath),
                {missing, present, unlisted} = await assessVoDiff({
                    mode: diffMode,
                    outputFiles,
                    expectedHashes,
                    manifest,
                    readEmbedHash: diffMode === 'dual'
                        ? async (file) => {
                            try {
                                return (await getFileData(`${output}${file}`, 'mp3')).getHash({
                                    hashKey: 'GenerationHash'
                                });
                            } catch (e) {
                                return null;
                            }
                        }
                        : undefined
                });

            this.manifest = manifest;
            this.manifestPath = manifestPath;
            this.expectedHashes = expectedHashes;

            config.files = mapReduction(files, missing);

            for (let i = 0; i < unlisted.length; i++) {
                await fs.rm(`${output}${unlisted[i]}`, {force: true});
                console.log(`Removed "${unlisted[i]}"`);
            }

            // Drop unlisted keys from the in-memory manifest; persist after export / on full skip
            if (unlisted.length && manifest) {
                this.manifest = mergeManifest(manifest, {}, unlisted, this.service);
            }

            if (updateAllMetaData && present.length) {
                await this.updatePresentMeta({
                    album,
                    captions: mapReduction(files, present),
                    language,
                    output,
                    present
                });
            }

            if (missing.length === 0) {
                // Persist manifest cleanup (unlisted removals) even when skipping Yap
                if (this.manifest) {
                    await saveManifest(fsPort, manifestPath, this.manifest);
                }
                throw Error('All voice-over files already exist.');
            }

            this.updateList = missing;
        }

        /**
         * Retag existing VO via Cheerfully `metadata` service (mp3 / webm).
         * Falls back to local ID3 writes if the metadata chore fails.
         */
        async updatePresentMeta ({album, captions, language, output, present}) {
            const
                {contents} = this,
                tagFiles = {},
                mediaFiles = present.map((filename) => {
                    const
                        id = filename.substring(0, filename.lastIndexOf('.')),
                        text = captionText(captions[id]);

                    tagFiles[filename] = {
                        album,
                        title: clamp(text, 40),
                        lyrics: text,
                        language
                    };

                    return {
                        path: `${output}${filename}`,
                        name: filename
                    };
                });

            try {
                const
                    job = new Metadata({
                        config: {files: tagFiles},
                        contents: {
                            ...contents,
                            service: 'metadata',
                            output,
                            extract: true
                        },
                        mediaFiles
                    });

                await job.send({instanceId: `${contents.id || 'tts'}-metadata`});
                present.forEach((filename) => {
                    console.log(`Voice meta data updated for "${filename.substring(0, filename.lastIndexOf('.'))}".`);
                });
            } catch (e) {
                console.warn(`metadata service failed (${e.message || e}); falling back to local MP3 ID3 writes.`);
                await appendMP3Meta({
                    album,
                    captions,
                    language,
                    output
                });
            }
        }

        async afterExport (...args) {
            const
                {config, updateList, fsPort, expectedHashes, service, contents, manifestPath} = this,
                {files, output} = config,
                list = updateList ?? Object.keys(files).map((id) => `${id}.mp3`),
                missing = [];

            for (let i = 0; i < list.length; i++) {
                const
                    filename = list[i],
                    fullPath = `${output}${filename}`;

                try {
                    const
                        stat = await fs.stat(fullPath);

                    if (!(stat.size > 0)) {
                        missing.push(filename);
                    }
                } catch (e) {
                    missing.push(filename);
                }
            }

            if (missing.length) {
                let detail = '';

                try {
                    const
                        log = JSON.parse(await fs.readFile(`${output}log.json`, 'utf8'));

                    if (log?.errors?.length) {
                        detail = ` Server errors: ${log.errors.join('; ')}`;
                    }
                } catch (e) { /* no log.json */ }

                throw new Error(
                    `Voice export missing ${missing.length === 1 ? `"${missing[0]}"` : `${missing.length} files (${missing.join(', ')})`}.${detail}`
                );
            }

            // Refresh manifest for regenerated lines (client source of truth for diffs).
            const
                updates = {};

            for (const filename of list) {
                const
                    id = filename.substring(0, filename.lastIndexOf('.')),
                    hash = expectedHashes?.[id] ?? this.config.generationHashes?.[id];

                if (hash) {
                    updates[filename] = {hash, key: 'GenerationHash'};
                }
            }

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

            // Album / title / lyrics / GenerationHash are stamped server-side via updateMediaMeta.
            list.forEach((filename) => {
                console.log(`Voice generated for "${filename.substring(0, filename.lastIndexOf('.'))}".`);
            });
            super.afterExport(...args);
        }
    };

module.exports = TextToSpeech;
