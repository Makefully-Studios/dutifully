/**
 * Browser-safe output-name predictors for skip checks.
 * Mirrors Cheerfully server naming for translate, classfully, rasterize, and ffmpeg.
 */

import {resolveJobExports} from './jobExports.js';

const
    MATRIX_EXTS = new Set(['csv', 'tsv']),
    CLASSFULLY_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'tiff', 'gif']),
    RASTERIZE_SOURCE_EXTS = new Set(['lottie', 'json']),
    FFMPEG_SOURCE_EXTS = new Set(['wav', 'ogg', 'mp3']),
    posix = (value) => String(value || '').replace(/\\/g, '/'),
    leafName = (name) => {
        const
            n = posix(name);

        return n.includes('/') ? n.slice(n.lastIndexOf('/') + 1) : n;
    },
    extOf = (filePath) => {
        const
            base = leafName(filePath),
            i = base.lastIndexOf('.');

        return i >= 0 ? base.slice(i + 1).toLowerCase() : '';
    },
    stemOf = (filePath) => leafName(filePath).replace(/\.[^.]+$/, ''),
    sameDir = (a, b) => {
        const
            norm = (value) => posix(value).replace(/\/+$/, '').toLowerCase();

        return Boolean(a) && Boolean(b) && norm(a) === norm(b);
    },
    translateExtension = (format) => {
        if (format === 'yaml') {
            return 'yml';
        }
        if (format === 'i18n' || format === 'catalog') {
            return 'json';
        }

        return format;
    },
    localeOutputPath = (format, {prefix = '', targetLanguage, basename = 'script'} = {}) => {
        if (format === 'catalog') {
            return `${prefix}${targetLanguage}.json`;
        }

        if (format === 'i18n') {
            return `${prefix}${targetLanguage}/${basename}.i18n.json`;
        }

        return `${prefix}${targetLanguage}/${basename}.${translateExtension(format)}`;
    },
    translateFormats = (job = {}, defaultFormat = 'json') => resolveJobExports(job, 'translate', {
        defaultFormats: [defaultFormat]
    }),
    translateLanguages = (job = {}) => {
        const
            raw = job.languages ?? job.targetLanguages ?? [];

        return (Array.isArray(raw) ? raw : [raw]).map((lang) => String(lang || '').trim()).filter(Boolean);
    },
    isMatrixTranslateJob = (job = {}) => {
        if (job.matrixFile || job.matrix) {
            return true;
        }

        const
            script = job.script || '';

        return MATRIX_EXTS.has(extOf(script));
    },
    predictTranslateOutputs = (job = {}, {language, matrix = false} = {}) => {
        const
            basename = job.basename || (matrix ? 'strings' : 'script'),
            prefix = job.path ? (String(job.path).endsWith('/') ? job.path : `${job.path}/`) : '',
            defaultFormat = matrix ? (extOf(job.matrixFile || job.script) || 'csv') : 'json',
            formats = translateFormats(job, defaultFormat);

        if (matrix) {
            const
                matrixFormats = [...new Set([
                    defaultFormat === 'tsv' ? 'tsv' : 'csv',
                    ...formats.filter((format) => format === 'csv' || format === 'tsv')
                ])],
                locFormats = formats.filter((format) => format !== 'csv' && format !== 'tsv'),
                names = matrixFormats.map((format) => `${prefix}${basename}.${format}`);

            for (const lang of translateLanguages(job)) {
                for (const format of locFormats) {
                    names.push(localeOutputPath(format, {prefix, targetLanguage: lang, basename}));
                }
            }

            return [...new Set(names)];
        }

        const
            lang = language,
            names = [];

        if (!lang || lang === 'auto') {
            return names;
        }

        for (const format of formats) {
            if (format === 'csv' || format === 'tsv') {
                names.push(`${prefix}${lang}/${basename}.${format}`);
            } else {
                names.push(localeOutputPath(format, {prefix, targetLanguage: lang, basename}));
            }
        }

        return [...new Set(names)];
    },
    fileOptionsFor = (fileOptions, name) => {
        const
            base = leafName(name),
            id = stemOf(name),
            raw = fileOptions?.[name] ?? fileOptions?.[base] ?? fileOptions?.[id];

        if (raw == null) {
            return {};
        }
        if (typeof raw === 'string') {
            return {};
        }

        return raw.options ? {...raw, ...raw.options} : raw;
    },
    predictClassfullyOutputs = (inputName, jobOptions = {}, fileOptions = {}) => {
        const
            fileOpts = fileOptionsFor(fileOptions, inputName),
            outName = fileOpts.css || fileOpts.output || `${stemOf(inputName)}.css`;

        return [leafName(outName) === outName ? outName : posix(outName)];
    },
    predictRasterizeOutputs = (inputName, job = {}, frameCount = 0) => {
        const
            fileOpts = fileOptionsFor(job.files, inputName),
            options = {...(job.options || {}), ...(fileOpts.options || {}), ...fileOpts},
            id = stemOf(inputName),
            expFormat = options.exportFormat ?? job.exportFormat ?? 'gif',
            outputId = `${fileOpts.output ?? fileOpts.o ?? id}.${expFormat}`,
            stem = String(outputId).split('.')[0];

        if (expFormat === 'easeljs') {
            const
                names = [`${stem}.json`];

            for (let i = 0; i < frameCount; i++) {
                names.push(`${stem}-${i}.png`);
            }

            return names;
        }

        return [`${stem}.${expFormat === 'gif' ? 'gif' : expFormat}`];
    },
    predictFfmpegOutputs = (inputName, job = {}) => {
        const
            fileOpts = fileOptionsFor(job.files, inputName),
            ext = extOf(inputName) || 'mp3',
            output = fileOpts.output || `${stemOf(inputName)}.${ext}`;

        return [posix(output)];
    },
    isClassfullyImage = (name) => CLASSFULLY_IMAGE_EXTS.has(extOf(name)),
    isRasterizeSource = (name) => {
        const
            base = leafName(name).toLowerCase();

        if (base === 'rasterize.json' || base.startsWith('cheerful-config')) {
            return false;
        }

        return RASTERIZE_SOURCE_EXTS.has(extOf(name));
    },
    isFfmpegSource = (name) => FFMPEG_SOURCE_EXTS.has(extOf(name));

export {
    MATRIX_EXTS,
    CLASSFULLY_IMAGE_EXTS,
    leafName,
    extOf,
    stemOf,
    sameDir,
    localeOutputPath,
    translateFormats,
    translateLanguages,
    isMatrixTranslateJob,
    predictTranslateOutputs,
    fileOptionsFor,
    predictClassfullyOutputs,
    predictRasterizeOutputs,
    predictFfmpegOutputs,
    isClassfullyImage,
    isRasterizeSource,
    isFfmpegSource
};
