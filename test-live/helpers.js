import fs from 'node:fs/promises';
import path from 'node:path';
import Cheer from '../src/classes/Cheer.js';

const
    root = path.join(import.meta.dirname, '..'),
    loadEnv = async () => {
        const
            envPath = path.join(root, 'env-cheerfully.json');

        try {
            return JSON.parse(await fs.readFile(envPath, 'utf8'));
        } catch (e) {
            const
                err = new Error(
                    'Live sign-off requires env-cheerfully.json with server and accessToken. ' +
                    'A missing server is not a pass.'
                );

            err.code = 'LIVE_CONFIG_MISSING';
            throw err;
        }
    },
    normalizeLiveEnv = (env = {}) => {
        const
            auth = env.auth && typeof env.auth === 'object' ? {...env.auth} : {};

        if (env.elevenLabsApiKey) {
            auth.elevenlabs = {
                ...(auth.elevenlabs && typeof auth.elevenlabs === 'object' ? auth.elevenlabs : {}),
                apiKey: env.elevenLabsApiKey
            };
        }

        return {
            ...env,
            auth
        };
    },
    assertLiveEnv = (env) => {
        if (!env?.server || !env?.accessToken) {
            throw new Error(
                'Live sign-off requires env-cheerfully.json server and accessToken. ' +
                'A missing server is not a pass.'
            );
        }
    },
    JOB_ERROR_RE = /Error running|Invalid user|Cannot connect|Yap submit failed/i,
    captureWarns = async (fn) => {
        const
            warns = [],
            original = console.warn;

        console.warn = (...args) => {
            warns.push(args.map((arg) => (arg && arg.message) || String(arg)).join(' '));
            return original.apply(console, args);
        };

        try {
            const
                result = await fn();

            return {result, warns};
        } finally {
            console.warn = original;
        }
    },
    assertNoJobErrors = (warns) => {
        const
            fatal = (warns || []).filter((line) => JOB_ERROR_RE.test(line));

        if (fatal.length) {
            throw new Error(fatal.join('\n'));
        }
    },
    pingServer = async (env) => {
        const
            url = String(env.server).replace(/\/$/, '');

        try {
            await fetch(url, {method: 'GET'});
        } catch (e) {
            throw new Error(`Cheerfully server "${url}" is not reachable: ${e.message}`);
        }
    },
    withSendSpy = async (fn) => {
        const
            calls = [],
            original = Cheer.prototype.send;

        Cheer.prototype.send = function (...args) {
            calls.push({
                service: this.service,
                instanceId: args[0]?.instanceId
            });
            return original.apply(this, args);
        };

        try {
            const
                result = await fn(calls);

            return {result, calls};
        } finally {
            Cheer.prototype.send = original;
        }
    },
    copyDirFiles = async (from, to) => {
        await fs.mkdir(to, {recursive: true});
        for (const name of await fs.readdir(from)) {
            const
                src = path.join(from, name),
                stat = await fs.stat(src);

            if (stat.isFile()) {
                await fs.copyFile(src, path.join(to, name));
            }
        }
    },
    seedMemoryFsFromDir = async (fsPort, dir, prefix) => {
        for (const name of await fs.readdir(dir)) {
            const
                full = path.join(dir, name),
                stat = await fs.stat(full);

            if (stat.isFile()) {
                await fsPort.writeBytes(`${prefix}/${name}`, await fs.readFile(full));
            }
        }
    };

export {
    root,
    loadEnv,
    normalizeLiveEnv,
    assertLiveEnv,
    pingServer,
    withSendSpy,
    captureWarns,
    assertNoJobErrors,
    copyDirFiles,
    seedMemoryFsFromDir
};
