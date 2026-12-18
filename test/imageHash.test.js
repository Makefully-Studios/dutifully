/**
 * Image hash helpers — run with: npm test
 */
import assert from 'node:assert';
import {hashPayload, predictSharpOutputs} from '../src/helpers/imageHash.js';

{
    assert.strictEqual(
        hashPayload({b: 2, a: [1, {z: 9, y: 8}]}),
        hashPayload({a: [1, {y: 8, z: 9}], b: 2})
    );
    assert.notStrictEqual(
        hashPayload({options: {quality: 80}}),
        hashPayload({options: {quality: 90}})
    );
}

{
    assert.deepStrictEqual(
        predictSharpOutputs('hero.png', {format: 'webp'}),
        ['hero.webp']
    );
    assert.deepStrictEqual(
        predictSharpOutputs('logo.png', {
            format: ['ico', 'png'],
            sizes: [16, 32],
            prefix: 'favicon'
        }).sort(),
        ['favicon-16.png', 'favicon-32.png', 'favicon.ico'].sort()
    );
}

console.log('imageHash tests passed');
