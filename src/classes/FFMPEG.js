import Cheer from './Cheer.js';

const
    FFMPEG = class FFMPEG extends Cheer {
        beforeSend (archive) {
            const
                {src} = this.config;

            archive.directory(src, false);
            super.beforeSend(archive);
        }
    };

export default FFMPEG;
