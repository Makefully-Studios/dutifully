/**
 * Browser entry for @makefully/dutifully/browser
 *
 * Manifest-only VO diffs + Yap via fetch/fflate. Never imports sharp, node-id3, archiver, or Node fs.
 */

const
    {runVoiceover} = require('./browser/runVoiceover'),
    {createMemoryFs} = require('./ports/memoryFs'),
    {createFflateZip} = require('./ports/fflateZip'),
    {MANIFEST_FILENAME} = require('./helpers/manifest'),
    /**
     * @param {object} options
     * @param {object} options.fs injected VFS ({readText, writeText, readBytes, writeBytes, list, remove, mkdir, access})
     * @param {typeof fetch} [options.fetch]
     * @param {(msg: string) => void} [options.onStatus]
     */
    createDutifully = (options = {}) => {
        if (!options.fs) {
            throw new Error('createDutifully({ fs }) requires an fs port (e.g. createMemoryFs()).');
        }

        return {
            /**
             * Run voiceover / elevenlabs / polly jobs from a cheerfully-like contents object.
             * @param {object} contents
             */
            run (contents) {
                return runVoiceover(contents, {
                    fs: options.fs,
                    fetch: options.fetch,
                    onStatus: options.onStatus
                });
            }
        };
    };

module.exports = {
    createDutifully,
    createMemoryFs,
    createFflateZip,
    MANIFEST_FILENAME,
    runVoiceover
};
