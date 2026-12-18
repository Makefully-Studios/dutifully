import {send} from './send.js';

/**
 * @deprecated Use createDutifully({ fs }).cheer({ service: 'voiceover', … })
 * Kept as a thin wrapper for older call sites.
 */

const
    
    runVoiceover = (contents, ports = {}) => send(contents, ports);

const exported = {
    runVoiceover,
    BROWSER_SERVICES: new Set([
        'voiceover', 'elevenlabs', 'polly',
        'translate', 'amazontranslate', 'deepl', 'googletranslate', 'microsofttranslate',
        'metadata', 'classfully', 'rasterize', 'ffmpeg',
        'sharp', 'packfully', 'stackfully',
        'transcription', 'rhubarb', 'allosaurus', 'lipsync'
    ])
};

export default exported;
export {
    runVoiceover
};
