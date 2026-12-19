import path from 'node:path';
import Cheer from './Cheer.js';
import {createNodeFs} from '../ports/nodeFs.js';
import {applyNodeSkip, persistNodeSkipManifest} from '../helpers/applyNodeSkip.js';
import {buildTranslateSkip} from '../helpers/serviceSkip.js';

const
    MATRIX_EXTS = new Set(['csv', 'tsv']),
    Translate = class Translate extends Cheer {
        constructor (data) {
            super(data);
            this.fsPort = data.fsPort ?? createNodeFs();
        }

        async prepare (data) {
            const
                {config} = this,
                scriptPath = config.script;

            this.matrixMode = false;
            this.scriptPath = null;

            if (scriptPath) {
                const
                    ext = path.extname(scriptPath).slice(1).toLowerCase(),
                    basename = path.basename(scriptPath, path.extname(scriptPath));

                this.scriptPath = scriptPath;
                config.basename = config.basename ?? basename;

                if (!config.format && !config.exports) {
                    config.format = MATRIX_EXTS.has(ext) ? ext : 'json';
                }

                if (MATRIX_EXTS.has(ext)) {
                    this.matrixMode = true;
                    config.matrixFile = path.basename(scriptPath);
                    delete config.script;
                } else {
                    await this.replaceConfigPathWithJSON('script', 'files');
                }
            } else if (config.matrixFile) {
                this.matrixMode = true;
            }

            return super.prepare(data);
        }

        async checkDifference () {
            const
                assessed = await applyNodeSkip(this, {
                    kind: 'translate',
                    output: this.config.output,
                    skipMessage: 'All translate outputs already up to date.',
                    needsSrcOutput: false,
                    build: (io) => buildTranslateSkip({
                        config: this.config,
                        service: this.service,
                        io,
                        matrixMode: this.matrixMode,
                        matrixPath: this.scriptPath
                    })
                });

            if (!assessed) {
                return;
            }

            if (!this.matrixMode && this.updateList?.length) {
                this.config.languages = [...this.updateList];
            }
        }

        beforeSend (archive) {
            if (this.matrixMode && this.scriptPath) {
                archive.file(this.scriptPath, {name: this.config.matrixFile});
            }

            return super.beforeSend(archive);
        }

        async afterExport (...args) {
            await persistNodeSkipManifest(this, {kind: 'translate'});
            super.afterExport(...args);
        }
    };

export default Translate;
