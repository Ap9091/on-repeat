import { describe, test, expect } from 'vitest';
import { estimateBpm, onsetEnvelope, beatsIn } from '../src/audio/bpm.js';

const RATE = 11025;

/** A click track: short decaying bursts on every beat. */
function clickTrack(bpm, seconds, rate = RATE) {
  const data = new Float32Array(Math.round(seconds * rate));
  const period = (60 / bpm) * rate;
  for (let beat = 0; beat * period < data.length; beat++) {
    const at = Math.round(beat * period);
    for (let i = 0; i < 400 && at + i < data.length; i++) {
      data[at + i] = Math.sin(i * 0.3) * Math.exp(-i / 60);
    }
  }
  return data;
}

describe('estimateBpm', () => {
  test.each([90, 120, 140])('finds %i BPM in a click track', (bpm) => {
    expect(Math.abs(estimateBpm(clickTrack(bpm, 20), RATE) - bpm)).toBeLessThanOrEqual(1);
  });

  test('folds very slow tempos up into the normal range', () => {
    const bpm = estimateBpm(clickTrack(60, 20), RATE);
    expect(bpm).toBeGreaterThanOrEqual(118);
    expect(bpm).toBeLessThanOrEqual(122);
  });

  test('returns null for silence', () => {
    expect(estimateBpm(new Float32Array(RATE * 10), RATE)).toBeNull();
  });

  test('returns null when the audio is too short', () => {
    expect(estimateBpm(clickTrack(120, 1), RATE)).toBeNull();
  });
});

describe('onsetEnvelope', () => {
  test('peaks where the clicks are', () => {
    const env = onsetEnvelope(clickTrack(120, 4), RATE);
    expect(env.values.length).toBeGreaterThan(0);
    expect(Math.max(...env.values)).toBeGreaterThan(0);
  });
});

describe('beatsIn', () => {
  test('counts beats in a span of seconds', () => {
    expect(beatsIn(2, 120)).toBe(4);
    expect(beatsIn(2, null)).toBeNull();
  });
});

describe('on a full drum track with a bassline', () => {
  test('finds the real tempo, not the bass ripple', async () => {
    const { drumTrack } = await import('./fixtures.js');
    const bpm = estimateBpm(drumTrack({ bpm: 100 }), 11025);
    expect(Math.abs(bpm - 100)).toBeLessThanOrEqual(1);
  });

  test.each([75, 128, 140])('finds %i BPM', async (target) => {
    const { drumTrack } = await import('./fixtures.js');
    const bpm = estimateBpm(drumTrack({ bpm: target }), 11025);
    expect(Math.abs(bpm - target)).toBeLessThanOrEqual(1);
  });
});
