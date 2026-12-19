import fs from 'node:fs/promises';
import path from 'node:path';
import {fileContentHash, hashPayload} from './imageHash.js';

const
    listFiles = async (dir, prefix = '') => {
        let
            names = [];

        try {
            names = await fs.readdir(dir);
        } catch (e) {
            if (e?.code === 'ENOENT') {
                return [];
            }
            throw e;
        }

        const
            out = [];

        for (const name of names) {
            const
                full = path.join(dir, name),
                rel = prefix ? `${prefix}/${name}` : name;
            let
                stat;

            try {
                stat = await fs.stat(full);
            } catch (e) {
                continue;
            }

            if (stat.isDirectory()) {
                out.push(...await listFiles(full, rel));
            } else if (stat.isFile()) {
                out.push(rel.replace(/\\/g, '/'));
            }
        }

        return out;
    },
    createNodeSkipIo = (output) => ({
        hashFile: fileContentHash,
        hashPayload,
        listFiles,
        join: (dir, name) => path.join(dir || '', name),
        readText: (filePath) => fs.readFile(filePath, 'utf8'),
        readOutput: (name) => fs.readFile(path.join(output || '', name), 'utf8'),
        existsOutput: async (name) => {
            try {
                await fs.access(path.join(output || '', name));
                return true;
            } catch (e) {
                return false;
            }
        }
    });

export {
    listFiles,
    createNodeSkipIo
};
