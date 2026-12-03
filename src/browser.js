/**
 * Browser entry for @makefully/dutifully/browser
 *
 * createDutifully({ fs }).cheer() / .say() — Node-parallel API with injected VFS.
 * Never imports sharp, node-id3, archiver, or Node fs.
 */

const
    {send} = require('./browser/send'),
    {runSay} = require('./browser/runners/say'),
    {createMemoryFs} = require('./ports/memoryFs'),
    {createFflateZip} = require('./ports/fflateZip'),
    {MANIFEST_FILENAME, DEFAULT_MANIFEST_DIR, resolveManifestPath} = require('./helpers/manifest'),
    /**
     * @param {object} options
     * @param {object} options.fs injected VFS
     * @param {typeof fetch} [options.fetch]
     * @param {(msg: string) => void} [options.onStatus]
     * @param {string} [options.server]
     * @param {string} [options.accessToken]
     * @param {object} [options.auth]
     * @param {Record<string, string>} [options.submitHeaders] extra Yap POST headers
     * @param {object|object[]} [options.elevenlabs] default voice job for say()
     * @param {string} [options.id]
     */
    createDutifully = (options = {}) => {
        if (!options.fs) {
            throw new Error('createDutifully({ fs }) requires an fs port (e.g. createMemoryFs()).');
        }

        const
            ports = {
                fs: options.fs,
                fetch: options.fetch,
                onStatus: options.onStatus,
                zip: options.zip ?? createFflateZip()
            },
            defaults = {
                server: options.server,
                accessToken: options.accessToken,
                auth: options.auth,
                submitHeaders: options.submitHeaders,
                elevenlabs: options.elevenlabs,
                id: options.id ?? 'browser'
            },
            mergeContents = (contents = {}) => ({
                ...defaults,
                ...contents,
                auth: contents.auth ?? defaults.auth,
                server: contents.server ?? defaults.server,
                accessToken: contents.accessToken ?? defaults.accessToken,
                submitHeaders: contents.submitHeaders ?? defaults.submitHeaders
            });

        return {
            /**
             * Run a Cheerfully service job set (same spirit as Node cheer()).
             * Each job result includes choreId / logs when a Yap chore ran.
             * @param {object} contents
             */
            cheer (contents) {
                return send(mergeContents(contents), ports);
            },
            /**
             * Speak a short phrase (same spirit as Node cheer.say()).
             * @param {string|object} textOrArgs
             */
            say (textOrArgs) {
                return runSay(textOrArgs, ports, defaults);
            }
        };
    };

module.exports = {
    createDutifully,
    createMemoryFs,
    createFflateZip,
    MANIFEST_FILENAME,
    DEFAULT_MANIFEST_DIR,
    resolveManifestPath
};
