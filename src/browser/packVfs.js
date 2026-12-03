/**
 * Build Yap extraFiles maps from an injected VFS.
 */

const
    {normalizeZipPath, pathJoin, leafName} = require('./paths'),
    /**
     * @param {object} fsPort
     * @param {string[]} paths relative paths under root (or absolute VFS paths if root empty)
     * @param {{root?: string, basenameEntries?: boolean}} [opts]
     */
    packFiles = async (fsPort, paths = [], {root = '', basenameEntries = true} = {}) => {
        const
            extra = {};

        for (const rel of paths) {
            const
                readPath = root ? pathJoin(root, rel) : normalizeZipPath(rel),
                entry = basenameEntries ? leafName(rel) : normalizeZipPath(rel);

            extra[entry] = await fsPort.readBytes(readPath);
        }

        return extra;
    },
    /**
     * List file paths relative to dir. Relies on readBytes succeeding for files.
     */
    listAllFiles = async (fsPort, dir, prefix = '') => {
        const
            names = await fsPort.list(dir),
            out = [];

        for (const name of names) {
            const
                rel = prefix ? `${prefix}/${name}` : name,
                full = pathJoin(dir, name);

            try {
                await fsPort.readBytes(full);
                out.push(rel);
                continue;
            } catch (e) { /* directory or missing */ }

            try {
                const
                    kids = await fsPort.list(full);

                if (kids.length) {
                    out.push(...await listAllFiles(fsPort, full, rel));
                }
            } catch (e2) { /* ignore */ }
        }

        return out;
    },
    packDirectory = async (fsPort, dir) => {
        const
            rels = await listAllFiles(fsPort, dir),
            extra = {};

        for (const rel of rels) {
            extra[normalizeZipPath(rel)] = await fsPort.readBytes(pathJoin(dir, rel));
        }

        return extra;
    };

module.exports = {
    packFiles,
    packDirectory,
    listAllFiles
};
