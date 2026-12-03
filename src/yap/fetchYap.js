/**
 * Fetch-based Yap client (browser + Node 18+). Packs/unpacks zip via injectable zip port.
 */

const
    cleanPath = (path) => (path[path.length - 1] === '/' ? path.substring(0, path.length - 1) : path),
    authHeaders = (accessToken) => (accessToken ? {Authorization: `Bearer ${accessToken}`} : {}),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    isZipMagic = (buf) => {
        const
            b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);

        return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b &&
            ((b[2] === 0x03 && b[3] === 0x04) || (b[2] === 0x05 && b[3] === 0x06) || (b[2] === 0x07 && b[3] === 0x08));
    },
    /**
     * @param {object} opts
     * @param {string} opts.server
     * @param {string} opts.accessToken
     * @param {string} opts.service
     * @param {object} opts.config job config JSON
     * @param {Record<string, Uint8Array|string>} [opts.extraFiles] additional zip entries
     * @param {Record<string, string>} [opts.submitHeaders] extra headers on Yap POST only
     * @param {{pack: Function, unpack: Function}} opts.zip
     * @param {typeof fetch} [opts.fetchImpl]
     * @param {(msg: string) => void} [opts.onStatus]
     * @returns {Promise<{choreId: string, files: Record<string, Uint8Array>, logs: object[]}>}
     */
    runYap = async ({
        server,
        accessToken,
        service,
        config,
        extraFiles = {},
        submitHeaders = null,
        zip,
        fetchImpl = globalThis.fetch,
        onStatus = (msg) => console.log(msg)
    }) => {
        if (typeof fetchImpl !== 'function') {
            throw new Error('fetch is required for the Yap fetch client.');
        }

        if (!zip || typeof zip.pack !== 'function' || typeof zip.unpack !== 'function') {
            throw new Error('runYap requires a zip port with pack() and unpack().');
        }

        const
            base = `${cleanPath(server)}/yap/${service}`,
            headers = authHeaders(accessToken),
            files = {
                [`${service}.json`]: JSON.stringify(config, null, 4),
                ...extraFiles
            },
            body = await zip.pack(files),
            postHeaders = {
                'Content-Type': 'application/zip',
                ...headers,
                ...(submitHeaders && typeof submitHeaders === 'object' ? submitHeaders : {})
            },
            postRes = await fetchImpl(base, {
                method: 'POST',
                headers: postHeaders,
                body
            }),
            postText = await postRes.text();

        let
            json = null;

        try {
            json = JSON.parse(postText);
        } catch (e) {
            throw new Error(`Yap submit failed: ${postText.slice(0, 240)}`);
        }

        if (json.errors?.length && !json.choreId) {
            throw new Error(Array.isArray(json.errors) ? json.errors.join('; ') : String(json.errors));
        }

        const
            {choreId} = json,
            logs = [];

        if (!choreId) {
            throw new Error('A valid chore id was not returned.');
        }

        let
            lastStatus = '',
            logAfter = 0;

        for (;;) {
            let
                statusJson = null;

            try {
                const
                    statusRes = await fetchImpl(`${base}/${choreId}/status`, {headers});

                statusJson = await statusRes.json();
            } catch (e) {
                try {
                    const
                        fallback = await fetchImpl(`${base}/${choreId}`, {headers}),
                        ct = fallback.headers.get('content-type') || '';

                    if (ct.includes('application/json')) {
                        statusJson = await fallback.json();
                    } else {
                        const
                            bytes = new Uint8Array(await fallback.arrayBuffer());

                        if (isZipMagic(bytes)) {
                            return {
                                choreId,
                                files: await zip.unpack(bytes),
                                logs
                            };
                        }

                        throw new Error('Unexpected Yap status response');
                    }
                } catch (e2) {
                    await sleep(10000);
                    continue;
                }
            }

            if (statusJson.errors && statusJson.state === 'error') {
                const
                    list = Array.isArray(statusJson.errors) ? statusJson.errors : [statusJson.errors];

                throw new Error(list.join('; '));
            }

            if (statusJson.state === 'complete') {
                const
                    zipRes = await fetchImpl(`${base}/${choreId}`, {headers}),
                    bytes = new Uint8Array(await zipRes.arrayBuffer());

                if (!isZipMagic(bytes)) {
                    await sleep(5000);
                    continue;
                }

                return {
                    choreId,
                    files: await zip.unpack(bytes),
                    logs
                };
            }

            const
                label = statusJson.status || statusJson.state;

            if (label && label !== lastStatus) {
                onStatus(label);
                lastStatus = label;
            }

            if (statusJson.state === 'pending') {
                try {
                    const
                        logsRes = await fetchImpl(`${base}/${choreId}/logs?after=${logAfter}`, {headers}),
                        logJson = await logsRes.json();

                    if (logJson?.lines?.length) {
                        logJson.lines.forEach((line) => {
                            logs.push(line);
                            const
                                text = line?.message || JSON.stringify(line);

                            if (text) {
                                onStatus(text);
                            }
                        });
                        logAfter = logJson.after || logAfter;
                    }
                } catch (e) { /* ignore log errors */ }
            }

            await sleep(10000);
        }
    };

module.exports = {
    runYap,
    authHeaders,
    cleanPath
};
