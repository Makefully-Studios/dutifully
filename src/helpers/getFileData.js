import JSONFile from '../formats/JSONFile.js';
import LRC from '../formats/LRC.js';
import WebM from '../formats/WebM.js';
import SAMI from '../formats/SAMI.js';
import SRT from '../formats/SRT.js';
import VTT from '../formats/VTT.js';

const
    formats = {
        json: JSONFile,
        lrc: LRC,
        webm: WebM,
        weba: WebM,
        sami: SAMI,
        smi: SAMI,
        srt: SRT,
        vtt: VTT
    };

export default async (path, fileType) => {
    const
        lcFormat = fileType.toLowerCase(),
        File = formats[lcFormat] ?? formats.JSONFile;

    // Find file type and throw if that doesn't work.
    if (File) {
        const
            file = new File({fileType: lcFormat});

        await file.load(path);
        return file;
    } else {
        throw `"${fileType}" not supported.`;
    }
};
