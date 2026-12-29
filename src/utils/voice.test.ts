import test from 'node:test';
import assert from 'node:assert/strict';
import { selectFemaleEnglishVoice, type VoiceDescriptor } from './voice';

test('selectFemaleEnglishVoice prefers female English voices over male or non-English voices', () => {
  const voices: VoiceDescriptor[] = [
    { name: 'Google Deutsch', lang: 'de-DE', localService: false },
    { name: 'Daniel', lang: 'en-GB', localService: true },
    { name: 'Microsoft David Desktop', lang: 'en-US', localService: true },
    { name: 'Samantha', lang: 'en-US', localService: true },
  ];

  const result = selectFemaleEnglishVoice(voices);
  assert.equal(result.voice?.name, 'Samantha');
  assert.equal(result.isMatchedFemale, true);
});

test('selectFemaleEnglishVoice prefers neural female voices on Windows/Edge', () => {
  const voices: VoiceDescriptor[] = [
    { name: 'Microsoft Guy Online (Natural)', lang: 'en-US', localService: false },
    { name: 'Microsoft Aria Online (Natural)', lang: 'en-US', localService: false },
  ];

  const result = selectFemaleEnglishVoice(voices);
  assert.equal(result.voice?.name, 'Microsoft Aria Online (Natural)');
  assert.equal(result.isMatchedFemale, true);
});

test('selectFemaleEnglishVoice handles empty or non-English lists gracefully', () => {
  assert.deepEqual(selectFemaleEnglishVoice([]), {
    voice: null,
    isMatchedFemale: false,
  });

  const frenchOnly: VoiceDescriptor[] = [{ name: 'Amelie', lang: 'fr-FR' }];
  assert.deepEqual(selectFemaleEnglishVoice(frenchOnly), {
    voice: null,
    isMatchedFemale: false,
  });
});
