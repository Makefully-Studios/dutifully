/**
 * Browser transcription + lipsync — selective audio upload, manifest-only diffs.
 */

const
    Transcript = require('../../classes/Transcript'),
    {applyServiceAuth} = require('../../helpers/applyServiceAuth'),
    {resolveJobExports} = require('../../helpers/jobExports'),
    {
        loadManifest,
        saveManifest,
        mergeManifest,
        createManifest,
        resolveManifestPath,
        entryMatches
    } = require('../../helpers/manifest'),
    {runYap} = require('../../yap/fetchYap'),
    {packFiles, listAllFiles} = require('../packVfs'),
    {pathJoin, leafName} = require('../paths'),
    {hashFile} = require('../hashBytes'),
    {hashPayload} = require('../hashPayload'),
    {writeResults} = require('../writeResults'),
    AUDIO_EXTS = new Set(['mp3', 'webm', 'weba']),
    isAudio = (name) => AUDIO_EXTS.has(leafName(name).split('.').pop()?.toLowerCase()),
    listAudio = async (fsPort, src) => (await listAllFiles(fsPort, src)).filter(isAudio),
    exists = (fsPort, output, name) => fsPort.access(pathJoin(output, name)).then(() => true).catch(() => false),
    runTranscriptionJob = async (ctx) => {
        const
            {cheerfullyService, jobConfig, contents, fsPort, zip, fetchImpl, onStatus} = ctx,
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            {src, output, files: fileOverrides = {}, voice} = config,
            audioFiles = src ? await listAudio(fsPort, src) : [],
            exportFormats = resolveJobExports(config, 'transcription', {sourceExt: 'mp3', defaultFormats: ['json']}),
            manifestPath = resolveManifestPath({service: cheerfullyService, config, contents}),
            manifest = await loadManifest(fsPort, manifestPath),
            stale = [],
            hashes = {};

        // Inline optional script → files for hash expectations
        if (config.script && !config.files) {
            try {
                config.files = JSON.parse(await fsPort.readText(config.script));
                delete config.script;
            } catch (e) { /* keep */ }
        }

        for (const file of audioFiles) {
            const
                id = leafName(file).replace(/\.[^.]+$/, ''),
                sourceHash = await hashFile(fsPort, pathJoin(src, file)),
                caption = config.files?.[id],
                transcript = caption != null ? new Transcript(caption, {voice}) : null,
                inputHash = hashPayload({
                    source: sourceHash,
                    caption: transcript ? transcript.toJSON() : null,
                    formats: exportFormats
                }),
                expected = exportFormats.includes('json')
                    ? [`${id}.json`] // aggregate handled separately; per-id still useful
                    : exportFormats.map((fmt) => `${id}.${fmt}`);

            hashes[file] = {inputHash, id, expected};

            let
                dirty = false;

            for (const outName of expected) {
                if (exportFormats.includes('json') && outName.endsWith('.json')) {
                    // For json aggregate, use captions.json / presence of id in manifest key
                    const
                        key = `json:${id}`;

                    if (!entryMatches(manifest, key, inputHash)) {
                        dirty = true;
                        break;
                    }
                    continue;
                }

                if (!(await exists(fsPort, output, outName)) || !entryMatches(manifest, outName, inputHash)) {
                    dirty = true;
                    break;
                }
            }

            // Prefer single manifest key per audio id for simplicity
            if (!entryMatches(manifest, `audio:${id}`, inputHash)) {
                dirty = true;
            }

            if (dirty) {
                stale.push(file);
            }
        }

        if (audioFiles.length && !stale.length) {
            console.warn('All transcription outputs already up to date.');
            return {skipped: true};
        }

        const
            extraFiles = stale.length
                ? await packFiles(fsPort, stale.map((f) => leafName(f)), {root: src})
                : (src ? await packFiles(fsPort, audioFiles.map(leafName), {root: src}) : {}),
            // When using aggregate json, send all stale audio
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

        await writeResults(fsPort, output || './output/', yapResult.files);

        const
            updates = {},
            list = stale.length ? stale : audioFiles;

        for (const file of list) {
            const
                info = hashes[file];

            if (info) {
                updates[`audio:${info.id}`] = {hash: info.inputHash, key: 'TranscriptionHash'};
            }
        }

        await saveManifest(
            fsPort,
            manifestPath,
            mergeManifest(manifest ?? createManifest(cheerfullyService), updates, [], cheerfullyService)
        );

        return {
            skipped: false,
            generated: list.map(leafName),
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    },
    runLipSyncJob = async (ctx) => {
        const
            {cheerfullyService, jobConfig, contents, fsPort, zip, fetchImpl, onStatus} = ctx,
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            {src, output} = config,
            audioFiles = src ? await listAudio(fsPort, src) : [],
            exportFormats = resolveJobExports(config, cheerfullyService === 'allosaurus' ? 'allosaurus' : 'rhubarb', {
                sourceExt: 'mp3',
                defaultFormats: ['json']
            }),
            manifestPath = resolveManifestPath({service: cheerfullyService, config, contents}),
            manifest = await loadManifest(fsPort, manifestPath),
            stale = [],
            hashes = {};

        for (const file of audioFiles) {
            const
                id = leafName(file).replace(/\.[^.]+$/, ''),
                sourceHash = await hashFile(fsPort, pathJoin(src, file)),
                inputHash = hashPayload({
                    source: sourceHash,
                    formats: exportFormats,
                    service: cheerfullyService
                });

            hashes[file] = {inputHash, id};

            if (!entryMatches(manifest, `lipsync:${id}`, inputHash)) {
                stale.push(file);
            }
        }

        if (audioFiles.length && !stale.length) {
            console.warn('All lipsync outputs already up to date.');
            return {skipped: true};
        }

        const
            toSend = stale.length ? stale : audioFiles,
            extraFiles = await packFiles(fsPort, toSend.map(leafName), {root: src}),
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

        await writeResults(fsPort, output || './output/', yapResult.files);

        const
            updates = {};

        for (const file of toSend) {
            const
                info = hashes[file];

            if (info) {
                updates[`lipsync:${info.id}`] = {hash: info.inputHash, key: 'LipSyncHash'};
            }
        }

        await saveManifest(
            fsPort,
            manifestPath,
            mergeManifest(manifest ?? createManifest(cheerfullyService), updates, [], cheerfullyService)
        );

        return {
            skipped: false,
            generated: toSend.map(leafName),
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    };

module.exports = {
    runTranscriptionJob,
    runLipSyncJob
};
