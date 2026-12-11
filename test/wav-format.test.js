import { describe, test, expect } from 'vitest';
import { encodeWav, encodeWavFrom, floatToInt16, wavByteLength } from '../src/audio/wav.js';
import { formatTime, formatBytes, trackTitle } from '../src/format.js';
import { describeExport, renderLoopWav } from '../src/audio/export.js';

const ascii = (view, at, n) => String.fromCharCode(...Array.from({ length: n }, (_, i) => view.getUint8(at + i)));

describe('encodeWav', () => {
  test('writes a valid stereo PCM header', () => {
    const buf = encodeWav([new Float32Array(10), new Float32Array(10)], 44100);
    const view = new DataView(buf);
    expect(ascii(view, 0, 4)).toBe('RIFF');
    expect(ascii(view, 8, 4)).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(40, true)).toBe(40);
    expect(buf.byteLength).toBe(wavByteLength(2, 10));
  });

  test('interleaves channels', () => {
    const buf = encodeWav([Float32Array.from([1]), Float32Array.from([-1])], 8000);
    const view = new DataView(buf);
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
  });

  test('rejects bad parameters', () => {
    expect(() => encodeWavFrom(0, 44100, 1, () => 0)).toThrow('Invalid');
  });
});

describe('floatToInt16', () => {
  test('clips loud samples', () => {
    expect(floatToInt16(2)).toBe(32767);
    expect(floatToInt16(-2)).toBe(-32768);
    expect(floatToInt16(0)).toBe(0);
  });
});

describe('format helpers', () => {
  test('formatTime', () => {
    expect(formatTime(83.456)).toBe('1:23.46');
    expect(formatTime(-1)).toBe('0:00.00');
  });
  test('formatBytes', () => {
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatBytes(50 * 1024 * 1024)).toBe('50 MB');
  });
  test('trackTitle strips the extension', () => {
    expect(trackTitle('Drake - Hoe Phase.mp3')).toBe('Drake - Hoe Phase');
    expect(trackTitle('')).toBe('Untitled track');
  });
});

describe('export', () => {
  const fakeBuffer = (seconds, rate = 1000) => {
    const data = Float32Array.from({ length: seconds * rate }, (_, i) => Math.sin(i / 5));
    return { sampleRate: rate, numberOfChannels: 1, getChannelData: () => data };
  };

  test('describeExport estimates size and plays', () => {
    const info = describeExport(fakeBuffer(10), { start: 1, end: 3 }, 1);
    expect(info.bytes).toBe(44 + 60 * 1000 * 2);
    expect(info.plays).toBe(30); // 60 s / 2 s loop
  });

  test('renderLoopWav returns a WAV blob of the right size', () => {
    const blob = renderLoopWav(fakeBuffer(10), { start: 1, end: 3 }, 0.1, 1, 'dj');
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + 60 * 1000 * 2);
  });
});

describe('export with a planned seam', () => {
  test('applies the phase-lock shift and moved join without changing the length', () => {
    const rate = 1000;
    const data = Float32Array.from({ length: 10 * rate }, (_, i) => Math.sin(i / 5));
    const buffer = { sampleRate: rate, numberOfChannels: 1, getChannelData: () => data };
    const blob = renderLoopWav(buffer, { start: 1, end: 3 }, 0.1, 1, 'smooth', { endShift: 3, joinOffset: 150 });
    expect(blob.size).toBe(44 + 60 * rate * 2);
  });
});
