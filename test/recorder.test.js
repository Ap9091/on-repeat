import { describe, test, expect } from 'vitest';
import { pickMimeType, extensionFor, canRecordTabAudio } from '../src/audio/recorder.js';

describe('pickMimeType', () => {
  test('prefers webm with opus', () => {
    expect(pickMimeType(() => true)).toBe('audio/webm;codecs=opus');
  });

  test('falls back to mp4 when webm is not supported (Safari)', () => {
    expect(pickMimeType((t) => t === 'audio/mp4')).toBe('audio/mp4');
  });

  test('returns empty string when nothing is supported', () => {
    expect(pickMimeType(() => false)).toBe('');
  });
});

describe('extensionFor', () => {
  test.each([
    ['audio/webm;codecs=opus', 'webm'],
    ['audio/mp4', 'm4a'],
    ['audio/ogg;codecs=opus', 'ogg'],
  ])('%s → .%s', (mime, ext) => {
    expect(extensionFor(mime)).toBe(ext);
  });
});

describe('canRecordTabAudio', () => {
  test('is false without screen capture support', () => {
    expect(canRecordTabAudio({ mediaDevices: {} })).toBe(false);
    expect(canRecordTabAudio(undefined)).toBe(false);
  });
});
