/**
 * Manifest + VO diff policy — run with: npm test
 */
const
    assert = require('assert'),
    {
        createManifest,
        parseManifest,
        serializeManifest,
        entryMatches,
        isUnitDirty,
        mergeManifest,
        loadManifest,
        saveManifest,
        resolveManifestPath,
        DEFAULT_MANIFEST_DIR
    } = require('../src/helpers/manifest.js'),
    {assessVoDiff} = require('../src/helpers/voDiff.js'),
    {createMemoryFs} = require('../src/ports/memoryFs.js');

// resolveManifestPath
assert.strictEqual(
    resolveManifestPath({service: 'elevenlabs', config: {id: 'en', output: './vo/en/'}}),
    `${DEFAULT_MANIFEST_DIR}/elevenlabs-en.json`
);
assert.strictEqual(
    resolveManifestPath({service: 'packfully', config: {output: './example/atlases/'}}),
    `${DEFAULT_MANIFEST_DIR}/packfully-example-atlases.json`
);
assert.strictEqual(
    resolveManifestPath({
        service: 'sharp',
        config: {manifest: '.cache/sharp.json', output: './out/'}
    }),
    '.cache/sharp.json'
);
assert.strictEqual(
    resolveManifestPath({
        service: 'polly',
        config: {output: './vo/', manifestDir: 'tmp/manifests'},
        contents: {}
    }),
    'tmp/manifests/polly-vo.json'
);
assert.strictEqual(
    resolveManifestPath({
        service: 'polly',
        config: {output: './vo/'},
        contents: {manifestDir: 'custom/dir'}
    }),
    'custom/dir/polly-vo.json'
);

// --- manifest helpers ---
{
    const
        m = createManifest('elevenlabs');

    assert.strictEqual(m.version, 1);
    assert.strictEqual(m.service, 'elevenlabs');
    assert.deepStrictEqual(m.entries, {});
}

{
    const
        raw = serializeManifest({
            version: 1,
            service: 'polly',
            entries: {'a.mp3': {hash: 'abc', key: 'GenerationHash'}}
        }),
        parsed = parseManifest(raw);

    assert.strictEqual(parsed.service, 'polly');
    assert.ok(entryMatches(parsed, 'a.mp3', 'abc'));
    assert.ok(!entryMatches(parsed, 'a.mp3', 'nope'));
    assert.ok(!entryMatches(null, 'a.mp3', 'abc'));
}

// isUnitDirty
assert.strictEqual(isUnitDirty('manifest', 'h1', {hash: 'h1'}, null), false);
assert.strictEqual(isUnitDirty('manifest', 'h1', {hash: 'h2'}, null), true);
assert.strictEqual(isUnitDirty('manifest', 'h1', null, 'h1'), true); // no entry ⇒ dirty in manifest mode
assert.strictEqual(isUnitDirty('dual', 'h1', null, null), false); // no embed ⇒ keep
assert.strictEqual(isUnitDirty('dual', 'h1', null, 'h1'), false);
assert.strictEqual(isUnitDirty('dual', 'h1', null, 'other'), true);
assert.strictEqual(isUnitDirty('dual', 'h1', {hash: 'h1'}, 'other'), false); // manifest wins

// mergeManifest write/merge
{
    const
        base = createManifest('elevenlabs');

    base.entries['old.mp3'] = {hash: 'x', key: 'GenerationHash'};
    base.entries['keep.mp3'] = {hash: 'k', key: 'GenerationHash'};

    const
        next = mergeManifest(
            base,
            {'new.mp3': {hash: 'n', key: 'GenerationHash'}, 'keep.mp3': {hash: 'k2', key: 'GenerationHash'}},
            ['old.mp3'],
            'elevenlabs'
        );

    assert.ok(!next.entries['old.mp3']);
    assert.strictEqual(next.entries['new.mp3'].hash, 'n');
    assert.strictEqual(next.entries['keep.mp3'].hash, 'k2');
}

// load/save via memory fs
(async () => {
    const
        fsPort = createMemoryFs(),
        manifest = mergeManifest(createManifest('elevenlabs'), {
            'line1.mp3': {hash: 'deadbeef', key: 'GenerationHash'}
        });

    await saveManifest(fsPort, '.cheerfully/manifests/elevenlabs-out.json', manifest);

    const
        loaded = await loadManifest(fsPort, '.cheerfully/manifests/elevenlabs-out.json');

    assert.ok(entryMatches(loaded, 'line1.mp3', 'deadbeef'));
    assert.deepStrictEqual(
        (await fsPort.list('.cheerfully/manifests')).sort(),
        ['elevenlabs-out.json']
    );

    // --- assessVoDiff ---

    // Manifest match ⇒ clean
    {
        const
            result = await assessVoDiff({
                mode: 'manifest',
                outputFiles: ['a.mp3', 'b.mp3'],
                expectedHashes: {a: 'ha', b: 'hb'},
                manifest: {
                    version: 1,
                    service: 'elevenlabs',
                    entries: {
                        'a.mp3': {hash: 'ha'},
                        'b.mp3': {hash: 'hb'}
                    }
                }
            });

        assert.deepStrictEqual(result.missing, []);
        assert.deepStrictEqual(result.present.sort(), ['a.mp3', 'b.mp3']);
    }

    // Manifest miss / mismatch ⇒ dirty even if file exists
    {
        const
            result = await assessVoDiff({
                mode: 'manifest',
                outputFiles: ['a.mp3'],
                expectedHashes: {a: 'ha'},
                manifest: {
                    version: 1,
                    service: 'elevenlabs',
                    entries: {'a.mp3': {hash: 'stale'}}
                }
            });

        assert.deepStrictEqual(result.missing, ['a.mp3']);
    }

    // Missing file ⇒ dirty
    {
        const
            result = await assessVoDiff({
                mode: 'manifest',
                outputFiles: [],
                expectedHashes: {a: 'ha'},
                manifest: null
            });

        assert.deepStrictEqual(result.missing, ['a.mp3']);
    }

    // Browser / manifest mode: no entry ⇒ dirty (embed reader must not be required)
    {
        let
            embedCalled = false;

        const
            result = await assessVoDiff({
                mode: 'manifest',
                outputFiles: ['a.mp3'],
                expectedHashes: {a: 'ha'},
                manifest: null,
                readEmbedHash: async () => {
                    embedCalled = true;
                    return 'ha';
                }
            });

        assert.deepStrictEqual(result.missing, ['a.mp3']);
        assert.strictEqual(embedCalled, false);
    }

    // Node dual: no manifest + matching embed ⇒ clean
    {
        const
            result = await assessVoDiff({
                mode: 'dual',
                outputFiles: ['a.mp3'],
                expectedHashes: {a: 'ha'},
                manifest: null,
                readEmbedHash: async () => 'ha'
            });

        assert.deepStrictEqual(result.missing, []);
        assert.deepStrictEqual(result.present, ['a.mp3']);
    }

    // Node dual: no manifest + bad embed ⇒ dirty
    {
        const
            result = await assessVoDiff({
                mode: 'dual',
                outputFiles: ['a.mp3'],
                expectedHashes: {a: 'ha'},
                manifest: null,
                readEmbedHash: async () => 'other'
            });

        assert.deepStrictEqual(result.missing, ['a.mp3']);
    }

    // Node dual: no manifest + missing embed ⇒ clean (legacy keep)
    {
        const
            result = await assessVoDiff({
                mode: 'dual',
                outputFiles: ['a.mp3'],
                expectedHashes: {a: 'ha'},
                manifest: null,
                readEmbedHash: async () => null
            });

        assert.deepStrictEqual(result.present, ['a.mp3']);
    }

    // Node prefer manifest: clean in manifest while embed would say dirty
    {
        let
            embedCalled = false;

        const
            result = await assessVoDiff({
                mode: 'dual',
                outputFiles: ['a.mp3'],
                expectedHashes: {a: 'ha'},
                manifest: {
                    version: 1,
                    service: 'elevenlabs',
                    entries: {'a.mp3': {hash: 'ha'}}
                },
                readEmbedHash: async () => {
                    embedCalled = true;
                    return 'embed-says-dirty';
                }
            });

        assert.deepStrictEqual(result.present, ['a.mp3']);
        assert.strictEqual(embedCalled, false, 'manifest wins — embed not consulted');
    }

    // Unlisted
    {
        const
            result = await assessVoDiff({
                mode: 'manifest',
                outputFiles: ['a.mp3', 'orphan.mp3'],
                expectedHashes: {a: 'ha'},
                manifest: {
                    version: 1,
                    service: 'elevenlabs',
                    entries: {'a.mp3': {hash: 'ha'}}
                }
            });

        assert.deepStrictEqual(result.unlisted, ['orphan.mp3']);
    }

    console.log('manifest.test.js: ok');
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
