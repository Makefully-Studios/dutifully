import {normalizeOnly, filterJobsById} from '../helpers/filterJobs.js';
import {isUmbrella, resolveProviderService} from '../helpers/resolveProviderService.js';
import {createFflateZip} from '../ports/fflateZip.js';
import {runVoiceoverJob} from './runners/voiceover.js';
import {runClassfullyJob, runRasterizeJob, runFfmpegJob, runTranslateJob, runMetadataJob} from './runners/simple.js';
import {runSharpJob, runPackfullyJob, runStackfullyJob} from './runners/images.js';
import {runTranscriptionJob, runLipSyncJob} from './runners/audio.js';

/**
 * Browser cheer dispatcher — mirrors Node index.js send() without Cheer/archiver.
 */

const
    
    
    
    
    
    
    
    RUNNERS = {
        elevenlabs: runVoiceoverJob,
        polly: runVoiceoverJob,
        amazontranslate: runTranslateJob,
        deepl: runTranslateJob,
        googletranslate: runTranslateJob,
        microsofttranslate: runTranslateJob,
        translate: runTranslateJob,
        metadata: runMetadataJob,
        classfully: runClassfullyJob,
        rasterize: runRasterizeJob,
        ffmpeg: runFfmpegJob,
        sharp: runSharpJob,
        packfully: runPackfullyJob,
        stackfully: runStackfullyJob,
        transcription: runTranscriptionJob,
        rhubarb: runLipSyncJob,
        allosaurus: runLipSyncJob
    },
    jobListFor = (contents, service) => {
        if (contents[service] != null) {
            return Array.isArray(contents[service]) ? contents[service] : [contents[service]];
        }

        // Umbrella may list under concrete keys when calling with service: voiceover
        // but jobs only under elevenlabs — handled by caller putting jobs on umbrella key.
        return [];
    },
    /**
     * @param {object} contents
     * @param {object} ports
     */
    send = async (contents, ports = {}) => {
        const
            {service} = contents;

        if (!service) {
            throw new Error('cheer() requires contents.service.');
        }

        const
            fsPort = ports.fs,
            zip = ports.zip ?? createFflateZip(),
            fetchImpl = ports.fetch ?? globalThis.fetch,
            onStatus = ports.onStatus,
            configs = jobListFor(contents, service),
            onlyIds = normalizeOnly(contents.only),
            {jobs, indices} = filterJobsById(configs, onlyIds),
            results = [];

        if (!fsPort) {
            throw new Error('createDutifully({ fs }) requires an fs port.');
        }

        if (!jobs.length) {
            throw new Error(`No job listings found for "${service}".`);
        }

        for (let i = 0; i < jobs.length; i++) {
            const
                job = jobs[i];
            let
                cheerfullyService = service,
                jobConfig = job;

            if (isUmbrella(service)) {
                const
                    resolved = resolveProviderService(service, job);

                cheerfullyService = resolved.cheerfullyService;
                jobConfig = resolved.job;
            }

            const
                runner = RUNNERS[cheerfullyService];

            if (!runner) {
                throw new Error(`No browser runner for Cheerfully service "${cheerfullyService}".`);
            }

            try {
                results.push(await runner({
                    cheerfullyService,
                    jobConfig,
                    contents: {...contents, service: cheerfullyService},
                    fsPort,
                    zip,
                    fetchImpl,
                    onStatus,
                    originalIndex: indices[i]
                }));
            } catch (e) {
                console.warn(`Error running "${cheerfullyService}" (${indices[i]}): ${e.message || e}`);
                results.push({skipped: false, error: e.message || String(e)});
            }
        }

        return results;
    };

export {
    send,
    RUNNERS
};
