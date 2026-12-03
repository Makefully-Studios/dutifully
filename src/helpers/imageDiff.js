/**
 * Image-service dirty checks: manifest-first, optional embed fallback (Node dual).
 *
 * Note: unlike VO (missing embed ⇒ keep), image embeds treat missing hash as dirty
 * — matching historical checkImageOutputs behavior.
 */

const
    path = require('path'),
    fs = require('fs').promises,
    getImageFile = require('./getImageFile'),
    {supportsHashExt} = getImageFile,
    {entryMatches, getEntry} = require('./manifest'),
    {noteUnsupported} = require('./imageHash'),
    exists = async (filePath) => {
        try {
            await fs.access(filePath);
            return true;
        } catch (e) {
            return false;
        }
    },
    extOf = (filePath) => path.extname(filePath).replace(/^\./, '').toLowerCase(),
    /**
     * @param {object} opts
     * @param {'dual'|'manifest'} opts.mode
     * @param {string} opts.outputDir
     * @param {string[]} opts.expectedOutputs
     * @param {string} opts.inputHash
     * @param {string} opts.hashKey
     * @param {object|null} opts.manifest
     * @returns {Promise<{current: boolean, missing: string[], present: string[]}>}
     */
    assessImageOutputs = async ({
        mode = 'dual',
        outputDir,
        expectedOutputs = [],
        inputHash,
        hashKey,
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
                fullPath = path.join(outputDir, name),
                ext = extOf(name);

            if (!supportsHashExt(ext)) {
                noteUnsupported(name);
                missing.push(name);
                continue;
            }

            if (!(await exists(fullPath))) {
                missing.push(name);
                continue;
            }

            if (entryMatches(manifest, name, inputHash)) {
                present.push(name);
                continue;
            }

            const
                manifestEntry = getEntry(manifest, name);

            if (manifestEntry) {
                missing.push(name);
                continue;
            }

            if (mode === 'manifest') {
                missing.push(name);
                continue;
            }

            // dual: embed fallback (missing embed ⇒ dirty)
            try {
                const
                    file = await getImageFile(fullPath),
                    stored = file.getHash({hashKey});

                if (stored && stored === inputHash) {
                    present.push(name);
                } else {
                    missing.push(name);
                }
            } catch (e) {
                missing.push(name);
            }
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

module.exports = {
    assessImageOutputs,
    manifestUpdatesFor
};
