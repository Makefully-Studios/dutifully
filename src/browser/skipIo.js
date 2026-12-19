import {pathJoin} from './paths.js';
import {listAllFiles} from './packVfs.js';
import {hashFile} from './hashBytes.js';
import {hashPayload} from './hashPayload.js';

const
    createBrowserSkipIo = (fsPort, output) => ({
        hashFile: (filePath) => hashFile(fsPort, filePath),
        hashPayload,
        listFiles: (dir) => listAllFiles(fsPort, dir),
        join: pathJoin,
        readText: (filePath) => fsPort.readText(filePath),
        readOutput: (name) => fsPort.readText(pathJoin(output, name)),
        existsOutput: async (name) => {
            try {
                await fsPort.access(pathJoin(output, name));
                return true;
            } catch (e) {
                return false;
            }
        }
    });

export {
    createBrowserSkipIo
};
