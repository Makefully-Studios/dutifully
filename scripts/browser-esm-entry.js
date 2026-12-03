/**
 * Build-only entry so esbuild emits named ESM exports from the CJS browser API.
 */
const api = require('../src/browser.js');

module.exports = api;
module.exports.createDutifully = api.createDutifully;
module.exports.createMemoryFs = api.createMemoryFs;
module.exports.createFflateZip = api.createFflateZip;
module.exports.MANIFEST_FILENAME = api.MANIFEST_FILENAME;
module.exports.DEFAULT_MANIFEST_DIR = api.DEFAULT_MANIFEST_DIR;
module.exports.resolveManifestPath = api.resolveManifestPath;
