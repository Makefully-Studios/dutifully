import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import cheer from '../src/index.js';
import {describe, it, before} from 'node:test';
import {createDutifully, createMemoryFs} from '../src/browser.js';
import {mkTemp, slashDir} from '../test/helpers/fs.js';
import {root, loadEnv, normalizeLiveEnv, assertLiveEnv, pingServer, withSendSpy, captureWarns, assertNoJobErrors, copyDirFiles, seedMemoryFsFromDir} from './helpers.js';

/**
 * Full live Cheerfully sign-off suite.
 * Requires env-cheerfully.json and a reachable server. Missing config is a failure.
 */
const
    LIVE_TIMEOUT = 10 * 60 * 1000,
    MIN_LOTTIE = {
        v: '5.5.7',
        fr: 30,
        ip: 0,
        op: 2,
        w: 32,
        h: 32,
        nm: 'dot',
        ddd: 0,
        assets: [],
        layers: [{
            ddd: 0,
            ind: 1,
            ty: 4,
            nm: 'rect',
            sr: 1,
            ks: {
                o: {a: 0, k: 100},
                r: {a: 0, k: 0},
                p: {a: 0, k: [16, 16, 0]},
                a: {a: 0, k: [0, 0, 0]},
                s: {a: 0, k: [100, 100, 100]}
            },
            ao: 0,
            shapes: [{
                ty: 'rc',
                d: 1,
                s: {a: 0, k: [20, 20]},
                p: {a: 0, k: [0, 0]},
                r: {a: 0, k: 0}
            }, {
                ty: 'fl',
                c: {a: 0, k: [1, 0, 0, 1]},
                o: {a: 0, k: 100}
            }],
            ip: 0,
            op: 2,
            st: 0,
            bm: 0
        }]
    };

describe('live Cheerfully suite', {timeout: 30 * 60 * 1000}, () => {
    let
        env,
        tmp,
        spriteSrc,
        classSrc,
        scriptPath,
        voOut,
        voice;

    before(async () => {
        env = normalizeLiveEnv(await loadEnv());
        assertLiveEnv(env);
        await pingServer(env);

        tmp = await mkTemp('dutifully-live-');
        spriteSrc = path.join(tmp, 'sprites');
        classSrc = path.join(tmp, 'classfully');
        scriptPath = path.join(tmp, 'script.json');
        voOut = slashDir(path.join(tmp, 'vo'));

        await copyDirFiles(path.join(root, 'example/sprites'), spriteSrc);
        await copyDirFiles(path.join(root, 'example/classfully'), classSrc);
        await fs.copyFile(path.join(root, 'example/script.json'), scriptPath);
        await fs.mkdir(voOut, {recursive: true});
        voice = JSON.parse(await fs.readFile(path.join(root, 'cheerfully.json'), 'utf8')).elevenlabs?.[0]?.voice;
    });

    const
        base = () => ({
            id: 'dutifully-live',
            server: env.server,
            accessToken: env.accessToken,
            auth: env.auth,
            elevenLabsApiKey: env.elevenLabsApiKey,
            manifestDir: path.join(tmp, 'manifests')
        }),
        runNode = async (contents) => {
            const
                {warns} = await captureWarns(() => cheer({
                    ...base(),
                    ...contents
                }));

            assertNoJobErrors(warns);
        },
        listOutputs = async (dir) => {
            try {
                return await fs.readdir(dir);
            } catch (e) {
                return [];
            }
        },
        ensureVo = async () => {
            assert.ok(voice, 'cheerfully.json elevenlabs voice is required for live VO');
            if ((await listOutputs(voOut)).some((name) => name.endsWith('.mp3'))) {
                return;
            }

            await runNode({
                service: 'elevenlabs',
                elevenlabs: [{
                    id: 'live-vo',
                    script: scriptPath,
                    output: voOut,
                    voice
                }]
            });
            const
                voNames = (await listOutputs(voOut)).filter((name) => name.endsWith('.mp3'));

            assert.ok(voNames.length > 0);
            for (const name of voNames) {
                const
                    stat = await fs.stat(path.join(voOut, name));

                assert.ok(stat.size > 0, `${name} should contain audio`);
            }
        };

    it('runs Node packfully and skips the second Yap send', async () => {
        const
            output = slashDir(path.join(tmp, 'atlases')),
            job = {
                id: 'live-pack',
                src: spriteSrc,
                output,
                options: {prefix: 'packed', maxWidth: 512, maxHeight: 512}
            };

        await runNode({service: 'packfully', packfully: [job]});
        const
            first = await listOutputs(output);

        assert.ok(first.some((name) => name.startsWith('packed-') && name.endsWith('.png')));

        const
            {calls} = await withSendSpy(() => runNode({service: 'packfully', packfully: [job]}));

        assert.equal(calls.length, 0);
    });

    it('runs Node sharp and skips the second Yap send', async () => {
        const
            output = slashDir(path.join(tmp, 'sharp')),
            job = {
                id: 'live-sharp',
                src: spriteSrc,
                output,
                options: {format: 'png'}
            };

        await runNode({service: 'sharp', sharp: [job]});
        assert.ok((await listOutputs(output)).includes('red.png'));

        const
            {calls} = await withSendSpy(() => runNode({service: 'sharp', sharp: [job]}));

        assert.equal(calls.length, 0);
    });

    it('runs Node stackfully and skips the second Yap send', async () => {
        const
            output = slashDir(path.join(tmp, 'stack')),
            job = {
                id: 'live-stack',
                src: spriteSrc,
                output,
                outputs: {
                    'hero.png': {
                        width: 64,
                        height: 64,
                        layers: ['red.png', 'blue.png']
                    }
                }
            };

        await runNode({service: 'stackfully', stackfully: [job]});
        assert.ok((await listOutputs(output)).includes('hero.png'));

        const
            {calls} = await withSendSpy(() => runNode({service: 'stackfully', stackfully: [job]}));

        assert.equal(calls.length, 0);
    });

    it('runs Node classfully and skips the second Yap send', async () => {
        const
            output = slashDir(path.join(tmp, 'classfully-out')),
            job = {
                id: 'live-class',
                src: classSrc,
                output,
                files: {
                    'swatch.png': {className: 'swatch', css: 'swatch.css'}
                }
            };

        await runNode({
            service: 'classfully',
            classfully: [job]
        });

        const
            names = await listOutputs(output);

        assert.ok(names.includes('swatch.css') || names.some((name) => name.endsWith('.css')));

        const
            {calls} = await withSendSpy(() => runNode({service: 'classfully', classfully: [job]}));

        assert.equal(calls.length, 0);
    });

    it('runs Node elevenlabs voiceover and skips the second Yap send', async () => {
        const
            job = {
                id: 'live-vo',
                script: scriptPath,
                output: voOut,
                voice
            };

        await ensureVo();

        const
            {calls} = await withSendSpy(() => runNode({service: 'elevenlabs', elevenlabs: [job]}));

        assert.equal(calls.filter((call) => call.service === 'elevenlabs').length, 0);
    });

    it('runs Node transcription against generated VO', async () => {
        const
            output = slashDir(path.join(tmp, 'captions'));

        await ensureVo();
        await runNode({
            service: 'transcription',
            transcription: [{
                id: 'live-cap',
                script: scriptPath,
                src: voOut,
                output,
                format: 'json',
                language: 'en-US',
                voice
            }]
        });

        assert.ok((await listOutputs(output)).includes('captions.json'));
        const
            captions = JSON.parse(await fs.readFile(path.join(output, 'captions.json'), 'utf8'));

        assert.ok(captions.welcome);
        assert.ok(captions.multi);
    });

    it('runs Node rhubarb lipsync against generated VO', async () => {
        const
            output = slashDir(path.join(tmp, 'lipsync'));

        await ensureVo();
        await runNode({
            service: 'rhubarb',
            rhubarb: [{
                id: 'live-lip',
                script: scriptPath,
                src: voOut,
                output,
                exports: ['json']
            }]
        });

        assert.ok((await listOutputs(output)).includes('mouthCues.json'));
    });

    it('runs Node translate and skips the second Yap send', async () => {
        const
            output = slashDir(path.join(tmp, 'scripts')),
            job = {
                id: 'live-tr',
                script: scriptPath,
                language: 'en-US',
                languages: ['es-ES'],
                output,
                provider: 'amazon'
            };

        await runNode({
            service: 'translate',
            translate: [job]
        });

        const
            names = await listOutputs(output);

        assert.ok(names.length > 0);

        const
            {calls} = await withSendSpy(() => runNode({service: 'translate', translate: [job]}));

        assert.equal(calls.length, 0);
    });

    it('runs Node ffmpeg against generated VO and skips the second Yap send', async () => {
        const
            output = slashDir(path.join(tmp, 'ffmpeg')),
            job = {
                id: 'live-ffmpeg',
                src: slashDir(path.join(tmp, 'ffmpeg-src')),
                output,
                options: {ac: 1}
            };

        await ensureVo();
        await fs.mkdir(job.src, {recursive: true});
        await fs.mkdir(output, {recursive: true});
        for (const name of await listOutputs(voOut)) {
            if (name.endsWith('.mp3') && name !== 'multi.mp3') {
                await fs.copyFile(path.join(voOut, name), path.join(job.src, name));
            }
        }
        await runNode({
            service: 'ffmpeg',
            ffmpeg: [job]
        });

        assert.ok((await listOutputs(output)).length > 0);

        const
            {calls} = await withSendSpy(() => runNode({service: 'ffmpeg', ffmpeg: [job]}));

        assert.equal(calls.length, 0);
    });

    it('runs Node rasterize against a Lottie fixture and skips the second Yap send', async () => {
        const
            src = path.join(tmp, 'lottie'),
            output = slashDir(path.join(tmp, 'raster')),
            job = {
                id: 'live-raster',
                src,
                output,
                options: {exportFormat: 'gif', width: 32, height: 32}
            };

        await fs.mkdir(src, {recursive: true});
        await fs.writeFile(path.join(src, 'dot.json'), JSON.stringify(MIN_LOTTIE));
        await runNode({
            service: 'rasterize',
            rasterize: [job]
        });

        assert.ok((await listOutputs(output)).some((name) => name.endsWith('.gif')));

        const
            {calls} = await withSendSpy(() => runNode({service: 'rasterize', rasterize: [job]}));

        assert.equal(calls.length, 0);
    });

    it('runs Node metadata against generated VO and skips the second Yap send', async () => {
        const
            files = {};

        await ensureVo();
        for (const name of await listOutputs(voOut)) {
            if (name.endsWith('.mp3')) {
                files[name] = {title: name};
            }
        }

        const
            job = {
                id: 'live-meta',
                src: voOut,
                output: voOut,
                files
            };

        await runNode({
            service: 'metadata',
            metadata: [job]
        });
        assert.ok(Object.keys(files).length > 0);
        const
            log = JSON.parse(await fs.readFile(path.join(voOut, 'log.json'), 'utf8'));

        assert.deepEqual(log.errors || [], []);

        const
            {calls} = await withSendSpy(() => runNode({service: 'metadata', metadata: [job]}));

        assert.equal(calls.length, 0);
    });

    it('sends Authorization Bearer on Yap submit', async () => {
        const
            output = slashDir(path.join(tmp, 'auth-pack')),
            seen = [],
            protocol = String(env.server).startsWith('https') ? https : http,
            original = protocol.request;

        protocol.request = function (url, opts, cb) {
            seen.push(opts?.headers || {});
            return original.apply(this, arguments);
        };

        try {
            await runNode({
                service: 'packfully',
                packfully: [{
                    id: 'live-auth',
                    src: spriteSrc,
                    output,
                    options: {prefix: 'authpack', maxWidth: 512, maxHeight: 512}
                }]
            });
        } finally {
            protocol.request = original;
        }

        assert.ok(seen.length > 0);
        assert.ok(seen.some((headers) => headers.Authorization === `Bearer ${env.accessToken}`));
    });

    it('runs browser packfully, sharp, and say against the same server', async () => {
        const
            fsPort = createMemoryFs(),
            client = createDutifully({
                fs: fsPort,
                server: env.server,
                accessToken: env.accessToken,
                auth: env.auth,
                elevenlabs: JSON.parse(await fs.readFile(path.join(root, 'cheerfully.json'), 'utf8')).elevenlabs
            });

        await seedMemoryFsFromDir(fsPort, spriteSrc, 'sprites');

        const
            packed = await client.cheer({
                service: 'packfully',
                packfully: [{
                    id: 'browser-pack',
                    src: 'sprites',
                    output: 'atlases/',
                    options: {prefix: 'packed', maxWidth: 512, maxHeight: 512}
                }]
            });

        assert.equal(packed[0].skipped, false);
        assert.ok(packed[0].choreId);

        const
            packedAgain = await client.cheer({
                service: 'packfully',
                packfully: [{
                    id: 'browser-pack',
                    src: 'sprites',
                    output: 'atlases/',
                    options: {prefix: 'packed', maxWidth: 512, maxHeight: 512}
                }]
            });

        assert.equal(packedAgain[0].skipped, true);

        const
            sharpened = await client.cheer({
                service: 'sharp',
                sharp: [{
                    id: 'browser-sharp',
                    src: 'sprites',
                    output: 'sharp/',
                    options: {format: 'png'}
                }]
            });

        assert.equal(sharpened[0].skipped, false);

        globalThis.AudioContext = class {
            async decodeAudioData () {
                return {};
            }
            createBufferSource () {
                return {
                    connect () {},
                    start () {
                        queueMicrotask(() => this.onended && this.onended());
                    }
                };
            }
            async close () {}
        };

        const
            spoken = await client.say('Dutifully live check');

        assert.equal(spoken.cached, false);
        const
            cached = await client.say('Dutifully live check');

        assert.equal(cached.cached, true);
    });

    it('runs browser elevenlabs, transcription, lipsync, translate, and classfully', async () => {
        const
            fsPort = createMemoryFs({
                'script.json': await fs.readFile(scriptPath, 'utf8')
            }),
            client = createDutifully({
                fs: fsPort,
                server: env.server,
                accessToken: env.accessToken,
                auth: env.auth
            });

        await seedMemoryFsFromDir(fsPort, classSrc, 'classfully');

        const
            vo = await client.cheer({
                service: 'elevenlabs',
                elevenlabs: [{
                    id: 'browser-vo',
                    script: 'script.json',
                    output: 'vo/',
                    voice
                }]
            });

        assert.equal(vo[0].skipped, false);

        const
            voSkip = await client.cheer({
                service: 'elevenlabs',
                elevenlabs: [{
                    id: 'browser-vo',
                    script: 'script.json',
                    output: 'vo/',
                    voice
                }]
            });

        assert.equal(voSkip[0].skipped, true);

        const
            captions = await client.cheer({
                service: 'transcription',
                transcription: [{
                    id: 'browser-cap',
                    script: 'script.json',
                    src: 'vo',
                    output: 'captions/',
                    format: 'json',
                    voice
                }]
            });

        assert.equal(captions[0].skipped, false);

        const
            lips = await client.cheer({
                service: 'rhubarb',
                rhubarb: [{
                    id: 'browser-lip',
                    script: 'script.json',
                    src: 'vo',
                    output: 'lipsync/',
                    exports: ['json']
                }]
            });

        assert.equal(lips[0].skipped, false);

        const
            translateJob = {
                id: 'browser-tr',
                script: 'script.json',
                language: 'en-US',
                languages: ['es-ES'],
                output: 'scripts/',
                provider: 'amazon'
            },
            translated = await client.cheer({
                service: 'translate',
                translate: [translateJob]
            });

        assert.equal(translated[0].skipped, false);

        const
            translatedAgain = await client.cheer({
                service: 'translate',
                translate: [translateJob]
            });

        assert.equal(translatedAgain[0].skipped, true);

        const
            classJob = {
                id: 'browser-class',
                src: 'classfully',
                output: 'class-out/'
            },
            classified = await client.cheer({
                service: 'classfully',
                classfully: [classJob]
            });

        assert.equal(classified[0].skipped, false);

        const
            classifiedAgain = await client.cheer({
                service: 'classfully',
                classfully: [classJob]
            });

        assert.equal(classifiedAgain[0].skipped, true);

        const
            voNamesForFfmpeg = await fsPort.list('vo');

        for (const name of voNamesForFfmpeg) {
            if (name.endsWith('.mp3') && name !== 'multi.mp3') {
                await fsPort.writeBytes(`ffmpeg-src/${name}`, await fsPort.readBytes(`vo/${name}`));
            }
        }

        const
            ffmpegJob = {
                id: 'browser-ffmpeg',
                src: 'ffmpeg-src',
                output: 'ffmpeg/',
                options: {ac: 1}
            },
            ff = await client.cheer({
                service: 'ffmpeg',
                ffmpeg: [ffmpegJob]
            });

        assert.equal(ff[0].skipped, false);

        const
            ffAgain = await client.cheer({
                service: 'ffmpeg',
                ffmpeg: [ffmpegJob]
            });

        assert.equal(ffAgain[0].skipped, true);

        await fsPort.writeText('lottie/dot.json', JSON.stringify(MIN_LOTTIE));

        const
            rasterJob = {
                id: 'browser-raster',
                src: 'lottie',
                output: 'raster/',
                options: {exportFormat: 'gif', width: 32, height: 32}
            },
            raster = await client.cheer({
                service: 'rasterize',
                rasterize: [rasterJob]
            });

        assert.equal(raster[0].skipped, false);

        const
            rasterAgain = await client.cheer({
                service: 'rasterize',
                rasterize: [rasterJob]
            });

        assert.equal(rasterAgain[0].skipped, true);

        const
            metaFiles = {},
            voNames = await fsPort.list('vo');

        for (const name of voNames) {
            if (name.endsWith('.mp3')) {
                metaFiles[name] = {title: name};
            }
        }

        const
            metaJob = {
                id: 'browser-meta',
                src: 'vo',
                output: 'vo/',
                files: metaFiles
            },
            tagged = await client.cheer({
                service: 'metadata',
                metadata: [metaJob]
            });

        assert.equal(tagged[0].skipped, false);

        const
            taggedAgain = await client.cheer({
                service: 'metadata',
                metadata: [metaJob]
            });

        assert.equal(taggedAgain[0].skipped, true);
    });
});
