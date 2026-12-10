// Auto-find the perfect loop point.
//
// A loop sounds seamless when the audio around its end is the same as the
// audio around its start, so the jump back is inaudible. We keep the start
// fixed and slide the end around, scoring each position with normalised
// cross-correlation (NCC) between a window centred on the start and one
// centred on the candidate end.
//
// The score ignores everything below 150 Hz: drums and texture decide the
// timing, and the bass is handled by the DJ bass swap. Matching on the bass
// wave would happily trade rhythm for bass phase, which sounds like a stumble.
//
// Two passes for speed: a coarse search on a 4 kHz box-filtered copy, then a
// sample-exact search around the coarse winner.

import { ncc } from './loop.js';
import { lowBand } from './dsp.js';

const COARSE_RATE = 4000;
const DEFAULT_WINDOW_SEC = 0.2;
const DEFAULT_SEARCH_SEC = 0.35;
const GRID_SEARCH_SEC = 0.02; // with a grid, only correct timing, never change the length
const MATCH_HIGHPASS_HZ = 150;
const MIN_LOOP_SEC = 0.25;
const MIN_WINDOW_SAMPLES = 16;
const BEATS_PER_BAR = 4;

/** The comparison window around a seam: where it starts and how long it is. */
function seamWindow(start, sampleRate, windowSec) {
  const half = Math.round((windowSec * sampleRate) / 2);
  const before = Math.min(half, start);
  return { offset: -before, size: before + half };
}

/** src[from .. from + length) with the lows (< 150 Hz) removed, zero phase. */
function highpassed(src, from, length, sampleRate) {
  const low = lowBand(src, from, length, MATCH_HIGHPASS_HZ, sampleRate);
  return low.map((v, i) => src[from + i] - v);
}

/** Box-filter and decimate src[from .. from + count) by `factor`. */
function decimate(src, from, count, factor) {
  return Float32Array.from({ length: Math.floor(count / factor) }, (_, i) => {
    let sum = 0;
    for (let j = 0; j < factor; j++) sum += src[from + i * factor + j];
    return sum / factor;
  });
}

/**
 * How seamless the loop start → end is, from -1 to 1 (1 = identical audio).
 * @param {Float32Array} mono
 */
export function seamMatch(mono, sampleRate, start, end, windowSec = DEFAULT_WINDOW_SEC) {
  const { offset, size } = seamWindow(start, sampleRate, windowSec);
  const fits = Math.min(size, mono.length - (end + offset));
  if (fits < MIN_WINDOW_SAMPLES) return 0;
  const a = highpassed(mono, start + offset, fits, sampleRate);
  const b = highpassed(mono, end + offset, fits, sampleRate);
  return ncc(a, 0, b, 0, fits);
}

/** Index in `region` whose window best matches `ref`, on decimated copies. */
function coarseBest(ref, region, factor) {
  const refD = decimate(ref, 0, ref.length, factor);
  const regionD = decimate(region, 0, region.length, factor);
  let best = { index: 0, score: -Infinity };
  for (let c = 0; c + refD.length <= regionD.length; c++) {
    const score = ncc(refD, 0, regionD, c, refD.length);
    if (score > best.score) best = { index: c, score };
  }
  return best.index * factor;
}

/**
 * Slide the end within ±searchSec to the most seamless position.
 * Never returns a worse loop than the one it was given.
 * @returns {{ end: number, score: number, shiftSec: number }} end in samples
 */
export function findBestLoopEnd(mono, sampleRate, start, end, options = {}) {
  const searchSec = options.searchSec ?? DEFAULT_SEARCH_SEC;
  const { offset, size } = seamWindow(start, sampleRate, options.windowSec ?? DEFAULT_WINDOW_SEC);
  const search = Math.round(searchSec * sampleRate);
  const lo = Math.max(start + Math.round(MIN_LOOP_SEC * sampleRate), end - search);
  const hi = Math.min(end + search, mono.length - (offset + size));
  if (hi <= lo || size < MIN_WINDOW_SAMPLES) {
    return { end, score: seamMatch(mono, sampleRate, start, end, options.windowSec), shiftSec: 0 };
  }

  const ref = highpassed(mono, start + offset, size, sampleRate);
  const region = highpassed(mono, lo + offset, hi - lo + size, sampleRate);
  const scoreAt = (m) => ncc(ref, 0, region, m - lo, size);
  const fallback = {
    end,
    score: end >= lo && end <= hi ? scoreAt(end) : seamMatch(mono, sampleRate, start, end, options.windowSec),
    shiftSec: 0,
  };

  const factor = Math.max(1, Math.round(sampleRate / COARSE_RATE));
  const center = lo + coarseBest(ref, region, factor);
  let best = { end: center, score: -Infinity };
  for (let m = Math.max(lo, center - 2 * factor); m <= Math.min(hi, center + 2 * factor); m++) {
    const score = scoreAt(m);
    if (score > best.score) best = { end: m, score };
  }
  if (best.score <= fallback.score) return fallback;
  return { end: best.end, score: best.score, shiftSec: (best.end - end) / sampleRate };
}

/**
 * The full auto-find: with a beat grid, first round the loop to whole bars so
 * it stays in time, then fine-tune within ±20 ms to correct any grid error.
 * Without a grid, search ±0.35 s around the rough end.
 */
export function autoLoopEnd(mono, sampleRate, start, end, grid) {
  if (!grid) return findBestLoopEnd(mono, sampleRate, start, end);
  const bar = Math.round(grid.period * BEATS_PER_BAR * sampleRate);
  const fitBars = Math.floor((mono.length - 1 - start) / bar);
  const bars = Math.max(1, Math.min(fitBars, Math.round((end - start) / bar)));
  const target = start + bars * bar;
  const result = findBestLoopEnd(mono, sampleRate, start, target, { searchSec: GRID_SEARCH_SEC });
  return { ...result, shiftSec: (result.end - end) / sampleRate };
}
