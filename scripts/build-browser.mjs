/**
 * Bundle @makefully/dutifully/browser as ESM for Vite/SPA consumers.
 * Source remains CJS for Node require() + CLI.
 */
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const
    root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
    outfile = path.join(root, 'dist', 'browser.mjs'),
    named = [
        'createDutifully',
        'createMemoryFs',
        'createFflateZip',
        'MANIFEST_FILENAME',
        'DEFAULT_MANIFEST_DIR',
        'resolveManifestPath'
    ];

await esbuild.build({
    absWorkingDir: root,
    entryPoints: ['scripts/browser-esm-entry.js'],
    outfile: 'dist/browser.mjs',
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: ['es2022'],
    mainFields: ['module', 'main'],
    conditions: ['import', 'module', 'default'],
    logLevel: 'info',
    packages: 'bundle',
    banner: {
        js: '/* @makefully/dutifully/browser — generated ESM bundle; do not edit */'
    }
});

// esbuild CJS→ESM often emits only `export default`; add named exports for Vite.
let
    text = fs.readFileSync(outfile, 'utf8');

if (!text.includes('export const createDutifully')) {
    if (!text.includes('export default require_')) {
        throw new Error('Unexpected esbuild ESM footer; cannot attach named exports.');
    }

    text = text.replace(
        /export default (require_[A-Za-z0-9_]+)\(\);?\s*$/,
        (_, req) => {
            const
                lines = [
                    `const __dutifullyBrowser = ${req}();`,
                    'export default __dutifullyBrowser;'
                ];

            named.forEach((name) => {
                lines.push(`export const ${name} = __dutifullyBrowser.${name};`);
            });

            return `${lines.join('\n')}\n`;
        }
    );
    fs.writeFileSync(outfile, text);
}

console.log('Built dist/browser.mjs');
