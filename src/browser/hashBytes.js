/**
 * Content hashes for VFS bytes (browser-safe).
 */

const
    {sha256HexSync} = require('../helpers/sha256'),
    /**
     * @param {Uint8Array|ArrayBuffer|string} bytes
     * @returns {string} hex sha256
     */
    hashBytesHex = (bytes) => {
        if (typeof bytes === 'string') {
            return sha256HexSync(bytes);
        }

        try {
            const
                nodeCrypto = require('crypto'),
                buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);

            return nodeCrypto.createHash('sha256').update(buf).digest('hex');
        } catch (e) {
            // Fallback: hash latin1 string of bytes (stable for sync browser tests)
            const
                buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);

            let
                s = '';

            for (let i = 0; i < buf.length; i++) {
                s += String.fromCharCode(buf[i]);
            }

            return sha256HexSync(s);
        }
    },
    hashFile = async (fsPort, filePath) => hashBytesHex(await fsPort.readBytes(filePath));

module.exports = {
    hashBytesHex,
    hashFile
};
