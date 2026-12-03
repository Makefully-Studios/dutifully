/**
 * Path helpers for browser VFS + Cheerfully zip entry names.
 */

const
    normalizeZipPath = (name) => String(name || '')
        .replace(/\\/g, '/')
        .split('/')
        .filter((part) => part && part !== '.')
        .join('/'),
    pathJoin = (dir, name) => {
        if (!dir) {
            return normalizeZipPath(name);
        }

        const
            base = String(dir).replace(/\\/g, '/').replace(/\/+$/, ''),
            leaf = normalizeZipPath(name);

        return leaf ? `${base}/${leaf}` : base;
    },
    leafName = (name) => {
        const
            n = normalizeZipPath(name);

        return n.includes('/') ? n.slice(n.lastIndexOf('/') + 1) : n;
    };

module.exports = {
    normalizeZipPath,
    pathJoin,
    leafName
};
