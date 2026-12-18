import archiver from 'archiver';
import fs from 'node:fs';
import getJSON from '../helpers/getJSON.js';
import http from 'node:http';
import https from 'node:https';
import unzipper from 'unzip-stream';
import {PassThrough} from 'node:stream';
import {applyServiceAuth} from '../helpers/applyServiceAuth.js';

const
    cleanPath = (path) => path[path.length - 1] === '/' ? path.substring(0, path.length - 1) : path,
    isZipMagic = (buf) => buf && buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b &&
        ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06) || (buf[2] === 0x07 && buf[3] === 0x08)),
    previewText = (buf, max = 240) => {
        if (!buf || !buf.length) {
            return '(empty)';
        }
        return buf.subarray(0, max).toString('utf8').replace(/\s+/g, ' ').trim();
    },
    authHeaders = (accessToken) => (accessToken
        ? {Authorization: `Bearer ${accessToken}`}
        : {}),
    postStream = (url, stream, headers = {}) => new Promise ((resolve, reject) => {
        const
            protocol = url.startsWith('https') ? https : http,
            req = protocol.request(url, {
                method: 'post',
                headers: {
                    'Content-Type': 'application/zip',
                    ...headers
                }
            }, async (res) => {
                let data = '';
                res.on('data', (chunk) => {
                    data += chunk;
                });
                res.on('close', () => {
                    let json = null;

                    try {
                        json = JSON.parse(data);
                    } catch (e) {
                        const
                            pre = [data.indexOf('<pre>'), data.indexOf('</pre>')],
                            htmlError = pre[0] > -1 ? data.substring(pre[0] + 5, pre[1]) : data;

                        json = {
                            errors: [htmlError]
                        };
                    }
                    const
                        {choreId, errors} = json;

                    if (errors) {
                        console.warn(errors.length === 1 ? `Error: ${errors[0]}` : `${errors.length} Errors`, errors);
                    }

                    if (choreId) {
                        const
                            shareStatus = (status) => {
                                if (status !== lastStatus) {
                                    console.log(status);
                                    lastStatus = status;
                                }
                            },
                            checkStatus = async () => {
                                let response = null;

                                try {
                                    response = await fetchStream(`${url}/${choreId}/status`, headers);
                                } catch (e) {
                                    try {
                                        response = await fetchStream(`${url}/${choreId}`, headers);
                                    } catch (e2) {
                                        console.warn(e2);
                                        setTimeout(checkStatus, 10000);
                                        return;
                                    }
                                }

                                if (response.json) {
                                    if (response.json.errors && response.json.state === 'error') {
                                        const
                                            list = Array.isArray(response.json.errors)
                                                ? response.json.errors
                                                : [response.json.errors];

                                        reject(new Error(list.join('; ')));
                                        return;
                                    }

                                    if (response.json.state === 'complete') {
                                        try {
                                            const zip = await fetchStream(`${url}/${choreId}`, headers);

                                            if (zip.stream) {
                                                resolve(zip.stream);
                                                return;
                                            }
                                        } catch (e) {
                                            console.warn(e);
                                        }
                                        setTimeout(checkStatus, 5000);
                                        return;
                                    }

                                    if (response.json.status) {
                                        shareStatus(response.json.status);
                                    } else if (response.json.state) {
                                        shareStatus(response.json.state);
                                    }

                                    if (response.json.state === 'pending') {
                                        try {
                                            const logs = await fetchStream(
                                                `${url}/${choreId}/logs?after=${logAfter}`,
                                                headers
                                            );

                                            if (logs.json?.lines?.length) {
                                                logs.json.lines.forEach((line) => {
                                                    const text = line?.message || JSON.stringify(line);

                                                    if (text && text !== lastLog) {
                                                        console.log(text);
                                                        lastLog = text;
                                                    }
                                                });
                                                logAfter = logs.json.after || logAfter;
                                            }
                                        } catch (e) {}
                                    }

                                    setTimeout(checkStatus, 10000);
                                } else if (response.stream) {
                                    resolve(response.stream);
                                } else {
                                    setTimeout(checkStatus, 10000);
                                }
                            };
                        let lastStatus = '',
                            lastLog = '',
                            logAfter = 0;

                        checkStatus();
                    } else {
                        reject(errors[0] ?? 'A valid chore id was not returned.');
                    }
                });
            });
            
        req.on('error', reject);

        stream.pipe(req);
    }),
    fetchStream = (url, headers = {}) => new Promise((resolve, reject) => {
        const
            protocol = url.startsWith('https') ? https : http;

        protocol.get(url, {headers}, (res) => {
            const
                contentType = res.headers['content-type'] || '',
                statusCode = res.statusCode || 0;

            if (contentType.indexOf('application/json') >= 0) {
                const
                    chunks = [];

                res.on('data', (chunk) => chunks.push(chunk));
                res.on('error', reject);
                res.on('close', () => {
                    try {
                        resolve({
                            json: JSON.parse(Buffer.concat(chunks).toString('utf8'))
                        });
                    } catch (e) {
                        reject(e);
                    }
                });
                return;
            }

            // Non-JSON chore results should be zip archives. Peek at the first
            // bytes so HTML/text error bodies become actionable errors instead of
            // opaque unzip-stream failures.
            const
                chunks = [];
            let
                settled = false,
                total = 0;

            res.on('error', (err) => {
                if (!settled) {
                    settled = true;
                    reject(err);
                }
            });
            res.on('data', (chunk) => {
                if (settled) {
                    return;
                }
                chunks.push(chunk);
                total += chunk.length;
                if (total < 4) {
                    return;
                }

                const
                    head = Buffer.concat(chunks);

                settled = true;
                if (statusCode >= 400 || !isZipMagic(head)) {
                    res.resume();
                    reject(new Error(
                        `Expected a zip from Cheerfully (HTTP ${statusCode}, ${contentType || 'no content-type'}): ${previewText(head)}`
                    ));
                    return;
                }

                const
                    out = new PassThrough();

                out.write(head);
                res.pipe(out);
                resolve({stream: out});
            });
            res.on('end', () => {
                if (!settled) {
                    settled = true;
                    reject(new Error(
                        `Expected a zip from Cheerfully (HTTP ${statusCode}, ${contentType || 'no content-type'}): ${previewText(Buffer.concat(chunks))}`
                    ));
                }
            });
        }).on('error', (err) => reject(err));
    }),
    archive = async function (parser) {
        const
            archive = archiver('zip', {
                zlib: {
                    level: 0
                }
            });
    
        // good practice to catch warnings (ie stat failures and other non-blocking errors)
        archive.on('warning', function (err) {
            if (err.code === 'ENOENT') {
                console.log(err);
            } else {
                throw err;
            }
        });
        archive.on('error', function (err) {
            throw err;
        });
        // 'close' event is fired only when a file descriptor is involved
        archive.on('close', function () {
            console.log('Zipped ' + archive.pointer() + ' total bytes');
        });

        await parser(archive);

        archive.finalize();

        return archive;
    },
    Cheer = class {
        constructor ({config, contents}) {
            this.contents = contents;
            this.service = contents.service;
            this.config = applyServiceAuth(config, contents, contents.service);
        }

        prepare ({difference = true, extract = true}) {
            if (difference) {
                if (!extract) {
                    console.warn('Warning: Unable to run difference if not extracted: running all.');
                } else {
                    return this.checkDifference();
                }
            }
        }

        async replaceConfigPathWithJSON (pathKey, JSONKey) {
            const
                {config} = this,
                path = config[pathKey];

            if (path) {
                delete config[pathKey];
                config[JSONKey] = {
                    ...config[JSONKey] ?? {}, // so if it already exists, we combine.
                    ...await getJSON(path) ?? {}
                };
                return true;
            }

            return false;
        }

        async checkDifference () {
            console.warn('A difference check is not implemented for this service: running all.');
        }

        async send ({instanceId}) {
            const
                {config, contents, service} = this,
                {accessToken = '', extract = true, output = './output/', server} = {...contents, ...config},
                mkdir = await fs.promises.mkdir(output, { recursive: true }),
                dst = extract ? unzipper.Extract({
                    path: output,
                    concurrency: 1
                }) : fs.createWriteStream(`${output}${instanceId}.zip`);

            return new Promise(async (resolve, reject) => {
                const
                    finish = async (handler) => {
                        try {
                            await handler.call(this, {instanceId});
                            resolve();
                        } catch (e) {
                            reject(e);
                        }
                    };

                if (extract) {
                    dst.on('close', () => finish(this.afterExport));
                } else {
                    dst.on('finish', () => finish(this.afterWrite));
                }
                dst.on('error', (err) => {
                    reject(new Error(
                        `Failed to unpack Cheerfully result into "${output}": ${err.message}`
                    ));
                });

                try {
                    const
                        archiveStream = await archive((archive) => this.beforeSend(archive)),
                        data = await postStream(
                            `${cleanPath(server)}/yap/${service}`,
                            archiveStream,
                            authHeaders(accessToken)
                        );

                    // listen for all archive data to be written
                    archiveStream.on('close', function () {
                        console.log('completed send');
                    });
                
                    data.on('error', function (err) {
                        if (err.code === 'ECONNREFUSED') {
                            console.warn(`Cannot connect to Cheerfully server "${server}"`);
                            reject(err);
                        } else {
                            reject(err);
                        }
                    });
            
                    data.pipe(dst);
                } catch (e) {
                    console.warn(`Error handling "${instanceId}": ${e}`);
                    reject(e);
                }
            });
        }

        beforeSend (archive) {
            const
                {config, service} = this;

            archive.append(JSON.stringify(config, null, 4), {name: `${service}.json`});
        } 

        afterExport ({instanceId}) {
            this.onComplete(instanceId);
        }

        afterWrite ({instanceId}) {
            this.onComplete(instanceId);
        }

        onComplete (instanceId) {
            console.log(`Cheerfully completed "${instanceId}"`);
        }
    };

export default Cheer;
