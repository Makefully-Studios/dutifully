/**
 * Predict sharp output filenames (mirrors helpers/imageHash.predictSharpOutputs).
 */

const
    leaf = (name) => {
        const
            n = String(name || '').replace(/\\/g, '/');

        return n.includes('/') ? n.slice(n.lastIndexOf('/') + 1) : n;
    },
    extOf = (filePath) => {
        const
            base = leaf(filePath),
            i = base.lastIndexOf('.');

        return i >= 0 ? base.slice(i + 1).toLowerCase() : '';
    },
    formatExt = (f, inputExt = 'png') => {
        if (f == null || f === '') {
            return inputExt === 'jpeg' ? 'jpg' : inputExt;
        }

        const
            id = String(f).toLowerCase().replace(/^\./, '');

        if (id === 'jpeg') {
            return 'jpg';
        }

        return id;
    },
    predictSharpOutputs = (inputName, opts = {}) => {
        const
            stem = leaf(inputName).replace(/\.[^.]+$/, ''),
            inputExt = extOf(inputName) || 'png',
            base = opts.prefix || stem,
            rawFormat = opts.format,
            formats = rawFormat == null || rawFormat === ''
                ? [formatExt(inputExt)]
                : (Array.isArray(rawFormat) ? rawFormat : [rawFormat]).map((f) => formatExt(f, inputExt)),
            sizes = opts.sizes,
            names = [],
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

module.exports = {
    predictSharpOutputs,
    extOf
};
