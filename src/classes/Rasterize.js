import Cheer from './Cheer.js';

const
    Rasterize = class Rasterize extends Cheer {
        beforeSend (archive) {
            const
                {src} = this.config;

            archive.directory(src, false);
            super.beforeSend(archive);
        }
    };

export default Rasterize;
