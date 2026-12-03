/**
 * @deprecated Use createDutifully({ fs }).cheer({ service: 'voiceover', … })
 * Kept as a thin wrapper for older call sites.
 */

const
    {send} = require('./send'),
    runVoiceover = (contents, ports = {}) => send(contents, ports);

module.exports = {
    runVoiceover,
    BROWSER_SERVICES: new Set([
        'voiceover', 'elevenlabs', 'polly',
        'translate', 'amazontranslate', 'deepl', 'googletranslate', 'microsofttranslate',
        'metadata', 'classfully', 'rasterize', 'ffmpeg',
        'sharp', 'packfully', 'stackfully',
        'transcription', 'rhubarb', 'allosaurus', 'lipsync'
    ])
};
