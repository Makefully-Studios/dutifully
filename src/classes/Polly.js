import TextToSpeech from './TextToSpeech.js';

export default class Polly extends TextToSpeech {
    constructor (data) {
        data.album = data.contents.id;
        data.encodedBy = 'Amazon Polly';
        super(data);
    }
};
