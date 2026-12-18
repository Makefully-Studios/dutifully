/**
 * Browser voiceover / elevenlabs / polly runner (manifest-only).
 */

const
    Transcript = require('../../classes/Transcript'),
    {applyServiceAuth} = require('../../helpers/applyServiceAuth'),
    {assessVoDiff} = require('../../helpers/voDiff'),
    {
        loadManifest,
        saveManifest,
        mergeManifest,
        createManifest,
        resolveManifestPath
    } = require('../../helpers/manifest'),
    {runYap} = require('../../yap/fetchYap'),
    {pathJoin, leafName} = require('../paths'),
    {writeResults, assertFilesExist} = require('../writeResults'),
    ENCODED_BY = {
        elevenlabs: 'ElevenLabs',
        polly: 'Amazon Polly'
    },
    mapReduction = (map, list) => list.reduce((obj, file) => {
        const
            id = file.substring(0, file.length - 4);

        obj[id] = map[id];
        return obj;
    }, {}),
    loadScriptFiles = async (fsPort, config) => {
        if (config.files && typeof config.files === 'object') {
            return {...config.files};
        }

        if (config.script) {
            return JSON.parse(await fsPort.readText(config.script));
        }

        throw new Error('Voiceover job needs `files` or `script`.');
    },
    runVoiceoverJob = async ({
        cheerfullyService,
        jobConfig,
        contents,
        fsPort,
        zip,
        fetchImpl,
        onStatus
    }) => {
        const
            encodedBy = ENCODED_BY[cheerfullyService] ?? cheerfullyService,
            album = contents.id,
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            rawFiles = await loadScriptFiles(fsPort, config),
            voice = config.voice,
            standardizedFiles = {},
            expectedHashes = {};

        Object.keys(rawFiles).forEach((key) => {
            const
                transcript = new Transcript(rawFiles[key], {voice});

            standardizedFiles[key] = transcript.toJSON();
            expectedHashes[key] = transcript.getHash({seed: encodedBy});
        });

        config.files = standardizedFiles;
        config.album = album;
        config.generationHashes = {...expectedHashes};

        const
            output = config.output || './output/',
            listedFiles = await fsPort.list(output),
            outputFiles = [];

        for (const file of listedFiles) {
            try {
                const
                    bytes = await fsPort.readBytes(pathJoin(output, file));

                if (bytes?.byteLength > 0 || bytes?.length > 0) {
                    outputFiles.push(file);
                }
            } catch (e) { /* missing files stay dirty */ }
        }

        const
            manifestPath = resolveManifestPath({service: cheerfullyService, config, contents}),
            manifest = await loadManifest(fsPort, manifestPath),
            {missing, unlisted} = await assessVoDiff({
                mode: 'manifest',
                outputFiles,
                expectedHashes,
                manifest
            });

        for (const name of unlisted) {
            await fsPort.remove(pathJoin(output, name));
            console.log(`Removed "${name}"`);
        }

        let
            nextManifest = mergeManifest(
                manifest ?? createManifest(cheerfullyService),
                {},
                unlisted,
                cheerfullyService
            );

        if (missing.length === 0) {
            await saveManifest(fsPort, manifestPath, nextManifest);
            console.warn('All voice-over files already exist.');
            return {skipped: true};
        }

        config.files = mapReduction(standardizedFiles, missing);

        const
            yapResult = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                submitHeaders: contents.submitHeaders,
                service: cheerfullyService,
                config,
                zip,
                fetchImpl,
                onStatus
            }),
            {written, logErrors} = await writeResults(fsPort, output, yapResult.files),
            updates = {};

        for (const filename of missing) {
            const
                base = leafName(filename),
                id = base.substring(0, base.length - 4);

            if (expectedHashes[id]) {
                updates[base] = {hash: expectedHashes[id], key: 'GenerationHash'};
                console.log(`Voice generated for "${id}".`);
            }
        }

        await assertFilesExist(fsPort, output, missing, {written, logErrors});

        nextManifest = mergeManifest(nextManifest, updates, [], cheerfullyService);
        await saveManifest(fsPort, manifestPath, nextManifest);

        return {
            skipped: false,
            generated: missing,
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    };

module.exports = {
    runVoiceoverJob,
    ENCODED_BY
};
