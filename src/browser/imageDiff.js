import {assessSkipUnit} from '../helpers/assessSkip.js';

/**
 * Manifest-only image dirty checks (no Node fs / getImageFile).
 */

const
    /**
     * @param {object} opts
     * @param {string[]} opts.expectedOutputs
     * @param {string} opts.inputHash
     * @param {object|null} opts.manifest
     * @param {(name: string) => Promise<boolean>} opts.exists
     */
    assessImageOutputsManifest = async ({
        expectedOutputs = [],
        inputHash,
        manifest = null,
        exists
    }) => assessSkipUnit({
        expectedOutputs,
        identityHash: inputHash,
        manifest,
        exists
    });

export {
    assessImageOutputsManifest
};
