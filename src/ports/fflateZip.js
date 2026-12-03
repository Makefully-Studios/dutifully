/**
 * Zip pack/unpack via fflate (browser-safe, no Node streams).
 */

const
    {zipSync, unzipSync, strToU8, strFromU8} = require('fflate'),
    createFflateZip = () => ({
        async pack (files = {}) {
            const
                input = {};

            for (const [name, value] of Object.entries(files)) {
                if (typeof value === 'string') {
                    input[name] = strToU8(value);
                } else if (value instanceof Uint8Array) {
                    input[name] = value;
                } else {
                    input[name] = new Uint8Array(value);
                }
            }

            const
                compressed = zipSync(input, {level: 0});

            return new Blob([compressed], {type: 'application/zip'});
        },
        async unpack (bytes) {
            const
                raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes),
                entries = unzipSync(raw),
                out = {};

            for (const [name, data] of Object.entries(entries)) {
                out[name] = data;
            }

            return out;
        },
        strFromU8
    });

module.exports = {
    createFflateZip
};
