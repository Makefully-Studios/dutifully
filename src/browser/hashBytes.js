/**
 * Content hashes for VFS bytes (browser-safe).
 */

import {pureSha256Bytes, sha256HexSync} from '../helpers/sha256.js';

const
    /**
     * @param {Uint8Array|ArrayBuffer|string} bytes
     * @returns {string} hex sha256
     */
    hashBytesHex = (bytes) => {
        if (typeof bytes === 'string') {
            return sha256HexSync(bytes);
        }

        const
            buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);

        return pureSha256Bytes(buf);
    },
    hashFile = async (fsPort, filePath) => hashBytesHex(await fsPort.readBytes(filePath));

export {
    hashBytesHex,
    hashFile
};
