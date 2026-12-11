import { describe, test, expect } from 'vitest';
import { buildLoopPlan, createLoopReader } from '../src/audio/loop.js';
import { planSeam, PRE_HIT_SEC } from '../src/audio/seam.js';
import { drumTrack } from './fixtures.js';

const RATE = 8000;
const PERIOD = 4000;

/** Noise + a 100 Hz tone that repeat exactly every PERIOD samples. */
function periodicSong(periods = 8) {
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const pattern = Float32Array.from({ length: PERIOD }, (_, i) => 0.5 * rand() + 0.5 * Math.sin((2 * Math.PI * 100 * i) / RATE));
  return Float32Array.from({ length: PERIOD * periods }, (_, i) => pattern[i % PERIOD]);
}

/** What a listener hears: the intro once, then the loop forever. */
function play(plan, frames) {
  return Float32Array.from({ length: frames }, (_, n) =>
    n < plan.introLength ? plan.intro[0][n] : plan.loop[0][(n - plan.introLength) % plan.length],
  );
}

describe('buildLoopPlan', () => {
  const song = periodicSong();
  const start = 1000;
  const end = start + 2 * PERIOD;

  test.each([
    ['smooth', 0],
    ['smooth', 700],
    ['dj', 700],
  ])('a perfect loop plays back exactly like the song (%s, seam moved %i)', (style, joinOffset) => {
    const plan = buildLoopPlan([song], start, end, 400, { style, sampleRate: RATE, joinOffset });
    const heard = play(plan, 3 * plan.length);
    const worst = heard.reduce((max, v, n) => Math.max(max, Math.abs(v - song[(start + n) % PERIOD + PERIOD])), 0);
    expect(worst).toBeLessThan(1e-3);
  });

  test('the intro is the clean start, up to the middle of the first blend', () => {
    const plan = buildLoopPlan([song], start, end, 400, { sampleRate: RATE, joinOffset: 700 });
    expect(plan.introLength).toBe(700 + 200);
    expect(plan.intro[0][0]).toBe(song[start]);
    expect(plan.length).toBe(end - start);
  });

  test('a seam that would run off the end of the song stays at the loop point', () => {
    const plan = buildLoopPlan([song], start, song.length - 100, 400, { sampleRate: RATE, joinOffset: 5000 });
    expect(plan.joinOffset).toBe(0);
  });

  test('the export reader follows the same plan', () => {
    const plan = buildLoopPlan([song], start, end, 400, { sampleRate: RATE, joinOffset: 700 });
    const read = createLoopReader([song], start, end, 400, 3 * plan.length, 0, { sampleRate: RATE, joinOffset: 700 });
    const heard = play(plan, 3 * plan.length);
    for (const n of [0, 899, 900, plan.length, 2 * plan.length + 123]) expect(read(0, n)).toBeCloseTo(heard[n], 6);
  });
});

describe('planSeam: phase lock', () => {
  const song = periodicSong();
  const start = 2000;
  const perfect = start + 2 * PERIOD;

  test('pulls an end that is 3 ms late back into phase', () => {
    const seam = planSeam(song, RATE, start, perfect + 24, { hideSeam: false });
    expect(Math.abs(seam.endShift + 24)).toBeLessThanOrEqual(1);
    expect(seam.correlation).toBeGreaterThan(0.99);
  });

  test('leaves a loop that is already in phase alone', () => {
    const seam = planSeam(song, RATE, start, perfect, { hideSeam: false });
    expect(seam.endShift).toBe(0);
    expect(seam.joinOffset).toBe(0);
    expect(seam.onHit).toBe(false);
  });

  test('never moves more than 6 ms', () => {
    const seam = planSeam(song, RATE, start, perfect + 400, { hideSeam: false });
    expect(Math.abs(seam.endShift)).toBeLessThanOrEqual(0.006 * RATE);
  });
});

describe('planSeam: hide the seam under a hit', () => {
  const rate = 11025;
  const song = drumTrack({ bpm: 100, seconds: 20, lead: 0.37, rate });
  // Start 150 ms after a kick: a hi-hat follows at +150 ms, the snare at +450 ms.
  const start = Math.round(2.92 * rate);
  const end = start + Math.round(9.6 * rate); // exactly four bars

  test('moves the seam to just before the strongest nearby hit (the snare)', () => {
    const seam = planSeam(song, rate, start, end, { style: 'dj', hideSeam: true });
    expect(seam.onHit).toBe(true);
    expect(Math.abs(seam.joinOffset / rate - (0.45 - PRE_HIT_SEC))).toBeLessThan(0.012);
    expect(seam.hitTime).toBeCloseTo(3.37, 1);
  });

  test('keeps the seam at the loop point when the option is off', () => {
    const seam = planSeam(song, rate, start, end, { style: 'dj', hideSeam: false });
    expect(seam.joinOffset).toBe(0);
  });

  test('stays within one beat of the start when there is a grid', () => {
    const grid = { period: 0.3, offset: 0.37, barOffset: 0.37 };
    const seam = planSeam(song, rate, start, end, { style: 'dj', hideSeam: true, grid });
    expect(seam.joinOffset / rate).toBeLessThanOrEqual(0.3);
  });
});

describe('planSeam: never trades match quality for masking', () => {
  test('skips a hit that does not repeat cleanly at the loop end', () => {
    const rate = 11025;
    const clean = drumTrack({ bpm: 100, seconds: 20, lead: 0.37, rate });
    const start = Math.round(2.92 * rate);
    const end = start + Math.round(9.6 * rate);
    // Scramble the copy of the snare one loop later (a live drummer, say).
    let seed = 5;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const snareAtEnd = Math.round((3.37 + 9.6) * rate);
    const song = clean.map((v, i) => (Math.abs(i - snareAtEnd) < 0.05 * rate ? rand() * 0.4 : v));

    const seam = planSeam(song, rate, start, end, { style: 'dj', hideSeam: true });
    expect(Math.abs(seam.joinOffset / rate - (0.45 - PRE_HIT_SEC))).toBeGreaterThan(0.05);
  });
});
