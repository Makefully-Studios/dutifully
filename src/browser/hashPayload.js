/**
 * Browser-safe canonical JSON payload hashing (mirrors helpers/imageHash.hashPayload).
 */

const
    {sha256HexSync} = require('../helpers/sha256'),
    canonical = (value) => {
        if (value == null || typeof value !== 'object') {
            return value;
        }

        if (Array.isArray(value)) {
            return value.map(canonical);
        }

        const
            out = {};

        Object.keys(value).sort().forEach((key) => {
            out[key] = canonical(value[key]);
        });
        return out;
    },
    hashPayload = (parts) => sha256HexSync(JSON.stringify(canonical(parts)));

module.exports = {
    canonical,
    hashPayload
};
