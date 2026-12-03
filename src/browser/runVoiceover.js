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
    /**
     * Cheerfully zip entries are often `./id.mp3`; Node fs collapses that,
     * but a VFS will not unless we normalize.
     */
    normalizeZipPath = (name) => String(name || '')
        .replace(/\\/g, '/')
        .split('/')
        .filter((part) => part && part !== '.')
        .join('/'),
    pathJoin = (dir, name) => {
        if (!dir) {
            return normalizeZipPath(name);
        }

        const
            base = String(dir).replace(/\\/g, '/').replace(/\/+$/, ''),
            leaf = normalizeZipPath(name);

        return leaf ? `${base}/${leaf}` : base;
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
            updates = {},
            written = new Set(),
            logErrors = [],
            decodeText = (bytes) => (typeof bytes === 'string'
                ? bytes
                : new TextDecoder().decode(bytes)),
            leafName = (name) => {
                const
                    n = normalizeZipPath(name);

                return n.includes('/') ? n.slice(n.lastIndexOf('/') + 1) : n;
            };

        for (const [rawName, bytes] of Object.entries(resultFiles)) {
            const
                name = normalizeZipPath(rawName),
                base = leafName(name);

            if (!name) {
                continue;
            }

            if (base === 'log.json') {
                try {
                    const
                        log = JSON.parse(decodeText(bytes));

                    if (log?.errors?.length) {
                        logErrors.push(...(Array.isArray(log.errors) ? log.errors : [log.errors]));
                    }
                } catch (e) { /* ignore bad log.json */ }
                continue;
            }

            if (base === MANIFEST_FILENAME) {
                continue;
            }

            await fsPort.writeBytes(pathJoin(output, name), bytes);
            written.add(name);

            if (base.endsWith('.mp3') && (missing.includes(base) || missing.includes(name))) {
                const
                    id = base.substring(0, base.length - 4),
                    manifestKey = missing.includes(base) ? base : name;

                if (expectedHashes[id]) {
                    updates[manifestKey] = {hash: expectedHashes[id], key: 'GenerationHash'};
                }
                console.log(`Voice generated for "${id}".`);
            }
        }

        const
            stillMissing = [];

        for (const filename of missing) {
            try {
                await fsPort.access(pathJoin(output, filename));
            } catch (e) {
                try {
                    await fsPort.access(pathJoin(output, leafName(filename)));
                } catch (e2) {
                    stillMissing.push(filename);
                }
            }
        }

        if (stillMissing.length) {
            const
                detail = logErrors.length ? ` Server errors: ${logErrors.join('; ')}` : '',
                list = stillMissing.length === 1
                    ? `"${stillMissing[0]}"`
                    : `${stillMissing.length} files (${stillMissing.join(', ')})`,
                got = written.size ? ` Got: ${[...written].join(', ')}.` : '';

            throw new Error(`Voice export missing ${list}.${got}${detail}`);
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
