/**
 * Image manifest dirty policy — run with: npm test
 */
const
    assert = require('assert'),
    fs = require('fs').promises,
    path = require('path'),
    sharp = require('sharp'),
    {assessImageOutputs, manifestUpdatesFor} = require('../src/helpers/imageDiff.js'),
    {HASH_KEYS, writeImageHashes, hashPayload} = require('../src/helpers/imageHash.js'),
    TMP = path.join(__dirname, '.tmp-imagediff');

(async () => {
    await fs.rm(TMP, {recursive: true, force: true});
    await fs.mkdir(TMP, {recursive: true});

    const
        file = path.join(TMP, 'out.png'),
        inputHash = hashPayload({test: 'image-diff-1'});

    await sharp({
        create: {width: 8, height: 8, channels: 3, background: {r: 10, g: 20, b: 30}}
    }).png().toFile(file);

    // Missing file ⇒ dirty
    {
        const
            result = await assessImageOutputs({
                mode: 'manifest',
                outputDir: TMP,
                expectedOutputs: ['missing.png'],
                inputHash,
                hashKey: HASH_KEYS.sharp,
                manifest: null
            });

        assert.strictEqual(result.current, false);
        assert.deepStrictEqual(result.missing, ['missing.png']);
    }

    // Manifest match ⇒ current
    {
        const
            result = await assessImageOutputs({
                mode: 'manifest',
                outputDir: TMP,
                expectedOutputs: ['out.png'],
                inputHash,
                hashKey: HASH_KEYS.sharp,
                manifest: {
                    version: 1,
                    service: 'sharp',
                    entries: {'out.png': {hash: inputHash, key: HASH_KEYS.sharp}}
                }
            });

        assert.strictEqual(result.current, true);
        assert.deepStrictEqual(result.present, ['out.png']);
    }

    // Manifest mismatch ⇒ dirty
    {
        const
            result = await assessImageOutputs({
                mode: 'dual',
                outputDir: TMP,
                expectedOutputs: ['out.png'],
                inputHash,
                hashKey: HASH_KEYS.sharp,
                manifest: {
                    version: 1,
                    service: 'sharp',
                    entries: {'out.png': {hash: 'stale', key: HASH_KEYS.sharp}}
                }
            });

        assert.strictEqual(result.current, false);
    }

    // Manifest wins over disagreeing embed
    {
        await writeImageHashes({
            outputDir: TMP,
            files: ['out.png'],
            inputHash: 'embed-other',
            hashKey: HASH_KEYS.sharp
        });

        const
            result = await assessImageOutputs({
                mode: 'dual',
                outputDir: TMP,
                expectedOutputs: ['out.png'],
                inputHash,
                hashKey: HASH_KEYS.sharp,
                manifest: {
                    version: 1,
                    service: 'sharp',
                    entries: {'out.png': {hash: inputHash, key: HASH_KEYS.sharp}}
                }
            });

        assert.strictEqual(result.current, true);
    }

    // No manifest + matching embed ⇒ current (dual)
    {
        await writeImageHashes({
            outputDir: TMP,
            files: ['out.png'],
            inputHash,
            hashKey: HASH_KEYS.packfully
        });

        const
            result = await assessImageOutputs({
                mode: 'dual',
                outputDir: TMP,
                expectedOutputs: ['out.png'],
                inputHash,
                hashKey: HASH_KEYS.packfully,
                manifest: null
            });

        assert.strictEqual(result.current, true);
    }

    // No manifest + missing embed ⇒ dirty (images, unlike VO)
    {
        const
            bare = path.join(TMP, 'bare.png');

        await sharp({
            create: {width: 4, height: 4, channels: 3, background: {r: 1, g: 2, b: 3}}
        }).png().toFile(bare);

        const
            result = await assessImageOutputs({
                mode: 'dual',
                outputDir: TMP,
                expectedOutputs: ['bare.png'],
                inputHash,
                hashKey: HASH_KEYS.stackfully,
                manifest: null
            });

        assert.strictEqual(result.current, false);
    }

    // Manifest-only mode: no entry ⇒ dirty even if embed would match
    {
        await writeImageHashes({
            outputDir: TMP,
            files: ['out.png'],
            inputHash,
            hashKey: HASH_KEYS.sharp
        });

        const
            result = await assessImageOutputs({
                mode: 'manifest',
                outputDir: TMP,
                expectedOutputs: ['out.png'],
                inputHash,
                hashKey: HASH_KEYS.sharp,
                manifest: null
            });

        assert.strictEqual(result.current, false);
    }

    assert.deepStrictEqual(
        manifestUpdatesFor(['a.png', 'b.png'], 'abc', HASH_KEYS.sharp),
        {
            'a.png': {hash: 'abc', key: HASH_KEYS.sharp},
            'b.png': {hash: 'abc', key: HASH_KEYS.sharp}
        }
    );

    await fs.rm(TMP, {recursive: true, force: true});
    console.log('imageDiff.test.js: ok');
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
