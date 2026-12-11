import { describe, test, expect } from 'vitest';
import { detectBeatGrid, snapToGrid, gridLines } from '../src/audio/beatgrid.js';
import { snapSelection, nudgeStep, clampSelection } from '../src/selection.js';

const RATE = 11025;

/**
 * Click track with the first beat at `offset` seconds and an accented beat
 * (the "one" of each bar) every 4 beats starting at beat `downbeat`.
 */
function clickTrack({ bpm, seconds, offset = 0, downbeat = 0 }) {
  const data = new Float32Array(Math.round(seconds * RATE));
  const period = 60 / bpm;
  for (let beat = 0; offset + beat * period < seconds; beat++) {
    const at = Math.round((offset + beat * period) * RATE);
    const level = beat % 4 === downbeat ? 1 : 0.35;
    for (let i = 0; i < 400 && at + i < data.length; i++) {
      data[at + i] = level * Math.sin(i * 0.3) * Math.exp(-i / 60);
    }
  }
  return data;
}

describe('detectBeatGrid', () => {
  const grid = detectBeatGrid(clickTrack({ bpm: 120, seconds: 30, offset: 0.123, downbeat: 2 }), RATE, 119.6);

  test('refines the tempo', () => {
    expect(grid.bpm).toBeCloseTo(120, 1);
    expect(grid.period).toBeCloseTo(0.5, 3);
  });

  test('finds where the beats fall', () => {
    expect(Math.abs(grid.offset - 0.123)).toBeLessThan(0.008);
  });

  test('finds the downbeat (the one of each bar)', () => {
    expect(Math.abs(grid.barOffset - 1.123)).toBeLessThan(0.008);
  });

  test('is confident on a clean beat', () => {
    expect(grid.confidence).toBeGreaterThan(0.5);
  });

  test('returns null without a tempo or without sound', () => {
    expect(detectBeatGrid(clickTrack({ bpm: 120, seconds: 10 }), RATE, null)).toBeNull();
    expect(detectBeatGrid(new Float32Array(RATE * 10), RATE, 120)).toBeNull();
  });
});

describe('snapToGrid', () => {
  test('rounds to the nearest grid line', () => {
    expect(snapToGrid(1.26, 0.1, 0.5)).toBeCloseTo(1.1);
    expect(snapToGrid(1.36, 0.1, 0.5)).toBeCloseTo(1.6);
  });
});

describe('gridLines', () => {
  const grid = { period: 0.5, offset: 0.1, barOffset: 0.6 };

  test('lists beats in range and marks bar starts', () => {
    const lines = gridLines(grid, 0, 2.2);
    expect(lines.map((l) => +l.t.toFixed(2))).toEqual([0.1, 0.6, 1.1, 1.6, 2.1]);
    expect(lines.filter((l) => l.bar).map((l) => +l.t.toFixed(2))).toEqual([0.6]);
  });

  test('numbers bars from 1', () => {
    const bars = gridLines(grid, 0, 5).filter((l) => l.bar);
    expect(bars.map((b) => b.barNumber)).toEqual([1, 2, 3]);
  });
});

describe('snapSelection', () => {
  const grid = { period: 0.5, offset: 0.1, barOffset: 0.6 };
  const opts = (mode) => ({ mode, grid, duration: 30 });

  test('snaps to whole bars', () => {
    const sel = snapSelection({ start: 0.7, end: 4.4 }, opts('bar'));
    expect(sel.start).toBeCloseTo(0.6);
    expect(sel.end).toBeCloseTo(4.6);
  });

  test('snaps to whole beats', () => {
    const sel = snapSelection({ start: 0.7, end: 1.9 }, opts('beat'));
    expect(sel.start).toBeCloseTo(0.6);
    expect(sel.end).toBeCloseTo(1.6);
  });

  test('keeps at least one unit', () => {
    expect(snapSelection({ start: 0.6, end: 0.7 }, opts('bar')).end).toBeCloseTo(2.6);
  });

  test('never runs past the end of the song', () => {
    const sel = snapSelection({ start: 26.6, end: 31 }, opts('bar'));
    expect(sel.end).toBeLessThanOrEqual(30);
  });

  test('free mode only clamps', () => {
    expect(snapSelection({ start: -1, end: 3.33 }, opts('off'))).toEqual({ start: 0, end: 3.33 });
    expect(snapSelection({ start: 1, end: 2 }, { mode: 'bar', grid: null, duration: 30 })).toEqual({ start: 1, end: 2 });
  });

  test('clampSelection keeps a minimum length', () => {
    expect(clampSelection({ start: 5, end: 5 }, 30).end).toBeCloseTo(5.25);
  });

  test('nudge step follows the snap mode', () => {
    expect(nudgeStep('bar', grid)).toBe(2);
    expect(nudgeStep('beat', grid)).toBe(0.5);
    expect(nudgeStep('off', grid)).toBe(0.05);
  });
});

describe('detectBeatGrid on a full drum track', () => {
  test('locks onto the beats and a kick downbeat', async () => {
    const { drumTrack } = await import('./fixtures.js');
    const grid = detectBeatGrid(drumTrack({ bpm: 100, lead: 0.37 }), RATE, 100.4);
    expect(grid.bpm).toBeCloseTo(100, 0);
    const beatError = Math.abs(((grid.offset - 0.37) % 0.6) + 0.6) % 0.6;
    expect(Math.min(beatError, 0.6 - beatError)).toBeLessThan(0.012);
    // Kicks are on beats 1 and 3, so the bar can start on either kick.
    const barError = Math.abs(((grid.barOffset - 0.37) % 1.2) + 1.2) % 1.2;
    expect(Math.min(barError, 1.2 - barError)).toBeLessThan(0.012);
    expect(grid.confidence).toBeGreaterThan(0.3);
  });
});

describe('downbeat at full sample rate', () => {
  test('puts the one on a kick, not the snare', async () => {
    const { drumTrack } = await import('./fixtures.js');
    const grid = detectBeatGrid(drumTrack({ bpm: 100, lead: 0.37, rate: 44100 }), 44100, 100);
    const barError = Math.abs(((grid.barOffset - 0.37) % 1.2) + 1.2) % 1.2;
    expect(Math.min(barError, 1.2 - barError)).toBeLessThan(0.012);
  });
});

describe('detectBeatGrid with a rough tapped tempo', () => {
  test('a wider search span recovers the exact tempo', async () => {
    const { drumTrack } = await import('./fixtures.js');
    const grid = detectBeatGrid(drumTrack({ bpm: 100 }), RATE, 102.6, { span: 3 });
    expect(grid.bpm).toBeCloseTo(100, 0);
  });
});
