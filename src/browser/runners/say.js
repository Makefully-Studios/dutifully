import {sha256HexSync} from '../../helpers/sha256.js';
import {runYap} from '../../yap/fetchYap.js';
import {applyServiceAuth} from '../../helpers/applyServiceAuth.js';
import {createFflateZip} from '../../ports/fflateZip.js';
import {pathJoin} from '../paths.js';
import {writeResults} from '../writeResults.js';

/**
 * Browser say — short ElevenLabs phrase, VFS cache, Web Audio playback.
 */

const
    
    
    
    
    
    
    CACHE_DIR = '.cache/tts',
    resolveVoiceId = (voice) => {
        if (!voice) {
            return null;
        }

        if (typeof voice === 'string') {
            return voice;
        }

        return voice.default ?? Object.values(voice)[0] ?? null;
    },
    cacheKey = ({voice, text}) => sha256HexSync(JSON.stringify({
        version: 1,
        voice,
        text
    })),
    playMp3Bytes = async (bytes) => {
        const
            AudioContextCtor = globalThis.AudioContext || globalThis.webkitAudioContext;

        if (!AudioContextCtor) {
            console.warn('Web Audio API unavailable; skipping playback.');
            return;
        }

        const
            audioContext = new AudioContextCtor(),
            copy = bytes instanceof Uint8Array
                ? bytes.slice()
                : new Uint8Array(bytes),
            arrayBuffer = copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength),
            buffer = await audioContext.decodeAudioData(arrayBuffer),
            source = audioContext.createBufferSource();

        source.buffer = buffer;
        source.connect(audioContext.destination);

        await new Promise((resolve, reject) => {
            source.onended = resolve;
            try {
                source.start();
            } catch (e) {
                reject(e);
            }
        });

        await audioContext.close();
    },
    /**
     * @param {string|object} textOrArgs
     * @param {object} ports
     * @param {object} defaults factory credentials / elevenlabs config
     */
    runSay = async (textOrArgs, ports = {}, defaults = {}) => {
        const
            isString = typeof textOrArgs === 'string',
            args = isString ? {} : (textOrArgs ?? {}),
            text = (isString ? textOrArgs : (args.text ?? '')).trim(),
            fsPort = ports.fs,
            zip = ports.zip ?? createFflateZip(),
            fetchImpl = ports.fetch,
            onStatus = ports.onStatus;

        if (!text) {
            throw new Error('say() requires non-empty text.');
        }

        if (!fsPort) {
            throw new Error('say() requires an fs port.');
        }

        const
            contents = {
                id: defaults.id ?? 'browser-say',
                server: args.server ?? defaults.server,
                accessToken: args.accessToken ?? defaults.accessToken,
                auth: args.auth ?? defaults.auth,
                submitHeaders: args.submitHeaders ?? defaults.submitHeaders,
                elevenlabs: args.elevenlabs ?? defaults.elevenlabs
            },
            elevenlabsConfig = Array.isArray(contents.elevenlabs)
                ? (contents.elevenlabs[0] ?? {})
                : (contents.elevenlabs ?? {}),
            voice = resolveVoiceId(args.voice ?? elevenlabsConfig.voice);

        if (!contents.server || !contents.accessToken) {
            throw new Error('say() needs server and accessToken (factory or call args).');
        }

        if (!voice) {
            throw new Error('say() needs a voice id (job voice or args.voice).');
        }

        const
            key = cacheKey({voice, text}),
            mp3Path = pathJoin(CACHE_DIR, `${key}.mp3`);

        try {
            const
                cached = await fsPort.readBytes(mp3Path);

            await playMp3Bytes(cached);
            return {cached: true, path: mp3Path};
        } catch (e) { /* generate */ }

        const
            config = applyServiceAuth({
                ...elevenlabsConfig,
                files: {[key]: text},
                path: '',
                voice,
                output: `${CACHE_DIR}/`,
                extract: true
            }, {...contents, service: 'elevenlabs'}, 'elevenlabs');

        delete config.script;
        delete config.src;

        const
            yapResult = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                submitHeaders: contents.submitHeaders,
                service: 'elevenlabs',
                config,
                zip,
                fetchImpl,
                onStatus
            });

        await writeResults(fsPort, CACHE_DIR, yapResult.files);

        try {
            await fsPort.access(mp3Path);
        } catch (err) {
            throw new Error(`say() failed to produce "${key}.mp3".`);
        }

        await playMp3Bytes(await fsPort.readBytes(mp3Path));
        return {
            cached: false,
            path: mp3Path,
            choreId: yapResult.choreId,
            logs: yapResult.logs
        };
    };

export {
    runSay,
    cacheKey,
    CACHE_DIR
};
