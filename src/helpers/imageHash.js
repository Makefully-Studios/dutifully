/**
 * Shared image content hashing + output prediction for Sharp / Packfully / Stackfully.
 */
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import {readdirOrEmpty} from './dirs.js';

const
    HASH_KEYS = {
        sharp: 'CheerfullySharpHash',
        packfully: 'CheerfullyPackfullyHash',
        stackfully: 'CheerfullyStackfullyHash'
    },
    extOf = (filePath) => path.extname(filePath).replace(/^\./, '').toLowerCase(),
    canonical = (value) => {
        if (value == null || typeof value !== 'object') {
            return value;
        }
        if (Array.isArray(value)) {
            return value.map(canonical);
        }
        const
            out = {};

        Object.keys(value).sort().forEach((key) => {
            out[key] = canonical(value[key]);
        });
        return out;
    },
    hashPayload = (parts) => crypto
        .createHash('sha256')
        .update(JSON.stringify(canonical(parts)))
        .digest('hex'),
    fileContentHash = async (absPath) => {
        const
            buf = await fs.readFile(absPath);

        return crypto.createHash('sha256').update(buf).digest('hex');
    },
    listImageFiles = async (dir, types = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'tiff', 'tif', 'gif']) => {
        const
            entries = await readdirOrEmpty(dir),
            set = new Set(types.map((t) => t.toLowerCase()));

        return entries.filter((name) => {
            if (name.startsWith('.')) {
                return false;
            }
            return set.has(extOf(name));
        });
    },
    formatExt = (format, fallback = 'png') => {
        if (format == null || format === '') {
            return fallback;
        }
        const
            f = String(format).toLowerCase().replace(/^\./, '');

        if (f === 'jpeg') {
            return 'jpg';
        }
        return f;
    },
    /**
     * Predict sharp output filenames for one source (mirrors server helpers/sharp.js naming).
     */
    predictSharpOutputs = (inputName, opts = {}) => {
        const
            stem = path.basename(inputName).replace(/\.[^.]+$/, ''),
            inputExt = extOf(inputName) || 'png',
            base = opts.prefix || stem,
            rawFormat = opts.format,
            formats = rawFormat == null || rawFormat === ''
                ? [formatExt(inputExt)]
                : (Array.isArray(rawFormat) ? rawFormat : [rawFormat]).map((f) => formatExt(f, inputExt)),
            sizes = opts.sizes,
            names = [];

        const
            raster = formats.filter((f) => f !== 'ico'),
            hasIco = formats.includes('ico');

        if (sizes == null || (Array.isArray(sizes) && !sizes.length)) {
            for (const format of raster) {
                if (opts.output && raster.length === 1 && !hasIco) {
                    names.push(opts.output);
                } else {
                    names.push(`${base}.${format}`);
                }
            }
        } else if (typeof sizes[0] === 'number') {
            for (const format of raster) {
                for (const size of sizes) {
                    names.push(`${base}-${size}.${format}`);
                }
            }
        } else {
            for (const format of raster) {
                for (const entry of sizes) {
                    names.push(`${base}${entry.suffix || ''}.${format}`);
                }
            }
        }

        if (hasIco) {
            names.push(`${base}.ico`);
        }
        return [...new Set(names)];
    };

export {
    HASH_KEYS,
    hashPayload,
    fileContentHash,
    listImageFiles,
    predictSharpOutputs,
    canonical,
    extOf
};
