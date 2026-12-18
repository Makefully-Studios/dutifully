import fs from 'node:fs/promises';
import os from 'node:os';
import File from './File.js';

const
    getSeparater = (str) => str.indexOf(os.EOL) >= 0 ? os.EOL : '\n';

export default class VTT extends File {
    async load (path) {
        await super.load(path);
        this.data = await fs.readFile(path, 'utf8');
        return this.data;
    }

    addHash (hash) {
        this.data = this.data.replace(/^NOTE[\s]+Hash:[\s]+[a-f0-9]+\n?/im, '');

        const
            sep = getSeparater(this.data),
            insertAfter = this.data.match(/^NOTE[\s]+Generator:[^\n]*/im);

        if (insertAfter) {
            this.data = this.data.replace(insertAfter[0], `${insertAfter[0]}${sep}NOTE Hash: ${hash}`);
        } else {
            this.data = this.data.replace('WEBVTT', `WEBVTT${sep}${sep}NOTE Hash: ${hash}`);
        }
    }
    
    getHash () {
        const
            match = this.data.match(/^NOTE[\s]+Hash:[\s]+([a-f0-9]+)/im);

        return match ? match[1] : null;
    }

    toString () {
        return this.data.split(getSeparater(this.data)).filter((line) => line.length > 0 && line.indexOf(' --> ') === -1 && parseInt(line) != line).join(' ');
    }
}
