import path from 'node:path';
import Cheer from './Cheer.js';
import {createNodeFs} from '../ports/nodeFs.js';
import {applyNodeSkip, persistNodeSkipManifest} from '../helpers/applyNodeSkip.js';
import {buildMetadataSkip} from '../helpers/serviceSkip.js';

const
    Metadata = class Metadata extends Cheer {
        constructor (data) {
            const
                {mediaFiles = [], ...rest} = data;

            super({
                ...rest,
                contents: {
                    ...rest.contents,
                    service: 'metadata'
                }
            });
            this.mediaFiles = mediaFiles;
            this.fsPort = rest.fsPort ?? createNodeFs();
        }

        async checkDifference () {
            await applyNodeSkip(this, {
                kind: 'metadata',
                output: this.config.output || this.config.src,
                skipMessage: 'All metadata outputs already up to date.',
                needsSrcOutput: false,
                build: (io) => buildMetadataSkip({
                    config: this.config,
                    io,
                    mediaFiles: this.mediaFiles
                })
            });

            if (this.differenceOnly && this.updateList?.length && this.config.files) {
                const
                    next = {};

                for (const name of this.updateList) {
                    if (this.config.files[name]) {
                        next[name] = this.config.files[name];
                    }
                }
                this.config.files = next;
            }
        }

        beforeSend (archive) {
            const
                {src} = this.config;

            if (this.mediaFiles.length) {
                const
                    wanted = this.differenceOnly && this.updateList?.length
                        ? new Set(this.updateList)
                        : null;

                this.mediaFiles.forEach(({path: filePath, name}) => {
                    if (!wanted || wanted.has(name)) {
                        archive.file(filePath, {name});
                    }
                });
            } else if (src) {
                if (this.differenceOnly && this.updateList?.length) {
                    this.updateList.forEach((name) => {
                        archive.file(path.join(src, name), {name});
                    });
                } else {
                    archive.directory(src, false);
                }
            }

            super.beforeSend(archive);
        }

        async afterExport (...args) {
            await persistNodeSkipManifest(this, {kind: 'metadata', mediaFiles: this.mediaFiles});
            super.afterExport(...args);
        }
    };

export default Metadata;
