/**
 * Image-service dirty checks: file existence plus manifest hash.
 * Unsupported embed extensions are no longer treated as always dirty.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import {entryMatches} from './manifest.js';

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
    }) => {
        const
            missing = [],
            present = [];

        if (!expectedOutputs.length || !inputHash) {
            return {current: false, missing: [...expectedOutputs], present};
        }

        for (const name of expectedOutputs) {
            const
                fullPath = path.join(outputDir, name);

            if (!(await exists(fullPath))) {
                missing.push(name);
                continue;
            }

            if (entryMatches(manifest, name, inputHash)) {
                present.push(name);
                continue;
            }

            missing.push(name);
        }

        return {
            current: missing.length === 0 && present.length === expectedOutputs.length,
            missing,
            present
        };
    },
    /**
     * Build manifest entry updates for output paths sharing one input hash.
     * @param {string[]} files
     * @param {string} inputHash
     * @param {string} hashKey
     */
    manifestUpdatesFor = (files, inputHash, hashKey) => {
        const
            updates = {};

        for (const name of files) {
            if (inputHash) {
                updates[name] = {hash: inputHash, key: hashKey};
            }
        }

        return updates;
    };

export {
    assessImageOutputs,
    manifestUpdatesFor
};
