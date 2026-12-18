import fs from 'node:fs/promises';
import File from './File.js';

const
    removeComments = (html) => html.replace(/<!--[\s\S]*?-->/g, ''),
    cleanHTML = (html) => html
        .replace(/<[^>]+>/g, '')   // remove HTML tags
        .replace(/&nbsp;/gi, ' ')  // decode common HTML entities
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .trim();

export default class SAMI extends File {
    async load (path) {
        await super.load(path);
        this.data = await fs.readFile(path, 'utf8');
        return this.data;
    }

    addHash (hash) {
        this.data = this.data.replace(/<META[\s]+Hash="[a-f0-9]+"[\s]*\/>\n?/i, '');

        const
            insertAfter = this.data.match(/<META[\s]+Generator="[^"]*"[\s]*\/>/i);

        if (insertAfter) {
            this.data = this.data.replace(insertAfter[0], `${insertAfter[0]}\n    <META Hash="${hash}"/>`);
        } else {
            this.data = this.data.replace(/<HEAD>/i, `<HEAD>\n    <META Hash="${hash}"/>`);
        }
    }
    
    getHash () {
        const
            match = this.data.match(/<META[\s]+Hash="([a-f0-9]+)"/i);

        return match ? match[1] : null;
    }

    toString () {
        const
            sami = removeComments(this.data),
            regex = /<P[^>]*>([\s\S]*?)<\/P>/gi,
            matches = [];
        let match;

        while ((match = regex.exec(sami)) !== null) {
            const
                innerText = cleanHTML(match[1]);
                
            if (innerText) {
                matches.push(innerText);
            }
        }
                
        return matches.join(' ');
    }
}
