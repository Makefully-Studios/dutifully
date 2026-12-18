import {normalizeZipPath, pathJoin, leafName} from './paths.js';
import {MANIFEST_FILENAME} from '../helpers/manifest.js';

/**
 * Unpack Yap zip entries into VFS output; parse log.json errors.
 */

const
    
    
    writeResults = async (fsPort, output, resultFiles = {}) => {
        const
            written = new Set(),
            logErrors = [],
            decodeText = (bytes) => (typeof bytes === 'string'
                ? bytes
                : new TextDecoder().decode(bytes));

        if (output && fsPort.mkdir) {
            await fsPort.mkdir(output);
        }

        for (const [rawName, bytes] of Object.entries(resultFiles)) {
            const
                name = normalizeZipPath(rawName),
                base = leafName(name);

            if (!name) {
                continue;
            }

            if (base === 'log.json') {
                try {
                    const
                        log = JSON.parse(decodeText(bytes));

                    if (log?.errors?.length) {
                        logErrors.push(...(Array.isArray(log.errors) ? log.errors : [log.errors]));
                    }
                } catch (e) { /* ignore */ }
                continue;
            }

            if (base === MANIFEST_FILENAME) {
                continue;
            }

            await fsPort.writeBytes(pathJoin(output, name), bytes);
            written.add(name);
        }

        return {written, logErrors};
    },
    assertFilesExist = async (fsPort, output, expected = [], {written, logErrors} = {}) => {
        const
            stillMissing = [];

        for (const filename of expected) {
            const
                candidates = [pathJoin(output, filename), pathJoin(output, leafName(filename))];
            let
                found = false;

            for (const candidate of candidates) {
                try {
                    const
                        bytes = await fsPort.readBytes(candidate);

                    if (bytes?.byteLength > 0 || bytes?.length > 0) {
                        found = true;
                        break;
                    }
                } catch (e) { /* try next candidate */ }
            }

            if (!found) {
                stillMissing.push(filename);
            }
        }

        if (stillMissing.length) {
            const
                detail = logErrors?.length ? ` Server errors: ${logErrors.join('; ')}` : '',
                list = stillMissing.length === 1
                    ? `"${stillMissing[0]}"`
                    : `${stillMissing.length} files (${stillMissing.join(', ')})`,
                got = written?.size ? ` Got: ${[...written].join(', ')}.` : '';

            throw new Error(`Export missing ${list}.${got}${detail}`);
        }
    };

export {
    writeResults,
    assertFilesExist
};
