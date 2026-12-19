/**
 * Image-service dirty checks: file existence plus manifest hash.
 * Unsupported embed extensions are no longer treated as always dirty.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import {assessSkipUnit, manifestUpdatesFor} from './assessSkip.js';

const
    exists = async (filePath) => {
        try {
            await fs.access(filePath);
            return true;
        } catch (e) {
            return false;
        }
    },
    /**
     * @param {object} opts
     * @param {string} opts.outputDir
     * @param {string[]} opts.expectedOutputs
     * @param {string} opts.inputHash
     * @param {object|null} opts.manifest
     * @returns {Promise<{current: boolean, missing: string[], present: string[]}>}
     */
    assessImageOutputs = async ({
        outputDir,
        expectedOutputs = [],
        inputHash,
        manifest = null
    }) => assessSkipUnit({
        expectedOutputs,
        identityHash: inputHash,
        manifest,
        exists: (name) => exists(path.join(outputDir, name))
    });

export {
    assessImageOutputs,
    manifestUpdatesFor
};
