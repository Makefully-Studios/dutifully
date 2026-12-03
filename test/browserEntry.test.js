/**
 * Browser entry boundary + smoke — run with: npm test
 */
const
    assert = require('assert'),
    fs = require('fs'),
    path = require('path'),
    Module = require('module');

// --- import graph: browser.js must not pull sharp / node-id3 / archiver / Node fs ---
{
    const
        browserPath = path.resolve(__dirname, '../src/browser.js'),
        forbidden = new Set(['sharp', 'node-id3', 'archiver', 'unzip-stream', 'fs', 'node:fs']),
        seen = new Set(),
        loaded = [],
        originalLoad = Module._load;

    Module._load = function (request, parent, isMain) {
        const
            name = request.startsWith('.') || path.isAbsolute(request)
                ? request
                : request.split('/')[0];

        if (forbidden.has(name) || forbidden.has(request)) {
            // Allow Node builtins only if not fs — crypto/path/etc. ok for tests under Node
            if (name === 'fs' || request === 'fs' || request === 'node:fs') {
                const
                    fromBrowser = parent && (
                        parent.filename === browserPath ||
                        (parent.filename && parent.filename.replace(/\\/g, '/').includes('/src/browser'))
                    );

                if (fromBrowser || (parent?.filename && parent.filename.replace(/\\/g, '/').includes('/src/browser/'))) {
                    throw new Error(`Browser graph loaded forbidden module "${request}" from ${parent.filename}`);
                }
            } else if (['sharp', 'node-id3', 'archiver', 'unzip-stream'].includes(name)) {
                throw new Error(`Browser graph loaded forbidden module "${request}"`);
            }
        }

        loaded.push(request);
        return originalLoad.apply(this, arguments);
    };

    try {
        delete require.cache[browserPath];
        const
            browser = require('../src/browser.js');

        assert.strictEqual(typeof browser.createDutifully, 'function');
        assert.strictEqual(typeof browser.createMemoryFs, 'function');
        assert.ok(!loaded.some((r) => r === 'sharp' || r.startsWith('sharp/')));
        assert.ok(!loaded.some((r) => r === 'node-id3' || r.startsWith('node-id3/')));
        assert.ok(!loaded.some((r) => r === 'archiver' || r.startsWith('archiver/')));
    } finally {
        Module._load = originalLoad;
    }
}

// --- smoke: createDutifully + skip when manifest clean ---
(async () => {
    const
        {createDutifully, createMemoryFs} = require('../src/browser.js'),
        {resolveManifestPath} = require('../src/helpers/manifest.js'),
        {sha256HexSync} = require('../src/helpers/sha256.js'),
        Transcript = require('../src/classes/Transcript.js'),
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
        client = createDutifully({fs: fsPort}),
        results = await client.run({
            id: 'test-1',
            service: 'elevenlabs',
            server: 'http://localhost:9',
            accessToken: 'x',
            elevenlabs: [job]
        });

    assert.strictEqual(results[0].skipped, true);

    // Missing manifest entry ⇒ would call Yap — mock fetch and ensure dirty path packs job
    const
        dirtyFs = createMemoryFs({
            'script.json': JSON.stringify({line1: 'Hello'}),
            'out/line1.mp3': new Uint8Array([1, 2, 3])
        }),
        {zipSync, strToU8} = require('fflate');

    let
        posted = false;

    const
        fakeFetch = async (url, opts = {}) => {
            if (opts.method === 'POST') {
                posted = true;
                return {
                    text: async () => JSON.stringify({choreId: 'chore-1'})
                };
            }

            if (String(url).endsWith('/status')) {
                return {
                    json: async () => ({state: 'complete'}),
                    headers: {get: () => 'application/json'}
                };
            }

            // Cheerfully names VO zip entries `./line1.mp3` (path default './')
            const
                packed = zipSync({'./line1.mp3': strToU8('mp3bytes')}, {level: 0});

            return {
                arrayBuffer: async () => packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength),
                headers: {get: () => 'application/zip'}
            };
        },
        dirtyClient = createDutifully({fs: dirtyFs, fetch: fakeFetch}),
        dirtyResults = await dirtyClient.run({
            id: 'test-2',
            service: 'elevenlabs',
            server: 'http://example.test',
            accessToken: 'tok',
            elevenlabs: [{
                script: 'script.json',
                output: 'out/',
                voice: 'voice1'
            }]
        });

    assert.strictEqual(posted, true);
    assert.strictEqual(dirtyResults[0].skipped, false);
    assert.deepStrictEqual(dirtyResults[0].generated, ['line1.mp3']);
    // Normalized out of `./` prefix into the output VFS path
    await dirtyFs.access('out/line1.mp3');

    const
        dirtyManifestPath = resolveManifestPath({
            service: 'elevenlabs',
            config: {script: 'script.json', output: 'out/', voice: 'voice1'}
        }),
        savedManifest = JSON.parse(await dirtyFs.readText(dirtyManifestPath));

    assert.strictEqual(savedManifest.entries['line1.mp3'].hash, hash);
    assert.ok(dirtyManifestPath.startsWith('.cheerfully/manifests/'));

    // createDutifully without fs throws
    assert.throws(() => createDutifully({}), /fs/);

    // Unsupported service
    await assert.rejects(
        () => createDutifully({fs: createMemoryFs()}).run({service: 'sharp', sharp: [{}]}),
        /only supports/
    );

    assert.ok(sha256HexSync('x').length === 64);

    // Source scan: browser entry must not require heavy Node deps
    const
        browserSrc = fs.readFileSync(path.join(__dirname, '../src/browser.js'), 'utf8'),
        runSrc = fs.readFileSync(path.join(__dirname, '../src/browser/runVoiceover.js'), 'utf8'),
        yapSrc = fs.readFileSync(path.join(__dirname, '../src/yap/fetchYap.js'), 'utf8'),
        zipSrc = fs.readFileSync(path.join(__dirname, '../src/ports/fflateZip.js'), 'utf8');

    for (const src of [browserSrc, runSrc, yapSrc, zipSrc]) {
        assert.ok(!/require\(['"]sharp['"]\)/.test(src));
        assert.ok(!/require\(['"]node-id3['"]\)/.test(src));
        assert.ok(!/require\(['"]archiver['"]\)/.test(src));
        assert.ok(!/require\(['"]fs['"]\)/.test(src));
        assert.ok(!/require\(['"]node:fs['"]\)/.test(src));
    }

    console.log('browserEntry.test.js: ok');
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
