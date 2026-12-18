/**
 * 2.0 embed retirement. Legacy embeds without a manifest no longer skip.
 */
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import ElevenLabs from '../src/classes/ElevenLabs.js';
import Sharp from '../src/classes/Sharp.js';
import LipSync from '../src/classes/LipSync.js';
import Transcription from '../src/classes/Transcription.js';
import {describe, it, before, after} from 'node:test';
import {hashPayload, fileContentHash, predictSharpOutputs} from '../src/helpers/imageHash.js';
import {mkTemp, slashDir, writeMp3} from './helpers/fs.js';

describe('2.0 embed retirement', () => {
    let
        tmp;

    before(async () => {
        tmp = await mkTemp('dutifully-embed-');
    });

    after(async () => {
        if (tmp) {
            await fs.rm(tmp, {recursive: true, force: true});
        }
    });

    it('VO: existing mp3 without a manifest is dirty', async () => {
        const
            output = slashDir(path.join(tmp, 'vo-embed-match')),
            config = {
                files: {line1: 'Hello'},
                voice: 'voice1',
                output,
                manifestDir: path.join(tmp, 'manifests-vo-embed-match')
            },
            contents = {id: 'embed-vo', service: 'elevenlabs'};

        await writeMp3(path.join(output, 'line1.mp3'));

        const
            handler = new ElevenLabs({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });

    it('image: existing output without a manifest is dirty', async () => {
        const
            src = path.join(tmp, 'img-src'),
            output = slashDir(path.join(tmp, 'img-out-match')),
            options = {format: 'png'},
            config = {
                src,
                output,
                options,
                manifestDir: path.join(tmp, 'manifests-img-match')
            },
            contents = {id: 'embed-img', service: 'sharp'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await fs.copyFile(path.join(import.meta.dirname, '../example/sprites/red.png'), path.join(src, 'red.png'));
        await fs.copyFile(path.join(src, 'red.png'), path.join(output, 'red.png'));

        const
            handler = new Sharp({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['red.png']);
        assert.ok(predictSharpOutputs('red.png', options).includes('red.png'));
        assert.ok(hashPayload({
            source: await fileContentHash(path.join(src, 'red.png')),
            options
        }));
    });

    it('Transcription mp3 CaptionHash is not a skip signal', async () => {
        const
            src = slashDir(path.join(tmp, 'cap-mp3-src')),
            output = slashDir(path.join(tmp, 'cap-mp3-out')),
            config = {
                src,
                output,
                files: {line1: 'Hello captions'},
                voice: 'voice1',
                format: 'mp3'
            },
            contents = {id: 'embed-cap', service: 'transcription'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(src, 'line1.mp3'));
        await writeMp3(path.join(output, 'line1.mp3'));

        const
            handler = new Transcription({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });

    it('LipSync mp3 SYLT is not a skip signal', async () => {
        const
            src = slashDir(path.join(tmp, 'lip-mp3-src')),
            output = slashDir(path.join(tmp, 'lip-mp3-out')),
            config = {
                src,
                output,
                files: {line1: 'Hello'},
                exports: ['mp3']
            },
            contents = {id: 'embed-lip', service: 'rhubarb'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(src, 'line1.mp3'));
        await writeMp3(path.join(output, 'line1.mp3'));

        const
            handler = new LipSync({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });
});
