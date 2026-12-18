/**
 * Durable hash identity — same expected results on 1.x and 2.0.
 */
const
    {describe, it} = require('node:test'),
    assert = require('node:assert/strict'),
    crypto = require('crypto'),
    fs = require('fs').promises,
    path = require('path'),
    {pureSha256, sha256HexSync, sha256Hex} = require('../src/helpers/sha256.js'),
    Transcript = require('../src/classes/Transcript.js'),
    {hashPayload: nodeHashPayload, fileContentHash} = require('../src/helpers/imageHash.js'),
    {hashPayload: browserHashPayload} = require('../src/browser/hashPayload.js'),
    {hashBytesHex} = require('../src/browser/hashBytes.js'),
    {mkTemp} = require('./helpers/fs.js'),
    GOLDEN_X = '2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881';

describe('hash identity', () => {
    it('pins sha256("x") and matches Node crypto', async () => {
        const
            nodeHex = crypto.createHash('sha256').update('x').digest('hex');

        assert.equal(nodeHex, GOLDEN_X);
        assert.equal(sha256HexSync('x'), GOLDEN_X);
        assert.equal(pureSha256('x'), GOLDEN_X);
        assert.equal(await sha256Hex('x'), GOLDEN_X);
    });

    it('matches Node crypto for representative text payloads', () => {
        const
            samples = [
                '',
                'ElevenLabs{"hello":"world"}',
                JSON.stringify({b: 2, a: [1, {z: 9, y: 8}]})
            ];

        for (const sample of samples) {
            const
                nodeHex = crypto.createHash('sha256').update(String(sample)).digest('hex');

            assert.equal(sha256HexSync(sample), nodeHex);
            assert.equal(pureSha256(sample), nodeHex);
        }
    });

    it('keeps Transcript.getHash stable for a fixed script and seed', () => {
        const
            transcript = new Transcript('Hello', {voice: 'voice1'}),
            seed = 'ElevenLabs',
            expected = sha256HexSync(seed + JSON.stringify(transcript.toJSON()));

        assert.equal(transcript.getHash({seed}), expected);
        assert.equal(transcript.getHash({seed: 'Amazon Polly'}) === expected, false);
    });

    it('keeps Node and browser hashPayload identical', () => {
        const
            parts = {b: 2, a: [1, {z: 9, y: 8}], source: 'abc'};

        assert.equal(nodeHashPayload(parts), browserHashPayload(parts));
        assert.equal(
            nodeHashPayload({options: {quality: 80}}),
            browserHashPayload({options: {quality: 80}})
        );
        assert.notEqual(
            nodeHashPayload({options: {quality: 80}}),
            nodeHashPayload({options: {quality: 90}})
        );
    });

    it('matches Node fileContentHash and hashBytesHex for the same bytes', async () => {
        const
            tmp = await mkTemp('dutifully-hash-'),
            file = path.join(tmp, 'bytes.bin'),
            bytes = Buffer.from([0, 1, 2, 250, 251, 252, 13, 10, 255]);

        await fs.writeFile(file, bytes);

        const
            fileHex = await fileContentHash(file),
            byteHex = hashBytesHex(bytes);

        assert.equal(byteHex, fileHex);
        assert.equal(fileHex, crypto.createHash('sha256').update(bytes).digest('hex'));

        await fs.rm(tmp, {recursive: true, force: true});
    });
});
