import Cheer from './Cheer.js';
import {createNodeFs} from '../ports/nodeFs.js';
import {applyNodeSkip, archiveListedFiles, persistNodeSkipManifest} from '../helpers/applyNodeSkip.js';
import {buildClassfullySkip} from '../helpers/serviceSkip.js';
import {fileOptionsFor} from '../helpers/predictOutputs.js';

const
    Classfully = class Classfully extends Cheer {
        constructor (data) {
            super(data);
            this.fsPort = data.fsPort ?? createNodeFs();
        }

        async checkDifference () {
            await applyNodeSkip(this, {
                kind: 'classfully',
                output: this.config.output,
                skipMessage: 'All classfully outputs already up to date.',
                build: (io) => buildClassfullySkip({config: this.config, io})
            });

            if (this.differenceOnly && this.config.files && this.updateList?.length) {
                const
                    next = {};

                for (const key of Object.keys(this.config.files)) {
                    const
                        match = this.updateList.find((name) => (
                            name === key
                            || name.endsWith(`/${key}`)
                            || name.replace(/\.[^.]+$/, '') === key
                        ));

                    if (match) {
                        next[key] = this.config.files[key];
                    }
                }
                this.config.files = next;
            }
        }

        beforeSend (archive) {
            const
                {src, files: fileOptions = {}, options = {}} = this.config;

            if (src) {
                if (this.differenceOnly && this.updateList?.length) {
                    archiveListedFiles(archive, src, this.updateList);

                    const
                        seeds = new Set();

                    for (const name of this.updateList) {
                        const
                            merged = {...options, ...fileOptionsFor(fileOptions, name)};

                        if (typeof merged.seed === 'string' && merged.seed.toLowerCase().endsWith('.css')) {
                            seeds.add(merged.seed);
                        }
                    }

                    archiveListedFiles(archive, src, [...seeds]);
                } else {
                    archive.directory(src, false);
                }
            }
            super.beforeSend(archive);
        }

        async afterExport (...args) {
            await persistNodeSkipManifest(this, {kind: 'classfully'});
            super.afterExport(...args);
        }
    };

export default Classfully;
