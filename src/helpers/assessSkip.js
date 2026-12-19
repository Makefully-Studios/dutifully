/**
 * Browser-safe manifest skip assessment.
 * Callers supply exists() and precomputed identity hashes.
 */

import {entryMatches} from './manifest.js';

const
    SKIP_HASH_KEYS = {
        translate: 'CheerfullyTranslateHash',
        classfully: 'CheerfullyClassfullyHash',
        rasterize: 'CheerfullyRasterizeHash',
        ffmpeg: 'CheerfullyFfmpegHash',
        metadata: 'CheerfullyMetadataHash'
    },
    /**
     * @param {object} opts
     * @param {string[]} opts.expectedOutputs
     * @param {string} opts.identityHash
     * @param {object|null} opts.manifest
     * @param {(name: string) => Promise<boolean>} opts.exists
     * @returns {Promise<{current: boolean, missing: string[], present: string[]}>}
     */
    assessSkipUnit = async ({
        expectedOutputs = [],
        identityHash,
        manifest = null,
        exists
    }) => {
        const
            missing = [],
            present = [];

        if (!expectedOutputs.length || !identityHash || typeof exists !== 'function') {
            return {current: false, missing: [...expectedOutputs], present};
        }

        for (const name of expectedOutputs) {
            if (!(await exists(name))) {
                missing.push(name);
                continue;
            }

            if (entryMatches(manifest, name, identityHash)) {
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
     * @param {object} opts
     * @param {{id: string, expectedOutputs: string[], identityHash: string}[]} opts.units
     * @param {object|null} opts.manifest
     * @param {(name: string) => Promise<boolean>} opts.exists
     * @returns {Promise<{current: boolean, stale: string[], present: string[], units: object[]}>}
     */
    assessSkipUnits = async ({
        units = [],
        manifest = null,
        exists
    }) => {
        const
            stale = [],
            present = [],
            assessed = [];

        for (const unit of units) {
            const
                result = await assessSkipUnit({
                    expectedOutputs: unit.expectedOutputs,
                    identityHash: unit.identityHash,
                    manifest,
                    exists
                });

            assessed.push({
                ...unit,
                ...result
            });

            if (result.current) {
                present.push(unit.id);
            } else {
                stale.push(unit.id);
            }
        }

        return {
            current: units.length > 0 && stale.length === 0,
            stale,
            present,
            units: assessed
        };
    },
    /**
     * @param {string[]} files
     * @param {string} identityHash
     * @param {string} hashKey
     */
    manifestUpdatesFor = (files, identityHash, hashKey) => {
        const
            updates = {};

        for (const name of files) {
            if (identityHash) {
                updates[name] = {hash: identityHash, key: hashKey};
            }
        }

        return updates;
    },
    collectManifestUpdates = (units = [], hashKey) => {
        const
            updates = {};

        for (const unit of units) {
            if (!unit?.identityHash || !unit.expectedOutputs?.length) {
                continue;
            }
            Object.assign(updates, manifestUpdatesFor(unit.expectedOutputs, unit.identityHash, hashKey));
        }

        return updates;
    };

export {
    SKIP_HASH_KEYS,
    assessSkipUnit,
    assessSkipUnits,
    manifestUpdatesFor,
    collectManifestUpdates
};
