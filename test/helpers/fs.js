const
    fs = require('fs').promises,
    os = require('os'),
    path = require('path'),
    id3 = require('node-id3'),
    mkTemp = async (prefix = 'dutifully-') => fs.mkdtemp(path.join(os.tmpdir(), prefix)),
    writeMp3 = async (filePath, tags = {}) => {
        await fs.mkdir(path.dirname(filePath), {recursive: true});
        await fs.writeFile(filePath, Buffer.alloc(0));
        id3.write(tags, filePath);
        return filePath;
    },
    slashDir = (dir) => {
        const
            normalized = String(dir).replace(/\\/g, '/');

        return normalized.endsWith('/') ? normalized : `${normalized}/`;
    };

module.exports = {
    mkTemp,
    writeMp3,
    slashDir
};
