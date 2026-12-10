import { describe, test, expect } from 'vitest';
import { lowpassCoefficients, biquad, zeroPhaseLowpass, lowBand } from '../src/audio/dsp.js';
import { ncc } from '../src/audio/loop.js';

const RATE = 8000;
const sine = (n, hz) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE));
const peak = (a, from, to) => Math.max(...Array.from(a.subarray(from, to), Math.abs));

describe('zeroPhaseLowpass', () => {
  test('passes bass almost untouched', () => {
    const out = zeroPhaseLowpass(sine(4000, 50), 150, RATE);
    expect(peak(out, 1000, 3000)).toBeGreaterThan(0.95);
  });

  test('removes highs', () => {
    const out = zeroPhaseLowpass(sine(4000, 2000), 150, RATE);
    expect(peak(out, 1000, 3000)).toBeLessThan(0.01);
  });

  test('does not shift the timing (zero phase)', () => {
    const input = sine(4000, 50);
    const out = zeroPhaseLowpass(input, 150, RATE);
    expect(ncc(input, 1000, out, 1000, 2000)).toBeGreaterThan(0.999);
  });
});

describe('biquad', () => {
  test('returns a new array and keeps the input', () => {
    const input = sine(100, 50);
    const copy = input.slice();
    const out = biquad(input, lowpassCoefficients(150, RATE));
    expect(out).not.toBe(input);
    expect(input).toEqual(copy);
  });
});

describe('lowBand', () => {
  test('returns exactly the requested window', () => {
    const band = lowBand(sine(8000, 50), 3000, 500, 150, RATE);
    expect(band).toHaveLength(500);
  });

  test('works right at the edges of the song', () => {
    expect(lowBand(sine(1000, 50), 0, 200, 150, RATE)).toHaveLength(200);
    expect(lowBand(sine(1000, 50), 800, 200, 150, RATE)).toHaveLength(200);
  });
});
