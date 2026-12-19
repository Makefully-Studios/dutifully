import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as browser from '../src/browser.js';
import {createDutifully, createMemoryFs} from '../src/browser.js';
import Transcript from '../src/classes/Transcript.js';
import {zipSync, strToU8} from 'fflate';
import {resolveManifestPath} from '../src/helpers/manifest.js';
import {sha256HexSync} from '../src/helpers/sha256.js';
import {cacheKey, CACHE_DIR} from '../src/browser/runners/say.js';

/**
 * Browser entry boundary + smoke — run with: npm test
 */

// --- import graph: browser.js must not pull sharp / node-id3 / archiver / Node fs ---
{
    assert.strictEqual(typeof browser.createDutifully, 'function');
    assert.strictEqual(typeof browser.createMemoryFs, 'function');
}

(async () => {
    const
        seed = 'ElevenLabs',
        transcript = new Transcript('Hello', {voice: 'voice1'}),
        hash = transcript.getHash({seed}),
        job = {
            id: 'en',
            script: 'script.json',
            output: 'out/',
            voice: 'voice1'
        },
        manifestFile = resolveManifestPath({service: 'elevenlabs', config: job}),
        fsPort = createMemoryFs({
            'script.json': JSON.stringify({line1: 'Hello'}),
            'out/line1.mp3': new Uint8Array([1, 2, 3]),
            [manifestFile]: JSON.stringify({
                version: 1,
                service: 'elevenlabs',
                entries: {
                    'line1.mp3': {hash, key: 'GenerationHash'}
                }
            }, null, 2)
        }),
        client = createDutifully({fs: fsPort});

    assert.strictEqual(typeof client.cheer, 'function');
    assert.strictEqual(typeof client.say, 'function');

    const
        results = await client.cheer({
            id: 'test-1',
            service: 'elevenlabs',
            server: 'http://localhost:9',
            accessToken: 'x',
            elevenlabs: [job]
        });

    assert.strictEqual(results[0].skipped, true);

    const
        dirtyFs = createMemoryFs({
            'script.json': JSON.stringify({line1: 'Hello'}),
            'out/line1.mp3': new Uint8Array([1, 2, 3])
        });

    let
        posted = false,
        postHeaders = null;

    const
        fakeFetch = async (url, opts = {}) => {
            if (opts.method === 'POST') {
                posted = true;
                postHeaders = opts.headers || {};
                return {text: async () => JSON.stringify({choreId: 'chore-1'})};
            }

            if (String(url).endsWith('/status')) {
                return {
                    json: async () => ({state: 'complete'}),
                    headers: {get: () => 'application/json'}
                };
            }

            const
                packed = zipSync({'./line1.mp3': strToU8('mp3bytes')}, {level: 0});

            return {
                arrayBuffer: async () => packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength),
                headers: {get: () => 'application/zip'}
            };
        },
        dirtyClient = createDutifully({fs: dirtyFs, fetch: fakeFetch}),
        dirtyResults = await dirtyClient.cheer({
            id: 'test-2',
            service: 'elevenlabs',
            server: 'http://example.test',
            accessToken: 'tok',
            submitHeaders: {
                'x-showfully-retain-folder': 'MyFolder',
                'x-showfully-folder-id': 'g_hash'
            },
            elevenlabs: [{
                script: 'script.json',
                output: 'out/',
                voice: 'voice1'
            }]
        });

    assert.strictEqual(posted, true);
    assert.strictEqual(postHeaders['x-showfully-retain-folder'], 'MyFolder');
    assert.strictEqual(postHeaders['x-showfully-folder-id'], 'g_hash');
    assert.strictEqual(dirtyResults[0].skipped, false);
    assert.strictEqual(dirtyResults[0].choreId, 'chore-1');
    assert.ok(Array.isArray(dirtyResults[0].logs));
    assert.deepStrictEqual(dirtyResults[0].generated, ['line1.mp3']);
    await dirtyFs.access('out/line1.mp3');

    // translate smoke
    let
        translatePosted = false;
    const
        translateFs = createMemoryFs({
            'script.json': JSON.stringify({hello: 'Hello'}),
            'out/': ''
        }),
        // seed empty out via a placeholder then remove — memory fs has no dirs; list works on keys
        translateClient = createDutifully({
            fs: translateFs,
            fetch: async (url, opts = {}) => {
                if (opts.method === 'POST') {
                    translatePosted = true;
                    return {text: async () => JSON.stringify({choreId: 't1'})};
                }
                if (String(url).endsWith('/status')) {
                    return {json: async () => ({state: 'complete'}), headers: {get: () => 'application/json'}};
                }
                const packed = zipSync({'en.json': strToU8('{"hello":"Hola"}')}, {level: 0});
                return {
                    arrayBuffer: async () => packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength),
                    headers: {get: () => 'application/zip'}
                };
            }
        });

    await translateClient.cheer({
        id: 'tr',
        service: 'deepl',
        server: 'http://example.test',
        accessToken: 'tok',
        deepl: [{script: 'script.json', output: 'out/', targetLanguages: ['es']}]
    });
    assert.strictEqual(translatePosted, true);
    await translateFs.access('out/en.json');

    // classfully / directory pack
    let
        classPosted = false;
    const
        classFs = createMemoryFs({
            'src/a.png': new Uint8Array([1, 2, 3])
        }),
        classClient = createDutifully({
            fs: classFs,
            server: 'http://example.test',
            accessToken: 'tok',
            fetch: async (url, opts = {}) => {
                if (opts.method === 'POST') {
                    classPosted = true;
                    return {text: async () => JSON.stringify({choreId: 'c1'})};
                }
                if (String(url).endsWith('/status')) {
                    return {json: async () => ({state: 'complete'}), headers: {get: () => 'application/json'}};
                }
                const packed = zipSync({'a.css': strToU8('.a{}')}, {level: 0});
                return {
                    arrayBuffer: async () => packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength),
                    headers: {get: () => 'application/zip'}
                };
            }
        });

    await classClient.cheer({
        service: 'classfully',
        classfully: [{src: 'src', output: 'out'}]
    });
    assert.strictEqual(classPosted, true);

    const
        classSkip = await classClient.cheer({
            service: 'classfully',
            classfully: [{src: 'src', output: 'out'}]
        });

    assert.strictEqual(classSkip[0].skipped, true);

    assert.throws(() => createDutifully({}), /fs/);

    await assert.rejects(
        () => createDutifully({fs: createMemoryFs()}).cheer({service: 'notaservice', notaservice: [{}]}),
        /No browser runner/
    );

    assert.ok(sha256HexSync('x').length === 64);

    // say() uses cache when present
    const
        
        sayKey = cacheKey({voice: 'v1', text: 'Hi'}),
        sayPath = `${CACHE_DIR}/${sayKey}.mp3`,
        sayFs = createMemoryFs({[sayPath]: new Uint8Array([1, 2, 3])}),
        played = [];

    globalThis.AudioContext = class {
        async decodeAudioData () {
            return {};
        }
        createBufferSource () {
            return {
                connect () {},
                start () {
                    played.push('start');
                    queueMicrotask(() => this.onended && this.onended());
                }
            };
        }
        async close () {}
    };

    const
        sayClient = createDutifully({
            fs: sayFs,
            server: 'http://example.test',
            accessToken: 'tok',
            elevenlabs: [{voice: 'v1'}]
        }),
        sayResult = await sayClient.say('Hi');

    assert.strictEqual(sayResult.cached, true);
    assert.ok(played.length);

    // Source scan: browser tree must not require heavy Node deps
    const
        browserRoot = path.join(import.meta.dirname, '../src/browser'),
        files = [];

    const
        walk = (dir) => {
            for (const name of fs.readdirSync(dir)) {
                const
                    full = path.join(dir, name);

                if (fs.statSync(full).isDirectory()) {
                    walk(full);
                } else if (name.endsWith('.js')) {
                    files.push(full);
                }
            }
        };

    walk(browserRoot);
    files.push(path.join(import.meta.dirname, '../src/browser.js'));
    files.push(path.join(import.meta.dirname, '../src/yap/fetchYap.js'));
    files.push(path.join(import.meta.dirname, '../src/ports/fflateZip.js'));

    for (const file of files) {
        const
            src = fs.readFileSync(file, 'utf8');

        assert.ok(!/from ['"]sharp['"]/.test(src), file);
        assert.ok(!/from ['"]node-id3['"]/.test(src), file);
        assert.ok(!/from ['"]archiver['"]/.test(src), file);
        assert.ok(!/from ['"]fs['"]/.test(src), file);
        assert.ok(!/from ['"]node:fs['"]/.test(src), file);
        assert.ok(!/from ['"]node:crypto['"]/.test(src), file);
    }

    const
        shared = [
            path.join(import.meta.dirname, '../src/helpers/sha256.js'),
            path.join(import.meta.dirname, '../src/helpers/assessSkip.js'),
            path.join(import.meta.dirname, '../src/helpers/predictOutputs.js'),
            path.join(import.meta.dirname, '../src/helpers/serviceSkip.js'),
            path.join(import.meta.dirname, '../src/browser/hashBytes.js')
        ];

    for (const file of shared) {
        const
            src = fs.readFileSync(file, 'utf8');

        assert.ok(!/from ['"]crypto['"]/.test(src), file);
        assert.ok(!/from ['"]node:crypto['"]/.test(src), file);
    }

    const
        esm = await import('../src/browser.js');

    assert.strictEqual(typeof esm.createDutifully, 'function');
    assert.strictEqual(typeof esm.createMemoryFs, 'function');

    console.log('browserEntry.test.js: ok');
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
