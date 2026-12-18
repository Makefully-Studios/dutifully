/**
 * Durable public 1.x load + CLI startup checks.
 */
const
    {describe, it} = require('node:test'),
    assert = require('node:assert/strict'),
    {spawnSync} = require('child_process'),
    fs = require('fs').promises,
    path = require('path'),
    {mkTemp} = require('./helpers/fs.js'),
    root = path.join(__dirname, '..');

describe('public API', () => {
    it('loads the Node entry as a function with say()', () => {
        const
            cheer = require('../src/index.js');

        assert.equal(typeof cheer, 'function');
        assert.equal(typeof cheer.say, 'function');
    });

    it('loads the browser entry factory and helpers', () => {
        const
            browser = require('../src/browser.js');

        assert.equal(typeof browser.createDutifully, 'function');
        assert.equal(typeof browser.createMemoryFs, 'function');
        assert.equal(typeof browser.createFflateZip, 'function');
        assert.equal(typeof browser.resolveManifestPath, 'function');
        assert.equal(typeof browser.MANIFEST_FILENAME, 'string');
        assert.equal(typeof browser.DEFAULT_MANIFEST_DIR, 'string');
    });

    it('prints say CLI usage when no text is given', () => {
        const
            result = spawnSync(process.execPath, [path.join(root, 'say.js')], {
                encoding: 'utf8'
            });

        assert.equal(result.status, 1);
        assert.match(result.stderr, /Usage: say/);
    });

    it('fails say() cleanly when server credentials are missing', async () => {
        const
            tmp = await mkTemp('dutifully-cli-'),
            result = spawnSync(process.execPath, [path.join(root, 'say.js'), 'Hello'], {
                cwd: tmp,
                encoding: 'utf8'
            });

        assert.notEqual(result.status, 0);
        assert.match(`${result.stderr}${result.stdout}`, /voice|server|accessToken|ElevenLabs/i);
        await fs.rm(tmp, {recursive: true, force: true});
    });

    it('starts cheer CLI far enough to finish with no jobs configured', async () => {
        const
            tmp = await mkTemp('dutifully-cheer-'),
            result = spawnSync(process.execPath, [path.join(root, 'cheer.js')], {
                cwd: tmp,
                encoding: 'utf8'
            });

        assert.equal(result.status, 0);
        await fs.rm(tmp, {recursive: true, force: true});
    });
});
