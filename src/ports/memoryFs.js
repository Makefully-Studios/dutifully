/**
 * In-memory VFS for browser apps and unit tests.
 * Paths are normalized to forward slashes without a leading slash.
 */

const
    normalize = (p) => String(p || '')
        .replace(/\\/g, '/')
        .replace(/^\.\//, '')
        .replace(/\/+/g, '/')
        .replace(/\/$/, '') || '',
    createMemoryFs = (seed = {}) => {
        const
            files = new Map();

        for (const [key, value] of Object.entries(seed)) {
            files.set(normalize(key), value);
        }

        return {
            _files: files,
            async readText (filePath) {
                const
                    key = normalize(filePath),
                    value = files.get(key);

                if (value == null) {
                    const
                        err = new Error(`ENOENT: ${key}`);

                    err.code = 'ENOENT';
                    throw err;
                }

                if (typeof value === 'string') {
                    return value;
                }

                return new TextDecoder().decode(value);
            },
            async writeText (filePath, text) {
                files.set(normalize(filePath), String(text));
            },
            async readBytes (filePath) {
                const
                    key = normalize(filePath),
                    value = files.get(key);

                if (value == null) {
                    const
                        err = new Error(`ENOENT: ${key}`);

                    err.code = 'ENOENT';
                    throw err;
                }

                if (typeof value === 'string') {
                    return new TextEncoder().encode(value);
                }

                return value instanceof Uint8Array ? value : new Uint8Array(value);
            },
            async writeBytes (filePath, bytes) {
                files.set(
                    normalize(filePath),
                    bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
                );
            },
            async list (dir) {
                const
                    prefix = normalize(dir),
                    names = new Set();

                for (const key of files.keys()) {
                    if (prefix && key !== prefix && !key.startsWith(`${prefix}/`)) {
                        continue;
                    }

                    const
                        rest = prefix ? key.slice(prefix.length + (key === prefix ? 0 : 1)) : key;

                    if (!rest || key === prefix) {
                        continue;
                    }

                    names.add(rest.split('/')[0]);
                }

                return [...names].sort();
            },
            async remove (filePath) {
                files.delete(normalize(filePath));
            },
            async mkdir () {
                // no-op for flat memory map
            },
            async access (filePath) {
                if (!files.has(normalize(filePath))) {
                    const
                        err = new Error(`ENOENT: ${filePath}`);

                    err.code = 'ENOENT';
                    throw err;
                }
            }
        };
    };

module.exports = {
    createMemoryFs
};
