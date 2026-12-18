import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import File from './File.js';
import getJSON from '../helpers/getJSON.js';
import {ensureParentDir} from '../helpers/dirs.js';

const
    sortKeys = (obj) => Object.keys(obj).sort().reduce((s, key) => {
        s[key] = obj[key];
        return s;
    }, {});

export default class JSONFile extends File {
    async load (path) {
        await super.load(path);
        this.data = await getJSON(path) ?? {};
        return this.data;
    }

    getHash () {
        return this.data ? crypto.createHash('sha256').update(JSON.stringify(this.data)).digest('hex') : null;
    }

    toString () {
        return Object.keys(this.data).map((key) => this.data[key].map(({content}) => content).join(' ')).join('\n');
    }

    removeKey (key) {
        delete this.data[key];
    }

    mergeData (data) {
        this.data = sortKeys({
            ...this.data,
            ...data
        });
    }

    async save () { // return a promise
        await ensureParentDir(this.path);
        return fs.writeFile(`${this.path}`, JSON.stringify(this.data, null, 4));
    }
}
