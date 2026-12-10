import { describe, test, expect } from 'vitest';
import { findBestLoopEnd, autoLoopEnd, seamMatch } from '../src/audio/loopfinder.js';

const RATE = 8000;
const PERIOD = 4000; // the "bar" of our fake song repeats every 0.5 s

/** Noise that repeats exactly every PERIOD samples (seeded, so tests are stable). */
function repeatingNoise(periods) {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const pattern = Float32Array.from({ length: PERIOD }, rand);
  return Float32Array.from({ length: PERIOD * periods }, (_, i) => pattern[i % PERIOD]);
}

describe('findBestLoopEnd', () => {
  const song = repeatingNoise(8);
  const start = 1500;
  const perfectEnd = start + 3 * PERIOD;

  test('moves a rough end onto the exact repeat', () => {
    const result = findBestLoopEnd(song, RATE, start, perfectEnd + 300);
    expect(Math.abs(result.end - perfectEnd)).toBeLessThanOrEqual(1);
    expect(result.score).toBeGreaterThan(0.99);
    expect(result.shiftSec).toBeCloseTo(-300 / RATE, 3);
  });

  test('works when the rough end is early too', () => {
    const result = findBestLoopEnd(song, RATE, start, perfectEnd - 777);
    expect(Math.abs(result.end - perfectEnd)).toBeLessThanOrEqual(1);
  });

  test('keeps the end when it is already perfect', () => {
    const result = findBestLoopEnd(song, RATE, start, perfectEnd);
    expect(result.end).toBe(perfectEnd);
    expect(result.shiftSec).toBe(0);
  });

  test('leaves silence alone', () => {
    const result = findBestLoopEnd(new Float32Array(RATE * 4), RATE, 1000, 20000);
    expect(result).toEqual({ end: 20000, score: 0, shiftSec: 0 });
  });

  test('works with a start right at the beginning of the song', () => {
    const result = findBestLoopEnd(song, RATE, 0, 2 * PERIOD + 200);
    expect(Math.abs(result.end - 2 * PERIOD)).toBeLessThanOrEqual(1);
  });
});

describe('autoLoopEnd', () => {
  const song = repeatingNoise(8);
  // Bars are exactly PERIOD long: 4 beats of 0.125 s.
  const grid = { period: 0.125, offset: 0, barOffset: 0, confidence: 0.9 };

  test('rounds to whole bars, then fine-tunes', () => {
    const result = autoLoopEnd(song, RATE, 1500, 1500 + 3 * PERIOD - 900, grid);
    expect(Math.abs(result.end - (1500 + 3 * PERIOD))).toBeLessThanOrEqual(1);
  });

  test('without a grid it searches around the rough end', () => {
    const result = autoLoopEnd(song, RATE, 1500, 1500 + 3 * PERIOD + 200, null);
    expect(Math.abs(result.end - (1500 + 3 * PERIOD))).toBeLessThanOrEqual(1);
  });
});

describe('seamMatch', () => {
  const song = repeatingNoise(8);

  test('is ~1 for a perfect loop and low for a random one', () => {
    expect(seamMatch(song, RATE, 1500, 1500 + 2 * PERIOD)).toBeGreaterThan(0.99);
    expect(Math.abs(seamMatch(song, RATE, 1500, 1500 + 2 * PERIOD + 1234))).toBeLessThan(0.2);
  });
});

describe('autoLoopEnd on a drum track', () => {
  test('keeps the loop exactly in time instead of chasing the bass wave', async () => {
    const { drumTrack } = await import('./fixtures.js');
    const rate = 11025;
    const song = drumTrack({ bpm: 100, seconds: 30, lead: 0.37, rate });
    const grid = { period: 0.6, offset: 0.37, barOffset: 0.37, confidence: 0.9 };
    const start = Math.round(5.47 * rate);
    const result = autoLoopEnd(song, rate, start, Math.round(14.48 * rate), grid);
    const loopSec = (result.end - start) / rate;
    expect(Math.abs(loopSec - 9.6)).toBeLessThan(0.002); // exactly 4 bars
    expect(result.score).toBeGreaterThan(0.8);
  });
});
