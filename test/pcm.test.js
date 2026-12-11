import { describe, test, expect } from 'vitest';
import { concatChunks, peakLevel, trimSilence } from '../src/audio/pcm.js';
import { tapTempo, shiftDownbeat, MIN_TAPS } from '../src/audio/tempo.js';
import { describeCapture, canRecordTabAudio } from '../src/audio/recorder.js';

describe('concatChunks', () => {
  test('joins capture blocks per channel, in order', () => {
    const chunks = [
      [Float32Array.from([1, 2]), Float32Array.from([-1, -2])],
      [Float32Array.from([3]), Float32Array.from([-3])],
    ];
    const [left, right] = concatChunks(chunks, 2);
    expect(Array.from(left)).toEqual([1, 2, 3]);
    expect(Array.from(right)).toEqual([-1, -2, -3]);
  });

  test('copies a mono block into both channels', () => {
    const [left, right] = concatChunks([[Float32Array.from([0.5, 0.25])]], 2);
    expect(Array.from(right)).toEqual(Array.from(left));
  });

  test('handles no chunks', () => {
    expect(concatChunks([], 2)[0]).toHaveLength(0);
  });
});

describe('peakLevel', () => {
  test('is the loudest absolute sample across channels', () => {
    expect(peakLevel([Float32Array.from([0.1, -0.8]), Float32Array.from([0.5])])).toBeCloseTo(0.8);
  });
});

describe('trimSilence', () => {
  const RATE = 1000;
  const withSilence = () => {
    const data = new Float32Array(3000);
    data.fill(0.5, 1000, 2000); // sound from 1.0 s to 2.0 s
    return [data, data.slice()];
  };

  test('cuts silence at both ends, keeping a short pad', () => {
    const { channels, startSec, trimmedSec } = trimSilence(withSilence(), RATE, { padSec: 0.05 });
    expect(channels[0]).toHaveLength(1100);
    expect(startSec).toBeCloseTo(0.95);
    expect(trimmedSec).toBeCloseTo(1.9);
  });

  test('keeps quiet but real sound', () => {
    const quiet = new Float32Array(1000).fill(0.01); // -40 dBFS, above the -50 dB gate
    expect(trimSilence([quiet], RATE).channels[0]).toHaveLength(1000);
  });

  test('returns empty channels for pure silence', () => {
    expect(trimSilence([new Float32Array(500)], RATE).channels[0]).toHaveLength(0);
  });

  test('does not change the input', () => {
    const input = withSilence();
    trimSilence(input, RATE);
    expect(input[0]).toHaveLength(3000);
  });
});

describe('tapTempo', () => {
  test(`needs at least ${MIN_TAPS} taps`, () => {
    expect(tapTempo([0, 500, 1000])).toBeNull();
  });

  test('reads the tempo from the taps', () => {
    expect(tapTempo([0, 500, 1000, 1500, 2000])).toBe(120);
  });

  test('shrugs off one sloppy tap', () => {
    expect(tapTempo([0, 600, 1200, 1950, 2400, 3000, 3600])).toBeCloseTo(100, 0);
  });
});

describe('shiftDownbeat', () => {
  const grid = { bpm: 100, period: 0.6, offset: 0.1, barOffset: 0.1, confidence: 0.9 };

  test('moves bar 1 to the next beat', () => {
    expect(shiftDownbeat(grid, 1).barOffset).toBeCloseTo(0.7);
  });

  test('wraps around after four beats', () => {
    expect(shiftDownbeat(grid, 4).barOffset).toBeCloseTo(0.1);
    expect(shiftDownbeat(grid, -1).barOffset).toBeCloseTo(1.9);
  });

  test('returns a new grid', () => {
    const next = shiftDownbeat(grid, 1);
    expect(next).not.toBe(grid);
    expect(grid.barOffset).toBe(0.1);
  });
});

describe('describeCapture', () => {
  test('reports lossless stereo with no warnings when processing is off', () => {
    const info = describeCapture({ sampleRate: 48000, channelCount: 2, echoCancellation: false });
    expect(info.label).toBe('LOSSLESS PCM · 48 kHz · STEREO');
    expect(info.warnings).toEqual([]);
  });

  test('warns when the browser is processing the sound or it is mono', () => {
    const info = describeCapture({ sampleRate: 44100, channelCount: 1, noiseSuppression: true });
    expect(info.label).toContain('MONO');
    expect(info.warnings).toHaveLength(2);
  });

  test('falls back to the context rate when the track does not say', () => {
    expect(describeCapture({}, 44100).label).toBe('LOSSLESS PCM · 44.1 kHz · STEREO');
  });
});

describe('canRecordTabAudio', () => {
  test('is false without screen capture or AudioWorklet', () => {
    expect(canRecordTabAudio({ mediaDevices: {} })).toBe(false);
    expect(canRecordTabAudio(undefined)).toBe(false);
  });
});
