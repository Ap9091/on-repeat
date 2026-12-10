import { describe, test, expect } from 'vitest';
import {
  crossfadeGains,
  clampHalf,
  ncc,
  seamCorrelation,
  buildLoopCycle,
  createLoopReader,
  countPlays,
  snapToZeroCrossing,
  computePeaks,
} from '../src/audio/loop.js';

const ramp = (n) => Float32Array.from({ length: n }, (_, i) => i);
const sine = (n, hz, rate) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

describe('crossfadeGains', () => {
  test('keeps equal power for unrelated audio (r = 0)', () => {
    for (const t of [0, 0.25, 0.5, 0.9, 1]) {
      const { fadeOut, fadeIn } = crossfadeGains(t);
      expect(fadeOut ** 2 + fadeIn ** 2).toBeCloseTo(1, 6);
    }
  });

  test('keeps equal gain for identical audio (r = 1)', () => {
    for (const t of [0.1, 0.5, 0.8]) {
      const { fadeOut, fadeIn } = crossfadeGains(t, 1);
      expect(fadeOut + fadeIn).toBeCloseTo(1, 6);
    }
  });

  test('clamps out-of-range positions and correlations', () => {
    expect(crossfadeGains(-1).fadeOut).toBeCloseTo(1);
    expect(crossfadeGains(2).fadeIn).toBeCloseTo(1);
    expect(crossfadeGains(0.5, -3)).toEqual(crossfadeGains(0.5, 0));
  });
});

describe('clampHalf', () => {
  test('is half the requested fade', () => {
    expect(clampHalf(1000, 2000, 5000, 200)).toBe(100);
  });
  test('never reaches before the song start or after its end', () => {
    expect(clampHalf(30, 2000, 5000, 200)).toBe(30);
    expect(clampHalf(1000, 4980, 5000, 200)).toBe(20);
  });
  test('never exceeds half the loop', () => {
    expect(clampHalf(1000, 1100, 5000, 400)).toBe(50);
  });
});

describe('ncc', () => {
  test('is 1 for identical windows and -1 for inverted ones', () => {
    const a = sine(400, 50, 8000);
    const b = a.map((v) => -v);
    expect(ncc(a, 0, a, 0, 400)).toBeCloseTo(1, 6);
    expect(ncc(a, 0, b, 0, 400)).toBeCloseTo(-1, 6);
  });
  test('is 0 for silence', () => {
    expect(ncc(new Float32Array(10), 0, new Float32Array(10), 0, 10)).toBe(0);
  });
});

describe('buildLoopCycle', () => {
  test('cycle length is exactly end - start', () => {
    const { length, cycle } = buildLoopCycle([ramp(1000)], 100, 500, 50);
    expect(length).toBe(400);
    expect(cycle[0]).toHaveLength(400);
  });

  test('copies the middle untouched', () => {
    const { cycle, half } = buildLoopCycle([ramp(1000)], 100, 500, 50);
    expect(half).toBe(25);
    expect(cycle[0][25]).toBe(125);
    expect(cycle[0][374]).toBe(474);
  });

  test('blend straddles the seam: past the end at the start, before the start at the end', () => {
    const { cycle } = buildLoopCycle([ramp(1000)], 100, 500, 50);
    // Where the blend begins (25 before the loop point) it is still the song (≈475).
    expect(cycle[0][375]).toBeGreaterThan(450);
    // Right at the loop point it is a half/half mix of end (500) and start (100).
    expect(cycle[0][0]).toBeCloseTo(300, -1);
    // Where the blend ends (25 after) it is the start again (≈124).
    expect(cycle[0][24]).toBeLessThan(150);
  });

  test('a constant signal stays exactly constant through the seam', () => {
    const flat = new Float32Array(1000).fill(0.5);
    const { cycle } = buildLoopCycle([flat], 200, 800, 200);
    for (const v of cycle[0]) expect(v).toBeCloseTo(0.5, 5);
  });

  test('reports the seam correlation', () => {
    const periodic = sine(8000, 50, 8000);
    expect(buildLoopCycle([periodic], 800, 800 + 1600, 400).correlation).toBeCloseTo(1, 3);
    expect(seamCorrelation(periodic, 800, 800 + 1680, 200)).toBeLessThan(-0.9);
  });

  test('handles every channel and does not change the input', () => {
    const left = ramp(200);
    const right = ramp(200).map((v) => -v);
    const copy = left.slice();
    const { cycle } = buildLoopCycle([left, right], 20, 120, 10);
    expect(cycle).toHaveLength(2);
    expect(cycle[1][50]).toBe(-70);
    expect(left).toEqual(copy);
  });

  test('a zero fade is a hard cut', () => {
    const { cycle, half } = buildLoopCycle([ramp(100)], 10, 50, 0);
    expect(half).toBe(0);
    expect(cycle[0][0]).toBe(10);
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

describe('DJ bass swap', () => {
  const RATE = 8000;
  // 50 Hz bass; the loop is half a cycle out of phase, the worst case.
  const bass = sine(RATE * 2, 50, RATE);
  const start = 4000;
  const end = start + 1600 + 80;
  const fade = 800;

  const seamRms = (style) => {
    const { cycle, half } = buildLoopCycle([bass], start, end, fade, { style, sampleRate: RATE });
    const seam = Float32Array.from([...cycle[0].subarray(cycle[0].length - half), ...cycle[0].subarray(0, half)]);
    return rms(seam);
  };

  test('keeps the bass at full level when the phases fight', () => {
    expect(seamRms('dj')).toBeGreaterThan(0.6);
  });

  test('beats the plain crossfade, which cancels the bass out', () => {
    expect(seamRms('dj')).toBeGreaterThan(seamRms('smooth') * 1.4);
  });

  test('stays seamless at the edges of the blend', () => {
    const { cycle, half } = buildLoopCycle([bass], start, end, fade, { style: 'dj', sampleRate: RATE });
    expect(cycle[0][half]).toBeCloseTo(bass[start + half], 5);
    expect(cycle[0][half - 1]).toBeCloseTo(bass[start + half - 1], 2);
  });
});

describe('createLoopReader', () => {
  test('plays the clean start first, then repeats the cycle', () => {
    const read = createLoopReader([ramp(1000)], 100, 200, 10, 500, 0);
    expect(read(0, 0)).toBe(100);
    expect(read(0, 4)).toBe(104);
    expect(read(0, 50)).toBe(150);
    // Cycle is 100 long, so frame 150 is cycle index 50 again.
    expect(read(0, 150)).toBe(150);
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
  test('divides export length by loop length', () => {
    expect(countPlays(0, 100, 1000)).toBe(10);
  });
});

describe('snapToZeroCrossing', () => {
  test('moves to the nearest rising crossing', () => {
    const wave = Float32Array.from([-1, -1, -1, 1, 1, 1, -1, -1, 1, 1]);
    expect(snapToZeroCrossing(wave, 4)).toBe(3);
    expect(snapToZeroCrossing(wave, 7)).toBe(8);
  });

  test('stays put when nothing is nearby', () => {
    expect(snapToZeroCrossing(new Float32Array(100), 50, 10)).toBe(50);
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
