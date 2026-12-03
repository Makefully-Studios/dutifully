/**
 * JSON content-hash manifests for local dirty checks (cheerfully-manifest.json).
 */

const
    MANIFEST_FILENAME = 'cheerfully-manifest.json',
    MANIFEST_VERSION = 1,
    pathJoin = (dir, name) => {
        if (!dir) {
            return name;
        }

        const
            base = String(dir).replace(/\\/g, '/');

        return base.endsWith('/') ? `${base}${name}` : `${base}/${name}`;
    },
    createManifest = (service = '') => ({
        version: MANIFEST_VERSION,
        service: service || '',
        entries: {}
    }),
    parseManifest = (text) => {
        if (text == null || text === '') {
            return null;
        }

        const
            data = typeof text === 'string' ? JSON.parse(text) : text;

        if (!data || typeof data !== 'object') {
            return null;
        }

        return {
            version: data.version ?? MANIFEST_VERSION,
            service: data.service ?? '',
            entries: data.entries && typeof data.entries === 'object' ? {...data.entries} : {}
        };
    },
    serializeManifest = (manifest) => JSON.stringify(manifest, null, 2),
    getEntry = (manifest, relativePath) => {
        if (!manifest?.entries) {
            return null;
        }

        return manifest.entries[relativePath] ?? null;
    },
    entryMatches = (manifest, relativePath, expectedHash) => {
        const
            entry = getEntry(manifest, relativePath);

        return Boolean(entry && expectedHash && entry.hash === expectedHash);
    },
    /**
     * Prefer manifest; optional embed fallback for Node dual mode.
     * @param {'dual'|'manifest'} mode
     * @param {string|null|undefined} expectedHash
     * @param {{hash?: string}|null|undefined} manifestEntry
     * @param {string|null|undefined} embedHash
     * @returns {boolean} true if unit should be regenerated
     */
    isUnitDirty = (mode, expectedHash, manifestEntry, embedHash) => {
        if (!expectedHash) {
            return true;
        }

        if (manifestEntry && manifestEntry.hash === expectedHash) {
            return false;
        }

        if (manifestEntry && manifestEntry.hash !== expectedHash) {
            return true;
        }

        // No matching manifest entry
        if (mode === 'manifest') {
            return true;
        }

        // dual: legacy embed — missing embed means keep (not dirty)
        if (embedHash && embedHash !== expectedHash) {
            return true;
        }

        return false;
    },
    /**
     * @param {object} manifest
     * @param {Record<string, {hash: string, key?: string}>} updates path → entry
     * @param {string[]} [remove] paths to delete
     * @param {string} [service]
     */
    mergeManifest = (manifest, updates = {}, remove = [], service) => {
        const
            next = {
                version: MANIFEST_VERSION,
                service: service ?? manifest?.service ?? '',
                entries: {...(manifest?.entries ?? {})}
            };

        for (const path of remove) {
            delete next.entries[path];
        }

        for (const [path, entry] of Object.entries(updates)) {
            if (entry && entry.hash) {
                next.entries[path] = {
                    hash: entry.hash,
                    key: entry.key ?? 'GenerationHash'
                };
            }
        }

        return next;
    },
    /**
     * @param {{readText: (path: string) => Promise<string>}} fsPort
     * @param {string} outputDir
     */
    loadManifest = async (fsPort, outputDir) => {
        try {
            const
                text = await fsPort.readText(pathJoin(outputDir, MANIFEST_FILENAME));

            return parseManifest(text);
        } catch (e) {
            return null;
        }
    },
    /**
     * @param {{writeText: (path: string, text: string) => Promise<void>, mkdir?: (path: string) => Promise<void>}} fsPort
     * @param {string} outputDir
     * @param {object} manifest
     */
    saveManifest = async (fsPort, outputDir, manifest) => {
        if (fsPort.mkdir) {
            await fsPort.mkdir(outputDir);
        }

        await fsPort.writeText(
            pathJoin(outputDir, MANIFEST_FILENAME),
            serializeManifest(manifest)
        );
    };

module.exports = {
    MANIFEST_FILENAME,
    MANIFEST_VERSION,
    createManifest,
    parseManifest,
    serializeManifest,
    getEntry,
    entryMatches,
    isUnitDirty,
    mergeManifest,
    loadManifest,
    saveManifest
};
