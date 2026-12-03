/**
 * Voice-over dirty assessment using manifest-first policy.
 */

const
    {entryMatches, getEntry} = require('./manifest'),
    matches = (file, types) => types.reduce(
        (prev, current) => prev || (file.slice(-(current.length + 1)) === `.${current}`),
        false
    ),
    /**
     * @param {object} opts
     * @param {'dual'|'manifest'} opts.mode
     * @param {string[]} opts.outputFiles filenames in output dir
     * @param {Record<string, string>} opts.expectedHashes id → hash
     * @param {object|null} opts.manifest
     * @param {(filename: string) => Promise<string|null>} [opts.readEmbedHash]
     * @param {string[]} [opts.fileTypes]
     */
    assessVoDiff = async ({
        mode = 'dual',
        outputFiles = [],
        expectedHashes = {},
        manifest = null,
        readEmbedHash,
        fileTypes = ['mp3']
    }) => {
        const
            all = outputFiles.filter(
                (file) => (file.indexOf('.') !== 0) && (fileTypes.length === 0 || matches(file, fileTypes))
            ),
            keys = Object.keys(expectedHashes),
            list = keys.map((id) => `${id}.mp3`),
            missing = [],
            present = [];

        for (let i = 0; i < list.length; i++) {
            const
                file = list[i],
                id = keys[i],
                expected = expectedHashes[id];

            if (all.indexOf(file) === -1) {
                missing.push(file);
                continue;
            }

            if (entryMatches(manifest, file, expected)) {
                present.push(file);
                continue;
            }

            const
                manifestEntry = getEntry(manifest, file);

            if (manifestEntry) {
                // Manifest present but hash mismatch → dirty (manifest wins over embed)
                missing.push(file);
                continue;
            }

            // No manifest entry for this file
            if (mode === 'manifest') {
                missing.push(file);
                continue;
            }

            // dual: legacy embed fallback (missing embed ⇒ keep / present)
            let
                embedHash = null;

            if (typeof readEmbedHash === 'function') {
                embedHash = await readEmbedHash(file);
            }

            if (embedHash && embedHash !== expected) {
                missing.push(file);
            } else {
                present.push(file);
            }
        }

        return {
            missing,
            present,
            unlisted: all.filter((name) => list.indexOf(name) === -1),
            all
        };
    };

module.exports = {
    assessVoDiff
};
