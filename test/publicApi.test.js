import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import cheer from '../src/index.js';
import * as browser from '../src/browser.js';
import {describe, it} from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkTemp} from './helpers/fs.js';

/**
 * Durable public 1.x load + CLI startup checks.
 */
const
    root = path.join(import.meta.dirname, '..');

describe('public API', () => {
    it('loads the Node entry as a function with say()', () => {
        

        assert.equal(typeof cheer, 'function');
        assert.equal(typeof cheer.say, 'function');
    });

    it('loads the browser entry factory and helpers', () => {
        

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

    it('ships an ESM 2.0 package without embed-only dependencies', async () => {
        const
            pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));

        assert.equal(pkg.type, 'module');
        assert.equal(pkg.version, '2.1.0');
        assert.equal(pkg.exports['./browser'], './src/browser.js');
        assert.equal(pkg.dependencies.sharp, undefined);
        assert.equal(pkg.dependencies['node-id3'], undefined);
        assert.equal(pkg.dependencies['png-chunk-text'], undefined);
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
