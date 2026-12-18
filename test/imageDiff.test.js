/**
 * Image manifest dirty policy — run with: npm test
 */
import fs from 'node:fs/promises';
import assert from 'node:assert';
import path from 'node:path';
import {assessImageOutputs, manifestUpdatesFor} from '../src/helpers/imageDiff.js';
import {HASH_KEYS, hashPayload} from '../src/helpers/imageHash.js';

const
    TMP = path.join(import.meta.dirname, '.tmp-imagediff'),
    PNG_1X1 = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64'
    );

(async () => {
    await fs.rm(TMP, {recursive: true, force: true});
    await fs.mkdir(TMP, {recursive: true});

    const
        file = path.join(TMP, 'out.png'),
        inputHash = hashPayload({test: 'image-diff-1'});

    await fs.writeFile(file, PNG_1X1);

    // Missing file ⇒ dirty
    {
        const
            result = await assessImageOutputs({
                outputDir: TMP,
                expectedOutputs: ['missing.png'],
                inputHash,
                manifest: null
            });

        assert.strictEqual(result.current, false);
        assert.deepStrictEqual(result.missing, ['missing.png']);
    }

    // Manifest match ⇒ current
    {
        const
            result = await assessImageOutputs({
                outputDir: TMP,
                expectedOutputs: ['out.png'],
                inputHash,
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
                outputDir: TMP,
                expectedOutputs: ['out.png'],
                inputHash,
                manifest: {
                    version: 1,
                    service: 'sharp',
                    entries: {'out.png': {hash: 'stale', key: HASH_KEYS.sharp}}
                }
            });

        assert.strictEqual(result.current, false);
    }

    // No manifest ⇒ dirty even if the file exists
    {
        const
            result = await assessImageOutputs({
                outputDir: TMP,
                expectedOutputs: ['out.png'],
                inputHash,
                manifest: null
            });

        assert.strictEqual(result.current, false);
    }

    // ICO and other former embed-unsupported outputs skip on existence + manifest
    {
        await fs.writeFile(path.join(TMP, 'favicon.ico'), Buffer.from('ico-bytes'));

        const
            result = await assessImageOutputs({
                outputDir: TMP,
                expectedOutputs: ['favicon.ico'],
                inputHash,
                manifest: {
                    version: 1,
                    service: 'sharp',
                    entries: {'favicon.ico': {hash: inputHash, key: HASH_KEYS.sharp}}
                }
            });

        assert.strictEqual(result.current, true);
        assert.deepStrictEqual(result.present, ['favicon.ico']);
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
