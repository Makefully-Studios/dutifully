/**
 * 1.x-only embed compatibility. Expected to change at 2.0.
 */
const
    {describe, it, before, after} = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('fs').promises,
    path = require('path'),
    sharp = require('sharp'),
    ElevenLabs = require('../src/classes/ElevenLabs.js'),
    Sharp = require('../src/classes/Sharp.js'),
    LipSync = require('../src/classes/LipSync.js'),
    Transcription = require('../src/classes/Transcription.js'),
    Transcript = require('../src/classes/Transcript.js'),
    getImageFile = require('../src/helpers/getImageFile.js'),
    {HASH_KEYS, writeImageHashes, hashPayload, fileContentHash, predictSharpOutputs} = require('../src/helpers/imageHash.js'),
    {mkTemp, slashDir, writeMp3} = require('./helpers/fs.js');

describe('1.x embed compatibility', () => {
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

    it('VO dual: matching GenerationHash skips when no manifest exists', async () => {
        const
            output = slashDir(path.join(tmp, 'vo-embed-match')),
            hash = new Transcript('Hello', {voice: 'voice1'}).getHash({seed: 'ElevenLabs'}),
            config = {
                files: {line1: 'Hello'},
                voice: 'voice1',
                output,
                manifestDir: path.join(tmp, 'manifests-vo-embed-match')
            },
            contents = {id: 'embed-vo', service: 'elevenlabs'};

        await writeMp3(path.join(output, 'line1.mp3'), {
            userDefinedText: [{description: 'GenerationHash', value: hash}]
        });

        const
            handler = new ElevenLabs({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All voice-over files already exist/
        );
    });

    it('VO dual: missing embed keeps the existing mp3', async () => {
        const
            output = slashDir(path.join(tmp, 'vo-embed-missing')),
            config = {
                files: {line1: 'Hello'},
                voice: 'voice1',
                output,
                manifestDir: path.join(tmp, 'manifests-vo-embed-missing')
            },
            contents = {id: 'embed-vo-keep', service: 'elevenlabs'};

        await writeMp3(path.join(output, 'line1.mp3'));

        const
            handler = new ElevenLabs({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All voice-over files already exist/
        );
    });

    it('VO dual: mismatched GenerationHash regenerates', async () => {
        const
            output = slashDir(path.join(tmp, 'vo-embed-bad')),
            config = {
                files: {line1: 'Hello'},
                voice: 'voice1',
                output,
                manifestDir: path.join(tmp, 'manifests-vo-embed-bad')
            },
            contents = {id: 'embed-vo-bad', service: 'elevenlabs'};

        await writeMp3(path.join(output, 'line1.mp3'), {
            userDefinedText: [{description: 'GenerationHash', value: 'other'}]
        });

        const
            handler = new ElevenLabs({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });

    it('image dual: matching embed skips when no manifest exists', async () => {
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
        await fs.copyFile(path.join(__dirname, '../example/sprites/red.png'), path.join(src, 'red.png'));
        await fs.copyFile(path.join(src, 'red.png'), path.join(output, 'red.png'));

        const
            inputHash = hashPayload({
                source: await fileContentHash(path.join(src, 'red.png')),
                options
            });

        await writeImageHashes({
            outputDir: output,
            files: predictSharpOutputs('red.png', options),
            inputHash,
            hashKey: HASH_KEYS.sharp
        });

        const
            handler = new Sharp({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All sharp outputs already up to date/
        );
    });

    it('image dual: missing embed is dirty', async () => {
        const
            src = path.join(tmp, 'img-src-dirty'),
            output = slashDir(path.join(tmp, 'img-out-dirty')),
            config = {
                src,
                output,
                options: {format: 'png'},
                manifestDir: path.join(tmp, 'manifests-img-dirty')
            },
            contents = {id: 'embed-img-dirty', service: 'sharp'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await fs.copyFile(path.join(__dirname, '../example/sprites/red.png'), path.join(src, 'red.png'));
        await fs.copyFile(path.join(src, 'red.png'), path.join(output, 'red.png'));

        const
            handler = new Sharp({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['red.png']);
    });

    it('round-trips client embed writes for png/jpeg/gif/webp', async () => {
        const
            make = async (name, format) => {
                const
                    file = path.join(tmp, name),
                    pipeline = sharp({
                        create: {
                            width: 8,
                            height: 8,
                            channels: 3,
                            background: {r: 9, g: 8, b: 7}
                        }
                    });

                if (format === 'jpg') {
                    await pipeline.jpeg().toFile(file);
                } else if (format === 'gif') {
                    await pipeline.gif().toFile(file);
                } else if (format === 'webp') {
                    await pipeline.webp().toFile(file);
                } else {
                    await pipeline.png().toFile(file);
                }

                return file;
            };

        for (const [name, format] of [['a.png', 'png'], ['a.jpg', 'jpg'], ['a.gif', 'gif'], ['a.webp', 'webp']]) {
            const
                file = await make(name, format),
                img = await getImageFile(file);

            img.addHash('embed-1', {hashKey: HASH_KEYS.sharp});
            await img.save();

            const
                again = await getImageFile(file);

            assert.equal(again.getHash({hashKey: HASH_KEYS.sharp}), 'embed-1');
        }
    });

    it('Transcription mp3 uses CaptionHash as the 1.x skip signal', async () => {
        const
            src = slashDir(path.join(tmp, 'cap-mp3-src')),
            output = slashDir(path.join(tmp, 'cap-mp3-out')),
            hash = new Transcript('Hello captions', {voice: 'voice1'}).getHash(),
            config = {
                src,
                output,
                files: {line1: 'Hello captions'},
                voice: 'voice1',
                format: 'mp3'
            },
            contents = {id: 'embed-cap', service: 'transcription'};

        await fs.mkdir(src, {recursive: true});
        await writeMp3(path.join(src, 'line1.mp3'));
        await writeMp3(path.join(output, 'line1.mp3'), {
            userDefinedText: [{description: 'CaptionHash', value: hash}],
            unsynchronisedLyrics: {language: 'eng', text: 'Hello captions'}
        });

        const
            handler = new Transcription({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /Captions already up to date/
        );
    });

    it('LipSync mp3 export skips when SYLT shortText is lipsync', async () => {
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
        await writeMp3(path.join(src, 'line1.mp3'));
        await writeMp3(path.join(output, 'line1.mp3'), {
            synchronisedLyrics: [{
                language: 'eng',
                shortText: 'lipsync',
                contentType: 1,
                timeStampFormat: 2,
                synchronisedText: [{text: 'Hello', timeStamp: 0}]
            }]
        });

        const
            handler = new LipSync({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /Lip-sync already up to date/
        );
    });
});
