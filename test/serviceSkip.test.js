import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import {describe, it, before, after} from 'node:test';
import Classfully from '../src/classes/Classfully.js';
import Translate from '../src/classes/Translate.js';
import Rasterize from '../src/classes/Rasterize.js';
import FFMPEG from '../src/classes/FFMPEG.js';
import Metadata from '../src/classes/Metadata.js';
import {createNodeFs} from '../src/ports/nodeFs.js';
import {createNodeSkipIo} from '../src/helpers/nodeSkipIo.js';
import {resolveManifestPath, saveManifest, createManifest, mergeManifest} from '../src/helpers/manifest.js';
import {collectManifestUpdates} from '../src/helpers/assessSkip.js';
import {
    buildClassfullySkip,
    buildTranslateSkip,
    buildRasterizeSkip,
    buildFfmpegSkip,
    buildMetadataSkip
} from '../src/helpers/serviceSkip.js';
import {mkTemp, slashDir, writeMp3} from './helpers/fs.js';

describe('remaining service skip checks', () => {
    let
        tmp,
        spriteSrc;

    before(async () => {
        tmp = await mkTemp('dutifully-skip-more-');
        spriteSrc = path.join(tmp, 'sprites');
        await fs.mkdir(spriteSrc, {recursive: true});
        await fs.copyFile(
            path.join(import.meta.dirname, '../example/sprites/red.png'),
            path.join(spriteSrc, 'red.png')
        );
    });

    after(async () => {
        if (tmp) {
            await fs.rm(tmp, {recursive: true, force: true});
        }
    });

    const
        persistUnits = async ({service, config, contents, units, hashKey}) => {
            await saveManifest(
                createNodeFs(),
                resolveManifestPath({service, config, contents}),
                mergeManifest(createManifest(service), collectManifestUpdates(units, hashKey), [], service)
            );
        };

    it('skips Classfully when CSS outputs exist and the manifest matches', async () => {
        const
            output = slashDir(path.join(tmp, 'class-skip')),
            config = {
                src: spriteSrc,
                output,
                manifestDir: path.join(tmp, 'manifests-class-skip')
            },
            contents = {id: 'skip-class', service: 'classfully'};

        await fs.mkdir(output, {recursive: true});
        await fs.writeFile(path.join(output, 'red.css'), '.red{}');

        const
            built = await buildClassfullySkip({config, io: createNodeSkipIo(output)});

        await persistUnits({
            service: 'classfully',
            config,
            contents,
            units: built.units,
            hashKey: built.hashKey
        });

        const
            handler = new Classfully({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All classfully outputs already up to date/
        );
    });

    it('marks Classfully dirty when the manifest is missing', async () => {
        const
            output = slashDir(path.join(tmp, 'class-dirty')),
            config = {
                src: spriteSrc,
                output,
                manifestDir: path.join(tmp, 'manifests-class-dirty')
            },
            contents = {id: 'dirty-class', service: 'classfully'},
            handler = new Classfully({config, contents});

        await fs.mkdir(output, {recursive: true});
        await fs.writeFile(path.join(output, 'red.css'), '.red{}');
        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['red.png']);
    });

    it('skips Translate when locale outputs exist and the manifest matches', async () => {
        const
            output = slashDir(path.join(tmp, 'tr-skip')),
            config = {
                files: {hello: 'Hello'},
                language: 'en-US',
                languages: ['es-ES'],
                basename: 'script',
                format: 'json',
                output,
                manifestDir: path.join(tmp, 'manifests-tr-skip')
            },
            contents = {id: 'skip-tr', service: 'deepl'};

        await fs.mkdir(path.join(output, 'es-ES'), {recursive: true});
        await fs.writeFile(path.join(output, 'es-ES', 'script.json'), '{"hello":"Hola"}');

        const
            built = await buildTranslateSkip({
                config,
                service: 'deepl',
                io: createNodeSkipIo(output)
            });

        await persistUnits({
            service: 'deepl',
            config,
            contents,
            units: built.units,
            hashKey: built.hashKey
        });

        const
            handler = new Translate({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All translate outputs already up to date/
        );
    });

    it('marks Translate dirty when a locale output is missing', async () => {
        const
            output = slashDir(path.join(tmp, 'tr-dirty')),
            config = {
                files: {hello: 'Hello'},
                languages: ['es-ES'],
                basename: 'script',
                output,
                manifestDir: path.join(tmp, 'manifests-tr-dirty')
            },
            contents = {id: 'dirty-tr', service: 'deepl'},
            handler = new Translate({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['es-ES']);
        assert.deepEqual(handler.config.languages, ['es-ES']);
    });

    it('skips Rasterize when GIF output exists and the manifest matches', async () => {
        const
            src = path.join(tmp, 'lottie-skip'),
            output = slashDir(path.join(tmp, 'raster-skip')),
            config = {
                src,
                output,
                options: {exportFormat: 'gif', width: 32, height: 32},
                manifestDir: path.join(tmp, 'manifests-raster-skip')
            },
            contents = {id: 'skip-raster', service: 'rasterize'};

        await fs.mkdir(src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        await fs.writeFile(path.join(src, 'dot.json'), '{"v":"5.5.7"}');
        await fs.writeFile(path.join(output, 'dot.gif'), 'gif-bytes');

        const
            built = await buildRasterizeSkip({config, io: createNodeSkipIo(output)});

        await persistUnits({
            service: 'rasterize',
            config,
            contents,
            units: built.units,
            hashKey: built.hashKey
        });

        const
            handler = new Rasterize({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All rasterize outputs already up to date/
        );
    });

    it('skips in-place FFmpeg when output hashes and options match the manifest', async () => {
        const
            output = slashDir(path.join(tmp, 'ffmpeg-skip')),
            config = {
                src: output,
                output,
                options: {ac: 1},
                manifestDir: path.join(tmp, 'manifests-ffmpeg-skip')
            },
            contents = {id: 'skip-ffmpeg', service: 'ffmpeg'};

        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(output, 'line1.mp3'));

        const
            built = await buildFfmpegSkip({config, io: createNodeSkipIo(output)});

        await persistUnits({
            service: 'ffmpeg',
            config,
            contents,
            units: built.units,
            hashKey: built.hashKey
        });

        const
            handler = new FFMPEG({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All ffmpeg outputs already up to date/
        );
    });

    it('marks in-place FFmpeg dirty when the processed file bytes change', async () => {
        const
            output = slashDir(path.join(tmp, 'ffmpeg-dirty')),
            config = {
                src: output,
                output,
                options: {ac: 1},
                manifestDir: path.join(tmp, 'manifests-ffmpeg-dirty')
            },
            contents = {id: 'dirty-ffmpeg', service: 'ffmpeg'};

        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(output, 'line1.mp3'));

        const
            built = await buildFfmpegSkip({config, io: createNodeSkipIo(output)});

        await persistUnits({
            service: 'ffmpeg',
            config,
            contents,
            units: built.units,
            hashKey: built.hashKey
        });
        await fs.writeFile(path.join(output, 'line1.mp3'), Buffer.from('ID3changed-bytes'));

        const
            handler = new FFMPEG({config, contents});

        await handler.prepare({...contents, ...config});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });

    it('skips Metadata when tagged outputs and tag payloads match the manifest', async () => {
        const
            output = slashDir(path.join(tmp, 'meta-skip')),
            config = {
                src: output,
                output,
                files: {
                    'line1.mp3': {title: 'Hello'}
                },
                manifestDir: path.join(tmp, 'manifests-meta-skip')
            },
            contents = {id: 'skip-meta', service: 'metadata'};

        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(output, 'line1.mp3'));

        const
            built = await buildMetadataSkip({config, io: createNodeSkipIo(output)});

        await persistUnits({
            service: 'metadata',
            config,
            contents,
            units: built.units,
            hashKey: built.hashKey
        });

        const
            handler = new Metadata({config, contents});

        await assert.rejects(
            () => handler.prepare({...contents, ...config}),
            /All metadata outputs already up to date/
        );
    });

    it('marks Metadata dirty when requested tags change', async () => {
        const
            output = slashDir(path.join(tmp, 'meta-dirty')),
            config = {
                src: output,
                output,
                files: {
                    'line1.mp3': {title: 'Hello'}
                },
                manifestDir: path.join(tmp, 'manifests-meta-dirty')
            },
            contents = {id: 'dirty-meta', service: 'metadata'};

        await fs.mkdir(output, {recursive: true});
        await writeMp3(path.join(output, 'line1.mp3'));

        const
            built = await buildMetadataSkip({config, io: createNodeSkipIo(output)});

        await persistUnits({
            service: 'metadata',
            config,
            contents,
            units: built.units,
            hashKey: built.hashKey
        });

        const
            nextConfig = {
                ...config,
                files: {
                    'line1.mp3': {title: 'Changed'}
                }
            },
            handler = new Metadata({config: nextConfig, contents});

        await handler.prepare({...contents, ...nextConfig});
        assert.deepEqual(handler.updateList, ['line1.mp3']);
    });
});
