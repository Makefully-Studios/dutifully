/**
 * Node fs port used by manifest helpers (path-keyed text/bytes I/O).
 */

const
    fs = require('fs').promises,
    path = require('path'),
    createNodeFs = () => ({
        async readText (filePath) {
            return fs.readFile(filePath, 'utf8');
        },
        async writeText (filePath, text) {
            await fs.mkdir(path.dirname(filePath), {recursive: true});
            await fs.writeFile(filePath, text, 'utf8');
        },
        async readBytes (filePath) {
            return fs.readFile(filePath);
        },
        async writeBytes (filePath, bytes) {
            await fs.mkdir(path.dirname(filePath), {recursive: true});
            await fs.writeFile(filePath, bytes);
        },
        async list (dir) {
            try {
                return await fs.readdir(dir);
            } catch (e) {
                if (e?.code === 'ENOENT') {
                    return [];
                }

                throw e;
            }
        },
        async remove (filePath) {
            await fs.rm(filePath, {force: true});
        },
        async mkdir (dir) {
            if (dir) {
                await fs.mkdir(dir, {recursive: true});
            }
        },
        async access (filePath) {
            await fs.access(filePath);
        }
    });

module.exports = {
    createNodeFs
};
