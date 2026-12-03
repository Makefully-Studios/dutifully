/**
 * Browser TTS/Yap runner — manifest-only diffs, injected VFS, fetch+fflate transport.
 */

const
    Transcript = require('../classes/Transcript'),
    {applyServiceAuth} = require('../helpers/applyServiceAuth'),
    {normalizeOnly, filterJobsById} = require('../helpers/filterJobs'),
    {isUmbrella, resolveProviderService} = require('../helpers/resolveProviderService'),
    {assessVoDiff} = require('../helpers/voDiff'),
    {
        loadManifest,
        saveManifest,
        mergeManifest,
        createManifest,
        resolveManifestPath,
        MANIFEST_FILENAME
    } = require('../helpers/manifest'),
    {runYap} = require('../yap/fetchYap'),
    {createFflateZip} = require('../ports/fflateZip'),
    ENCODED_BY = {
        elevenlabs: 'ElevenLabs',
        polly: 'Amazon Polly'
    },
    BROWSER_SERVICES = new Set(['voiceover', 'elevenlabs', 'polly']),
    pathJoin = (dir, name) => {
        if (!dir) {
            return name;
        }

        const
            base = String(dir).replace(/\\/g, '/');

        return base.endsWith('/') ? `${base}${name}` : `${base}/${name}`;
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
            const
                text = await fsPort.readText(config.script);

            return JSON.parse(text);
        }

        throw new Error('Voiceover job needs `files` or `script`.');
    },
    runOneJob = async ({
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
            transcripts = {},
            expectedHashes = {};

        Object.keys(rawFiles).forEach((key) => {
            const
                transcript = new Transcript(rawFiles[key], {voice});

            standardizedFiles[key] = transcript.toJSON();
            transcripts[key] = transcript;
            expectedHashes[key] = transcript.getHash({seed: encodedBy});
        });

        config.files = standardizedFiles;
        config.album = album;
        config.generationHashes = {...expectedHashes};

        const
            output = config.output || './output/',
            outputFiles = await fsPort.list(output),
            manifestPath = resolveManifestPath({
                service: cheerfullyService,
                config,
                contents
            }),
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
            resultFiles = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                service: cheerfullyService,
                config,
                zip,
                fetchImpl,
                onStatus
            });

        await fsPort.mkdir(output);

        const
            updates = {};

        for (const [name, bytes] of Object.entries(resultFiles)) {
            if (name === MANIFEST_FILENAME) {
                continue;
            }

            await fsPort.writeBytes(pathJoin(output, name), bytes);

            if (name.endsWith('.mp3') && missing.includes(name)) {
                const
                    id = name.substring(0, name.length - 4);

                if (expectedHashes[id]) {
                    updates[name] = {hash: expectedHashes[id], key: 'GenerationHash'};
                }
                console.log(`Voice generated for "${id}".`);
            }
        }

        for (const filename of missing) {
            try {
                await fsPort.access(pathJoin(output, filename));
            } catch (e) {
                throw new Error(`Voice export missing "${filename}".`);
            }
        }

        nextManifest = mergeManifest(nextManifest, updates, [], cheerfullyService);
        await saveManifest(fsPort, manifestPath, nextManifest);

        return {skipped: false, generated: missing};
    };

/**
 * @param {object} contents merged cheer args (service, server, accessToken, jobs…)
 * @param {object} ports
 * @param {object} ports.fs VFS port
 * @param {object} [ports.zip]
 * @param {typeof fetch} [ports.fetch]
 * @param {(msg: string) => void} [ports.onStatus]
 */
const runVoiceover = async (contents, ports = {}) => {
    const
        {service} = contents;

    if (!BROWSER_SERVICES.has(service)) {
        throw new Error(
            `Browser Dutifully only supports voiceover, elevenlabs, and polly (got "${service}").`
        );
    }

    const
        fsPort = ports.fs,
        zip = ports.zip ?? createFflateZip(),
        fetchImpl = ports.fetch ?? globalThis.fetch,
        onStatus = ports.onStatus,
        umbrellaKey = service,
        configs = Array.isArray(contents[umbrellaKey])
            ? contents[umbrellaKey]
            : contents[umbrellaKey]
                ? [contents[umbrellaKey]]
                : Array.isArray(contents.elevenlabs)
                    ? contents.elevenlabs
                    : contents.elevenlabs
                        ? [contents.elevenlabs]
                        : Array.isArray(contents.polly)
                            ? contents.polly
                            : contents.polly
                                ? [contents.polly]
                                : [],
        onlyIds = normalizeOnly(contents.only),
        {jobs} = filterJobsById(configs, onlyIds),
        results = [];

    if (!fsPort) {
        throw new Error('createDutifully({ fs }) requires an fs port.');
    }

    if (!jobs.length) {
        throw new Error(`No job listings found for "${service}".`);
    }

    for (const job of jobs) {
        let
            cheerfullyService = service,
            jobConfig = job;

        if (isUmbrella(service)) {
            const
                resolved = resolveProviderService(service, job);

            cheerfullyService = resolved.cheerfullyService;
            jobConfig = resolved.job;
        }

        if (!ENCODED_BY[cheerfullyService]) {
            throw new Error(`Unsupported browser service "${cheerfullyService}".`);
        }

        results.push(await runOneJob({
            cheerfullyService,
            jobConfig,
            contents: {...contents, service: cheerfullyService},
            fsPort,
            zip,
            fetchImpl,
            onStatus
        }));
    }

    return results;
};

module.exports = {
    runVoiceover,
    BROWSER_SERVICES,
    ENCODED_BY
};
