import Cheer from './Cheer.js';

const
    Classfully = class Classfully extends Cheer {
        beforeSend (archive) {
            const
                {src} = this.config;

            if (src) {
                archive.directory(src, false);
            }
            super.beforeSend(archive);
        }
    };

export default Classfully;
