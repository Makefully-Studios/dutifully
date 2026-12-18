/**
 * SHA-256 hex digest — browser-safe pure JS implementation.
 * Digests match Node crypto for the same UTF-8 text or raw bytes.
 */

/* eslint-disable no-bitwise, no-plusplus */

const asBytes = (input) => {
    if (typeof input === 'string') {
        return new TextEncoder().encode(input);
    }
    if (input instanceof Uint8Array) {
        return input;
    }
    if (input instanceof ArrayBuffer) {
        return new Uint8Array(input);
    }
    if (ArrayBuffer.isView(input)) {
        return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new TextEncoder().encode(String(input));
};

const pureSha256Bytes = (input) => {
    const
        K = new Uint32Array([
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
            0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
            0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
            0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
            0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
            0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
            0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
        ]),
        rotr = (n, x) => (x >>> n) | (x << (32 - n)),
        bytes = asBytes(input),
        bitLen = bytes.length * 8,
        withPad = new Uint8Array(((bytes.length + 9 + 63) & ~63)),
        view = new DataView(withPad.buffer);

    withPad.set(bytes);
    withPad[bytes.length] = 0x80;
    view.setUint32(withPad.length - 4, bitLen, false);

    let
        h0 = 0x6a09e667,
        h1 = 0xbb67ae85,
        h2 = 0x3c6ef372,
        h3 = 0xa54ff53a,
        h4 = 0x510e527f,
        h5 = 0x9b05688c,
        h6 = 0x1f83d9ab,
        h7 = 0x5be0cd19;

    const
        w = new Uint32Array(64);

    for (let i = 0; i < withPad.length; i += 64) {
        for (let j = 0; j < 16; j++) {
            w[j] = view.getUint32(i + j * 4, false);
        }

        for (let j = 16; j < 64; j++) {
            const
                s0 = rotr(7, w[j - 15]) ^ rotr(18, w[j - 15]) ^ (w[j - 15] >>> 3),
                s1 = rotr(17, w[j - 2]) ^ rotr(19, w[j - 2]) ^ (w[j - 2] >>> 10);

            w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
        }

        let
            a = h0,
            b = h1,
            c = h2,
            d = h3,
            e = h4,
            f = h5,
            g = h6,
            h = h7;

        for (let j = 0; j < 64; j++) {
            const
                S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e),
                ch = (e & f) ^ (~e & g),
                temp1 = (h + S1 + ch + K[j] + w[j]) >>> 0,
                S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a),
                maj = (a & b) ^ (a & c) ^ (b & c),
                temp2 = (S0 + maj) >>> 0;

            h = g;
            g = f;
            f = e;
            e = (d + temp1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) >>> 0;
        }

        h0 = (h0 + a) >>> 0;
        h1 = (h1 + b) >>> 0;
        h2 = (h2 + c) >>> 0;
        h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0;
        h5 = (h5 + f) >>> 0;
        h6 = (h6 + g) >>> 0;
        h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
        .map((n) => n.toString(16).padStart(8, '0'))
        .join('');
};

const pureSha256 = (message) => pureSha256Bytes(String(message));

const sha256HexSync = (text) => pureSha256(text);

/**
 * @param {string} text
 * @returns {Promise<string>}
 */
const sha256Hex = async (text) => {
    if (typeof globalThis.crypto?.subtle?.digest === 'function') {
        try {
            if (typeof process !== 'undefined' && process.versions?.node) {
                return sha256HexSync(text);
            }

            const
                data = new TextEncoder().encode(String(text)),
                buf = await globalThis.crypto.subtle.digest('SHA-256', data);

            return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
        } catch (e) {
            return sha256HexSync(text);
        }
    }

    return sha256HexSync(text);
};

export {
    sha256HexSync,
    sha256Hex,
    pureSha256,
    pureSha256Bytes
};
