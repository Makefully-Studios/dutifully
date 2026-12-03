/**
 * Manifest-only image dirty checks (no Node fs / getImageFile).
 */

const
    {entryMatches} = require('../helpers/manifest'),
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
    }) => {
        const
            missing = [],
            present = [];

        if (!expectedOutputs.length || !inputHash) {
            return {current: false, missing: [...expectedOutputs], present};
        }

        for (const name of expectedOutputs) {
            if (!(await exists(name))) {
                missing.push(name);
                continue;
            }

            if (entryMatches(manifest, name, inputHash)) {
                present.push(name);
                continue;
            }

            // No matching manifest entry (or mismatch) ⇒ dirty in browser
            missing.push(name);
        }

        return {
            current: missing.length === 0 && present.length === expectedOutputs.length,
            missing,
            present
        };
    };

module.exports = {
    assessImageOutputsManifest
};
