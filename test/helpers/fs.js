import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const
    mkTemp = async (prefix = 'dutifully-') => fs.mkdtemp(path.join(os.tmpdir(), prefix)),
    writeMp3 = async (filePath) => {
        await fs.mkdir(path.dirname(filePath), {recursive: true});
        await fs.writeFile(filePath, Buffer.from('ID3dutifully-fixture'));
        return filePath;
    },
    slashDir = (dir) => {
        const
            normalized = String(dir).replace(/\\/g, '/');

        return normalized.endsWith('/') ? normalized : `${normalized}/`;
    };

export {
    mkTemp,
    writeMp3,
    slashDir
};
