/**
 * JSON content-hash manifests for local dirty checks.
 * Default location: `.cheerfully/manifests/<service>-<jobId|output-slug>.json`
 */

const
    DEFAULT_MANIFEST_DIR = '.cheerfully/manifests',
    MANIFEST_FILENAME = 'cheerfully-manifest.json', // legacy name; kept for docs/compat references
    MANIFEST_VERSION = 1,
    pathJoin = (dir, name) => {
        if (!dir) {
            return name;
        }

        const
            base = String(dir).replace(/\\/g, '/');

        return base.endsWith('/') ? `${base}${name}` : `${base}/${name}`;
    },
    parentDir = (filePath) => {
        const
            normalized = String(filePath || '').replace(/\\/g, '/'),
            idx = normalized.lastIndexOf('/');

        return idx <= 0 ? '' : normalized.slice(0, idx);
    },
    slugify = (value) => String(value || '')
        .replace(/\\/g, '/')
        .replace(/^\.\//, '')
        .replace(/\/+$/, '')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase() || 'default',
    /**
     * Resolve the manifest file path for a job.
     *
     * Precedence:
     * 1. job `manifest` or `manifestPath` (explicit file path)
     * 2. job `manifestDir` or contents `manifestDir` + auto filename
     * 3. default `.cheerfully/manifests/<service>-<id|output-slug>.json`
     *
     * @param {object} opts
     * @param {string} opts.service
     * @param {object} [opts.config] job listing
     * @param {object} [opts.contents] merged cheer/env/CLI
     */
    resolveManifestPath = ({service, config = {}, contents = {}} = {}) => {
        const
            explicit = config.manifestPath ?? config.manifest;

        if (typeof explicit === 'string' && explicit.trim()) {
            return explicit.trim().replace(/\\/g, '/');
        }

        const
            dir = (typeof config.manifestDir === 'string' && config.manifestDir.trim())
                ? config.manifestDir.trim()
                : (typeof contents.manifestDir === 'string' && contents.manifestDir.trim())
                    ? contents.manifestDir.trim()
                    : DEFAULT_MANIFEST_DIR,
            stem = config.id != null && String(config.id).trim()
                ? String(config.id).trim()
                : (config.output || 'output'),
            file = `${slugify(service)}-${slugify(stem)}.json`;

        return pathJoin(dir.replace(/\\/g, '/'), file);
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

        for (const entryPath of remove) {
            delete next.entries[entryPath];
        }

        for (const [entryPath, entry] of Object.entries(updates)) {
            if (entry && entry.hash) {
                next.entries[entryPath] = {
                    hash: entry.hash,
                    key: entry.key ?? 'GenerationHash'
                };
            }
        }

        return next;
    },
    /**
     * @param {{readText: (path: string) => Promise<string>}} fsPort
     * @param {string} filePath absolute or relative manifest file path
     */
    loadManifest = async (fsPort, filePath) => {
        try {
            const
                text = await fsPort.readText(filePath);

            return parseManifest(text);
        } catch (e) {
            return null;
        }
    },
    /**
     * @param {{writeText: (path: string, text: string) => Promise<void>, mkdir?: (path: string) => Promise<void>}} fsPort
     * @param {string} filePath
     * @param {object} manifest
     */
    saveManifest = async (fsPort, filePath, manifest) => {
        const
            dir = parentDir(filePath);

        if (dir && fsPort.mkdir) {
            await fsPort.mkdir(dir);
        }

        await fsPort.writeText(filePath, serializeManifest(manifest));
    };

module.exports = {
    DEFAULT_MANIFEST_DIR,
    MANIFEST_FILENAME,
    MANIFEST_VERSION,
    slugify,
    resolveManifestPath,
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
