import Cheer from './Cheer.js';
import {createNodeFs} from '../ports/nodeFs.js';
import {applyNodeSkip, archiveListedFiles, persistNodeSkipManifest} from '../helpers/applyNodeSkip.js';
import {buildRasterizeSkip} from '../helpers/serviceSkip.js';

const
    Rasterize = class Rasterize extends Cheer {
        constructor (data) {
            super(data);
            this.fsPort = data.fsPort ?? createNodeFs();
        }

        async checkDifference () {
            await applyNodeSkip(this, {
                kind: 'rasterize',
                output: this.config.output,
                skipMessage: 'All rasterize outputs already up to date.',
                build: (io) => buildRasterizeSkip({config: this.config, io})
            });
        }

        beforeSend (archive) {
            const
                {src} = this.config;

            if (src) {
                if (this.differenceOnly && this.updateList?.length) {
                    archiveListedFiles(archive, src, this.updateList);
                } else {
                    archive.directory(src, false);
                }
            }
            super.beforeSend(archive);
        }

        async afterExport (...args) {
            await persistNodeSkipManifest(this, {kind: 'rasterize'});
            super.afterExport(...args);
        }
    };

export default Rasterize;
