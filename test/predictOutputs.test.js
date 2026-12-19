import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {
    predictTranslateOutputs,
    predictClassfullyOutputs,
    predictRasterizeOutputs,
    predictFfmpegOutputs
} from '../src/helpers/predictOutputs.js';

describe('skip output predictors', () => {
    it('predicts translate locale paths', () => {
        assert.deepEqual(
            predictTranslateOutputs({basename: 'script', format: 'json'}, {language: 'es-ES'}),
            ['es-ES/script.json']
        );
        assert.deepEqual(
            predictTranslateOutputs({basename: 'script', format: 'catalog'}, {language: 'es-ES'}),
            ['es-ES.json']
        );
        assert.deepEqual(
            predictTranslateOutputs({basename: 'script', format: 'i18n'}, {language: 'fr-FR'}),
            ['fr-FR/script.i18n.json']
        );
        assert.deepEqual(
            predictTranslateOutputs({
                basename: 'strings',
                matrixFile: 'strings.csv',
                languages: ['es-ES'],
                format: 'csv'
            }, {matrix: true}),
            ['strings.csv']
        );
    });

    it('predicts classfully CSS names', () => {
        assert.deepEqual(predictClassfullyOutputs('swatch.png'), ['swatch.css']);
        assert.deepEqual(
            predictClassfullyOutputs('swatch.png', {}, {'swatch.png': {css: 'hero.css'}}),
            ['hero.css']
        );
    });

    it('predicts rasterize GIF and easelJS names', () => {
        assert.deepEqual(
            predictRasterizeOutputs('dot.json', {options: {exportFormat: 'gif'}}),
            ['dot.gif']
        );
        assert.deepEqual(
            predictRasterizeOutputs('dot.json', {exportFormat: 'easeljs'}, 2),
            ['dot.json', 'dot-0.png', 'dot-1.png']
        );
    });

    it('predicts ffmpeg output names', () => {
        assert.deepEqual(predictFfmpegOutputs('line1.mp3'), ['line1.mp3']);
        assert.deepEqual(
            predictFfmpegOutputs('line1.mp3', {files: {'line1.mp3': {output: 'mono.mp3'}}}),
            ['mono.mp3']
        );
    });
});
