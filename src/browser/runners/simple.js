import {applyServiceAuth} from '../../helpers/applyServiceAuth.js';
import {runYap} from '../../yap/fetchYap.js';
import {packDirectory} from '../packVfs.js';
import {leafName} from '../paths.js';
import {writeResults} from '../writeResults.js';

/**
 * Easy browser runners: translate, metadata, classfully, rasterize, ffmpeg.
 * Zip + Yap; no client-side dirty checks (match Node stub behavior).
 */

const
    
    
    
    
    
    MATRIX_EXTS = new Set(['csv', 'tsv']),
    runDirectoryJob = async ({
        cheerfullyService,
        jobConfig,
        contents,
        fsPort,
        zip,
        fetchImpl,
        onStatus
    }) => {
        const
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            output = config.output || './output/',
            src = config.src,
            extraFiles = src ? await packDirectory(fsPort, src) : {};

        const
            yapResult = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                submitHeaders: contents.submitHeaders,
                service: cheerfullyService,
                config,
                extraFiles,
                zip,
                fetchImpl,
                onStatus
            });

        await writeResults(fsPort, output, yapResult.files);
        console.log(`Cheerfully completed "${contents.id}-${cheerfullyService}"`);
        return {skipped: false, choreId: yapResult.choreId, logs: yapResult.logs};
    },
    runTranslateJob = async ({
        cheerfullyService,
        jobConfig,
        contents,
        fsPort,
        zip,
        fetchImpl,
        onStatus
    }) => {
        const
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            output = config.output || './output/',
            scriptPath = config.script,
            extraFiles = {};

        if (scriptPath) {
            const
                base = leafName(scriptPath),
                ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1).toLowerCase() : '',
                stem = base.replace(/\.[^.]+$/, '');

            config.basename = config.basename ?? stem;

            if (!config.format && !config.exports) {
                config.format = MATRIX_EXTS.has(ext) ? ext : 'json';
            }

            if (MATRIX_EXTS.has(ext)) {
                config.matrixFile = base;
                delete config.script;
                extraFiles[base] = await fsPort.readBytes(scriptPath);
            } else {
                const
                    text = await fsPort.readText(scriptPath);

                config.files = {
                    ...(config.files || {}),
                    ...JSON.parse(text)
                };
                delete config.script;
            }
        }

        const
            yapResult = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                submitHeaders: contents.submitHeaders,
                service: cheerfullyService,
                config,
                extraFiles,
                zip,
                fetchImpl,
                onStatus
            });

        await writeResults(fsPort, output, yapResult.files);
        console.log(`Cheerfully completed "${contents.id}-${cheerfullyService}"`);
        return {skipped: false, choreId: yapResult.choreId, logs: yapResult.logs};
    },
    runMetadataJob = async ({
        cheerfullyService,
        jobConfig,
        contents,
        fsPort,
        zip,
        fetchImpl,
        onStatus,
        mediaFiles = []
    }) => {
        const
            config = applyServiceAuth({...jobConfig}, contents, cheerfullyService),
            output = config.output || './output/',
            src = config.src;
        let
            extraFiles = {};

        if (mediaFiles.length) {
            for (const {path: filePath, name} of mediaFiles) {
                extraFiles[name || leafName(filePath)] = await fsPort.readBytes(filePath);
            }
        } else if (src) {
            extraFiles = await packDirectory(fsPort, src);
        }

        const
            yapResult = await runYap({
                server: contents.server,
                accessToken: contents.accessToken,
                submitHeaders: contents.submitHeaders,
                service: 'metadata',
                config,
                extraFiles,
                zip,
                fetchImpl,
                onStatus
            });

        await writeResults(fsPort, output, yapResult.files);
        console.log(`Cheerfully completed "${contents.id}-metadata"`);
        return {skipped: false, choreId: yapResult.choreId, logs: yapResult.logs};
    };

export {
    runDirectoryJob,
    runTranslateJob,
    runMetadataJob
};
