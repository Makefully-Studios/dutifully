import LipSync from './classes/LipSync.js';
import Translate from './classes/Translate.js';
import getJSON from './helpers/getJSON.js';
import say from './say.js';
import Classfully from './classes/Classfully.js';
import ElevenLabs from './classes/ElevenLabs.js';
import FFMPEG from './classes/FFMPEG.js';
import Metadata from './classes/Metadata.js';
import Packfully from './classes/Packfully.js';
import Polly from './classes/Polly.js';
import Rasterize from './classes/Rasterize.js';
import Sharp from './classes/Sharp.js';
import Stackfully from './classes/Stackfully.js';
import Transcription from './classes/Transcription.js';
import {normalizeOnly, filterJobsById} from './helpers/filterJobs.js';
import {isUmbrella, resolveProviderService} from './helpers/resolveProviderService.js';

/* eslint-disable no-sync */
/* global console, process */
const
    parsers = {
        allosaurus: LipSync,
        amazontranslate: Translate,
        classfully: Classfully,
        deepl: Translate,
        elevenlabs: ElevenLabs,
        ffmpeg: FFMPEG,
        googletranslate: Translate,
        metadata: Metadata,
        microsofttranslate: Translate,
        packfully: Packfully,
        polly: Polly,
        rasterize: Rasterize,
        rhubarb: LipSync,
        sharp: Sharp,
        stackfully: Stackfully,
        transcription: Transcription,
        // Concrete only — umbrellas (translate / lipsync / voiceover) resolve first.
        translate: Translate
    },

    send = async function (contents) {
        const
            {id, service} = contents,
            configs = Array.isArray(contents[service]) ? contents[service] : [contents[service]],
            onlyIds = normalizeOnly(contents.only),
            {jobs, indices} = filterJobsById(configs, onlyIds),
            {length} = configs;

        for (let i = 0; i < jobs.length; i++) {
            const
                config = jobs[i],
                index = indices[i];

            if (!config) {
                console.warn(`Empty configuration for "${service}" service.`);
                continue;
            }

            let
                cheerfullyService = service,
                jobConfig = config;

            if (isUmbrella(service)) {
                try {
                    const
                        resolved = resolveProviderService(service, config);

                    cheerfullyService = resolved.cheerfullyService;
                    jobConfig = resolved.job;
                } catch (e) {
                    console.warn(e.message);
                    continue;
                }
            }

            const
                Parser = parsers[cheerfullyService];

            if (!Parser) {
                console.warn(`No Dutifully parser for Cheerfully service "${cheerfullyService}".`);
                continue;
            }

            const
                contentsForJob = {
                    ...contents,
                    service: cheerfullyService
                },
                serviceHandler = new Parser({config: jobConfig, contents: contentsForJob});

            try {
                await serviceHandler.prepare({...contentsForJob, ...jobConfig});
            } catch (e) {
                console.warn(e.message);
                continue;
            }

            try {
                await serviceHandler.send({
                    instanceId: `${id}-${cheerfullyService}${length > 1 ? `-${index}` : ''}`
                });
            } catch (e) {
                console.warn(`Error running "${cheerfullyService}" (${index}): ${e.message || e}`);
            }
        }
    };

const cheer = async (cmdArgs) => {
    const
        pkg = await getJSON('./package.json') ?? {},
        config = await getJSON('./cheerfully.json') ?? {},
        env = await getJSON('./env-cheerfully.json') ?? {};

    await send({
        id: `${pkg.name}-${pkg.version}`,
        package: pkg,
        ...config,
        ...env,
        ...cmdArgs
    });
};

cheer.say = say;

export default cheer;
