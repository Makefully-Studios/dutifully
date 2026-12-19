import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {assessSkipUnit, assessSkipUnits, collectManifestUpdates} from '../src/helpers/assessSkip.js';

describe('shared skip helper', () => {
    const
        existsAll = async () => true,
        existsNone = async () => false,
        manifest = {
            version: 1,
            service: 'classfully',
            entries: {
                'a.css': {hash: 'abc', key: 'CheerfullyClassfullyHash'}
            }
        };

    it('marks a unit dirty when the output is missing', async () => {
        const
            result = await assessSkipUnit({
                expectedOutputs: ['a.css'],
                identityHash: 'abc',
                manifest,
                exists: existsNone
            });

        assert.equal(result.current, false);
        assert.deepEqual(result.missing, ['a.css']);
    });

    it('marks a unit dirty when the manifest is missing', async () => {
        const
            result = await assessSkipUnit({
                expectedOutputs: ['a.css'],
                identityHash: 'abc',
                manifest: null,
                exists: existsAll
            });

        assert.equal(result.current, false);
    });

    it('marks a unit dirty when the manifest hash mismatches', async () => {
        const
            result = await assessSkipUnit({
                expectedOutputs: ['a.css'],
                identityHash: 'other',
                manifest,
                exists: existsAll
            });

        assert.equal(result.current, false);
    });

    it('marks units current when every output exists and the manifest matches', async () => {
        const
            result = await assessSkipUnits({
                units: [{
                    id: 'a.png',
                    expectedOutputs: ['a.css'],
                    identityHash: 'abc'
                }],
                manifest,
                exists: existsAll
            });

        assert.equal(result.current, true);
        assert.deepEqual(result.present, ['a.png']);
        assert.deepEqual(result.stale, []);
    });

    it('collects manifest updates for completed units', () => {
        assert.deepEqual(
            collectManifestUpdates([{
                id: 'a.png',
                expectedOutputs: ['a.css'],
                identityHash: 'abc'
            }], 'CheerfullyClassfullyHash'),
            {
                'a.css': {hash: 'abc', key: 'CheerfullyClassfullyHash'}
            }
        );
    });
});
