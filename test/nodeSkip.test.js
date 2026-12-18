import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import ElevenLabs from '../src/classes/ElevenLabs.js';
import Sharp from '../src/classes/Sharp.js';
import Packfully from '../src/classes/Packfully.js';
import Stackfully from '../src/classes/Stackfully.js';
import LipSync from '../src/classes/LipSync.js';
import Transcription from '../src/classes/Transcription.js';
import Transcript from '../src/classes/Transcript.js';
import {describe, it, before, after} from 'node:test';
import {hashPayload, fileContentHash, predictSharpOutputs, listImageFiles} from '../src/helpers/imageHash.js';
import {resolveManifestPath, saveManifest, createManifest, mergeManifest} from '../src/helpers/manifest.js';
import {createNodeFs} from '../src/ports/nodeFs.js';
import {mkTemp, slashDir, writeMp3} from './helpers/fs.js';

/**
 * Durable Node skip checks — manifests.
 * Same expected skip vs dirty results on 1.x and 2.0.
 */

describe('node skip checks', () => {
    let
        tmp,
        spriteSrc;

    before(async () => {
        tmp = await mkTemp('dutifully-skip-');
        spriteSrc = path.join(tmp, 'sprites');
        await fs.mkdir(spriteSrc, {recursive: true});
        await fs.copyFile(
            path.join(import.meta.dirname, '../example/sprites/red.png'),
            path.join(spriteSrc, 'red.png')
        );
        await fs.copyFile(
            path.join(import.meta.dirname, '../example/sprites/blue.png'),
            path.join(spriteSrc, 'blue.png')
        );
    });

    after(async () => {
        if (tmp) {
            await fs.rm(tmp, {recursive: true, force: true});
        }
    });

    it('skips ElevenLabs when the manifest matches existing mp3s', async () => {
        const
            output = slashDir(path.join(tmp, 'vo-skip')),
            manifestDir = path.join(tmp, 'manifests-vo-skip'),
            files = {line1: 'Hello'},
            hash = new Transcript('Hello', {voice: 'voice1'}).getHash({seed: 'ElevenLabs'}),
            config = {
                files,
                voice: 'voice1',
                output,
                manifestDir
            },
            contents = {id: 'skip-vo', service: 'elevenlabs'},
            handler = new ElevenLabs({config, contents});

        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(output, 'line1.mp3'));
        await saveManifest(
            createNodeFs(),
            resolveManifestPath({service: 'elevenlabs', config, contents}),
            mergeManifest(createManifest('elevenlabs'), {
                'line1.mp3': {hash, key: 'GenerationHash'}
            }, [], 'elevenlabs')
        );

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All voice-over files already exist/
        );
    });

    it('marks ElevenLabs dirty when an existing mp3 is empty', async () => {
        const
            output = slashDir(path.join(tmp, 'vo-empty')),
            manifestDir = path.join(tmp, 'manifests-vo-empty'),
            files = {line1: 'Hello'},
            hash = new Transcript('Hello', {voice: 'voice1'}).getHash({seed: 'ElevenLabs'}),
            config = {
                files,
                voice: 'voice1',
                output,
                manifestDir
            },
            contents = {id: 'empty-vo', service: 'elevenlabs'},
            handler = new ElevenLabs({config, contents});

        await fs.mkdir(output, {recursive: true});
        await fs.writeFile(path.join(output, 'line1.mp3'), Buffer.alloc(0));
        await saveManifest(
            createNodeFs(),
            resolveManifestPath({service: 'elevenlabs', config, contents}),
            mergeManifest(createManifest('elevenlabs'), {
                'line1.mp3': {hash, key: 'GenerationHash'}
            }, [], 'elevenlabs')
        );

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });

    it('marks ElevenLabs dirty when the manifest hash mismatches', async () => {
        const
            output = slashDir(path.join(tmp, 'vo-dirty')),
            manifestDir = path.join(tmp, 'manifests-vo-dirty'),
            files = {line1: 'Hello'},
            config = {
                files,
                voice: 'voice1',
                output,
                manifestDir
            },
            contents = {id: 'dirty-vo', service: 'elevenlabs'},
            handler = new ElevenLabs({config, contents});

        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(output, 'line1.mp3'));
        await saveManifest(
            createNodeFs(),
            resolveManifestPath({service: 'elevenlabs', config, contents}),
            mergeManifest(createManifest('elevenlabs'), {
                'line1.mp3': {hash: 'stale', key: 'GenerationHash'}
            }, [], 'elevenlabs')
        );

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });

    it('skips Sharp when outputs exist and the manifest matches', async () => {
        const
            src = slashDir(spriteSrc),
            output = slashDir(path.join(tmp, 'sharp-skip')),
            manifestDir = path.join(tmp, 'manifests-sharp-skip'),
            options = {format: 'png'},
            sourceHash = await fileContentHash(path.join(spriteSrc, 'red.png')),
            inputHash = hashPayload({
                source: sourceHash,
                options
            }),
            expected = predictSharpOutputs('red.png', options),
            config = {
                src: spriteSrc,
                output,
                options,
                manifestDir
            },
            contents = {id: 'skip-sharp', service: 'sharp'};

        await fs.mkdir(output, {recursive: true});
        await fs.copyFile(path.join(spriteSrc, 'red.png'), path.join(output, expected[0]));
        await fs.copyFile(path.join(spriteSrc, 'blue.png'), path.join(output, 'blue.png'));
        await saveManifest(
            createNodeFs(),
            resolveManifestPath({service: 'sharp', config, contents}),
            mergeManifest(createManifest('sharp'), {
                [expected[0]]: {hash: inputHash, key: 'CheerfullySharpHash'},
                'blue.png': {
                    hash: hashPayload({
                        source: await fileContentHash(path.join(spriteSrc, 'blue.png')),
                        options
                    }),
                    key: 'CheerfullySharpHash'
                }
            }, [], 'sharp')
        );

        const
            handler = new Sharp({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All sharp outputs already up to date/
        );
        assert.ok(src);
    });

    it('skips Packfully when atlas PNGs exist and the manifest matches', async () => {
        const
            output = slashDir(path.join(tmp, 'pack-skip')),
            manifestDir = path.join(tmp, 'manifests-pack-skip'),
            options = {prefix: 'packed'},
            sprites = (await listImageFiles(spriteSrc)).sort(),
            byteHashes = {},
            config = {
                src: spriteSrc,
                output,
                options,
                manifestDir
            },
            contents = {id: 'skip-pack', service: 'packfully'};

        for (const name of sprites) {
            byteHashes[name] = await fileContentHash(path.join(spriteSrc, name));
        }

        const
            inputHash = hashPayload({
                sprites: byteHashes,
                options,
                formats: ['texturepacker'],
                files: {}
            });

        await fs.mkdir(output, {recursive: true});
        await fs.copyFile(path.join(spriteSrc, 'red.png'), path.join(output, 'packed-0.png'));
        await saveManifest(
            createNodeFs(),
            resolveManifestPath({service: 'packfully', config, contents}),
            mergeManifest(createManifest('packfully'), {
                'packed-0.png': {hash: inputHash, key: 'CheerfullyPackfullyHash'}
            }, [], 'packfully')
        );

        const
            handler = new Packfully({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All packfully outputs already up to date/
        );
    });

    it('skips Stackfully when composite outputs exist and the manifest matches', async () => {
        const
            output = slashDir(path.join(tmp, 'stack-skip')),
            manifestDir = path.join(tmp, 'manifests-stack-skip'),
            outputs = {
                'hero.png': {
                    layers: ['red.png']
                }
            },
            sourceHashes = {
                'blue.png': await fileContentHash(path.join(spriteSrc, 'blue.png')),
                'red.png': await fileContentHash(path.join(spriteSrc, 'red.png'))
            },
            inputHash = hashPayload({
                options: {},
                output: 'hero.png',
                recipe: outputs['hero.png'],
                layers: {'red.png': sourceHashes['red.png']}
            }),
            config = {
                src: spriteSrc,
                output,
                outputs,
                manifestDir
            },
            contents = {id: 'skip-stack', service: 'stackfully'};

        await fs.mkdir(output, {recursive: true});
        await fs.copyFile(path.join(spriteSrc, 'red.png'), path.join(output, 'hero.png'));
        await saveManifest(
            createNodeFs(),
            resolveManifestPath({service: 'stackfully', config, contents}),
            mergeManifest(createManifest('stackfully'), {
                'hero.png': {hash: inputHash, key: 'CheerfullyStackfullyHash'}
            }, [], 'stackfully')
        );

        const
            handler = new Stackfully({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All stackfully outputs already up to date/
        );
    });

    it('skips LipSync json export when the manifest matches the source audio', async () => {
        const
            src = slashDir(path.join(tmp, 'lipsync-src')),
            output = slashDir(path.join(tmp, 'lipsync-out')),
            config = {
                src,
                output,
                files: {line1: 'Hello'},
                exports: ['json'],
                manifestDir: path.join(tmp, 'manifests-lip-skip')
            },
            contents = {id: 'skip-lip', service: 'rhubarb'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(src, 'line1.mp3'));
        await fs.writeFile(path.join(output, 'mouthCues.json'), JSON.stringify({
            line1: {mouthCues: []}
        }));
        await saveManifest(
            createNodeFs(),
            resolveManifestPath({service: 'rhubarb', config, contents}),
            mergeManifest(createManifest('rhubarb'), {
                'lipsync:line1': {
                    hash: hashPayload({
                        source: await fileContentHash(path.join(src, 'line1.mp3')),
                        formats: ['json'],
                        service: 'rhubarb'
                    }),
                    key: 'LipSyncHash'
                }
            }, [], 'rhubarb')
        );

        const
            handler = new LipSync({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /Lip-sync already up to date/
        );
    });

    it('marks LipSync dirty when the manifest is missing', async () => {
        const
            src = slashDir(path.join(tmp, 'lipsync-src-dirty')),
            output = slashDir(path.join(tmp, 'lipsync-out-dirty')),
            config = {
                src,
                output,
                files: {line1: 'Hello'},
                exports: ['json'],
                manifestDir: path.join(tmp, 'manifests-lip-dirty')
            },
            contents = {id: 'dirty-lip', service: 'rhubarb'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(src, 'line1.mp3'));
        await fs.writeFile(path.join(output, 'mouthCues.json'), JSON.stringify({
            line1: {mouthCues: []}
        }));

        const
            handler = new LipSync({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });

    it('skips Transcription json when the manifest matches the source audio', async () => {
        const
            src = slashDir(path.join(tmp, 'cap-src')),
            output = slashDir(path.join(tmp, 'cap-out')),
            transcript = new Transcript('Hello captions', {voice: 'voice1'}),
            config = {
                src,
                output,
                files: {line1: 'Hello captions'},
                voice: 'voice1',
                format: 'json',
                manifestDir: path.join(tmp, 'manifests-cap-skip')
            },
            contents = {id: 'skip-cap', service: 'transcription'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(src, 'line1.mp3'));
        await fs.writeFile(path.join(output, 'captions.json'), JSON.stringify({
            line1: [{content: 'Hello captions'}]
        }));
        await saveManifest(
            createNodeFs(),
            resolveManifestPath({service: 'transcription', config, contents}),
            mergeManifest(createManifest('transcription'), {
                'audio:line1': {
                    hash: hashPayload({
                        source: await fileContentHash(path.join(src, 'line1.mp3')),
                        caption: transcript.toJSON(),
                        formats: ['json']
                    }),
                    key: 'TranscriptionHash'
                }
            }, [], 'transcription')
        );

        const
            handler = new Transcription({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /Captions already up to date/
        );
    });

    it('marks Transcription dirty when the manifest is missing', async () => {
        const
            src = slashDir(path.join(tmp, 'cap-src-dirty')),
            output = slashDir(path.join(tmp, 'cap-out-dirty')),
            config = {
                src,
                output,
                files: {line1: 'Hello captions'},
                voice: 'voice1',
                format: 'json',
                manifestDir: path.join(tmp, 'manifests-cap-dirty')
            },
            contents = {id: 'dirty-cap', service: 'transcription'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(src, 'line1.mp3'));
        await fs.writeFile(path.join(output, 'captions.json'), JSON.stringify({
            line1: [{content: 'Hello captions'}]
        }));

        const
            handler = new Transcription({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });
});
