import { describe, test, expect } from 'vitest';
import {
  crossfadeGains,
  clampFade,
  buildLoopCycle,
  createLoopReader,
  countPlays,
  snapToZeroCrossing,
  computePeaks,
} from '../src/audio/loop.js';

const ramp = (n) => Float32Array.from({ length: n }, (_, i) => i);

describe('crossfadeGains', () => {
  test('keeps equal power across the fade', () => {
    for (const t of [0, 0.25, 0.5, 0.9, 1]) {
      const { fadeOut, fadeIn } = crossfadeGains(t);
      expect(fadeOut ** 2 + fadeIn ** 2).toBeCloseTo(1, 6);
    }
  });

  test('clamps out-of-range positions', () => {
    expect(crossfadeGains(-1).fadeOut).toBeCloseTo(1);
    expect(crossfadeGains(2).fadeIn).toBeCloseTo(1);
  });
});

describe('clampFade', () => {
  test('never exceeds half the loop', () => {
    expect(clampFade(0, 100, 80)).toBe(50);
  });
  test('is at least one sample', () => {
    expect(clampFade(0, 100, 0)).toBe(1);
  });
});

describe('buildLoopCycle', () => {
  test('cycle is selection length minus the fade', () => {
    const { length, cycle } = buildLoopCycle([ramp(1000)], 100, 500, 50);
    expect(length).toBe(350);
    expect(cycle[0]).toHaveLength(350);
  });

  test('copies the selection untouched after the fade', () => {
    const { cycle } = buildLoopCycle([ramp(1000)], 100, 500, 50);
    expect(cycle[0][50]).toBe(150);
    expect(cycle[0][349]).toBe(449);
  });

  test('seam starts near the tail and ends near the head', () => {
    const { cycle } = buildLoopCycle([ramp(1000)], 100, 500, 50);
    // First blended sample is mostly the tail (450), last is mostly the head (149).
    expect(cycle[0][0]).toBeGreaterThan(440);
    expect(cycle[0][49]).toBeLessThan(160);
  });

  test('a constant signal stays smooth through the seam', () => {
    const flat = new Float32Array(1000).fill(0.5);
    const { cycle } = buildLoopCycle([flat], 0, 1000, 200);
    const maxJump = cycle[0].reduce((m, v, i, a) => (i ? Math.max(m, Math.abs(v - a[i - 1])) : m), 0);
    expect(maxJump).toBeLessThan(0.02);
  });

  test('handles every channel and does not change the input', () => {
    const left = ramp(100);
    const right = ramp(100).map((v) => -v);
    const copy = left.slice();
    const { cycle } = buildLoopCycle([left, right], 0, 100, 10);
    expect(cycle).toHaveLength(2);
    expect(cycle[1][50]).toBe(-50);
    expect(left).toEqual(copy);
  });

  test.each([
    [[], 0, 10, 'at least one'],
    [[ramp(10)], 5, 5, 'Invalid loop range'],
    [[ramp(10)], 0, 20, 'Invalid loop range'],
    [[ramp(10)], 0.5, 5, 'whole sample'],
  ])('rejects bad input %#', (channels, start, end, message) => {
    expect(() => buildLoopCycle(channels, start, end, 1)).toThrow(message);
  });
});

describe('createLoopReader', () => {
  test('plays the clean head first, then repeats the cycle', () => {
    const read = createLoopReader([ramp(1000)], 100, 200, 10, 500, 0);
    expect(read(0, 0)).toBe(100);
    expect(read(0, 9)).toBe(109);
    expect(read(0, 50)).toBe(150);
    // Cycle is 90 long, so frame 140 is cycle index 50 again.
    expect(read(0, 140)).toBe(150);
  });

  test('fades out over the outro', () => {
    const flat = new Float32Array(1000).fill(1);
    const read = createLoopReader([flat], 0, 1000, 10, 2000, 100);
    expect(read(0, 1899)).toBeCloseTo(1);
    expect(read(0, 1950)).toBeCloseTo(0.5);
    expect(read(0, 1999)).toBeLessThan(0.02);
  });
});

describe('countPlays', () => {
  test('divides export length by cycle length', () => {
    expect(countPlays(0, 110, 10, 1000)).toBe(10);
  });
});

describe('snapToZeroCrossing', () => {
  test('moves to the nearest rising crossing', () => {
    const wave = Float32Array.from([-1, -1, -1, 1, 1, 1, -1, -1, 1, 1]);
    expect(snapToZeroCrossing(wave, 4)).toBe(3);
    expect(snapToZeroCrossing(wave, 7)).toBe(8);
  });

  test('stays put when nothing is nearby', () => {
    const silent = new Float32Array(100);
    expect(snapToZeroCrossing(silent, 50, 10)).toBe(50);
  });
});

describe('computePeaks', () => {
  test('finds min and max per column', () => {
    const data = Float32Array.from([0.1, -0.5, 0.9, -0.2]);
    const { min, max } = computePeaks(data, 2);
    expect(Array.from(min)).toEqual([-0.5, -0.2].map(Math.fround));
    expect(Array.from(max)).toEqual([0.1, 0.9].map(Math.fround));
  });

  test('always returns at least one column', () => {
    expect(computePeaks(new Float32Array(10), 0).min).toHaveLength(1);
  });
});
