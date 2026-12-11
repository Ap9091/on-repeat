// Seam planner: where exactly the loop joins, decided per loop.
//
// 1. Phase lock. Within ±6 ms, nudge the loop end so the audio either side of
//    the join lines up sample for sample (normalised cross-correlation over a
//    50 ms window centred on the join). That removes the phasing and doubled
//    transients a few-ms mismatch causes inside a blend. In DJ mode the bass
//    is swapped rather than mixed, so only the sound above 150 Hz is matched.
//
// 2. Hide the seam under a hit. A loud transient masks what happens just
//    before it (backward masking) and right after it. So we look for the
//    strongest drum hit within a beat after the start and move the join to
//    10 ms before it, as long as the match stays as good. The loop still
//    repeats every (end − start); only the splice point moves.

import { ncc } from './loop.js';
import { lowBand } from './dsp.js';
import { onsetEnvelope } from './bpm.js';

export const MICRO_ALIGN_SEC = 0.006;
export const PRE_HIT_SEC = 0.01;
const ALIGN_WINDOW_SEC = 0.05;
const MAX_JOIN_SHIFT_SEC = 0.6;
const HIT_SEARCH_PAD_SEC = 0.1;
const MAX_CANDIDATES = 4;
const MASK_BONUS = 0.15; // how much a strong hit is worth, in correlation points
const MAX_CORRELATION_LOSS = 0.05; // never trade away more match than this
const DJ_MATCH_HZ = 150;
const PEAK_RADIUS = 2;

/** The part of the signal we match on: everything (smooth) or highs only (DJ). */
function matchSignal(mono, from, length, style, sampleRate) {
  if (style !== 'dj') return mono.slice(from, from + length);
  const low = lowBand(mono, from, length, DJ_MATCH_HZ, sampleRate);
  return low.map((v, i) => mono[from + i] - v);
}

/**
 * Best end shift (samples, within ±6 ms) and the resulting correlation for a
 * join at start ↔ end. Ties keep the end where it is.
 */
export function phaseLock(mono, sampleRate, start, end, style) {
  const half = Math.round((ALIGN_WINDOW_SEC * sampleRate) / 2);
  const reach = Math.round(MICRO_ALIGN_SEC * sampleRate);
  const before = Math.min(half, start, end - reach);
  const width = before + half;
  if (before < 0 || end + reach + half > mono.length) return { shift: 0, correlation: 0 };

  const ref = matchSignal(mono, start - before, width, style, sampleRate);
  const region = matchSignal(mono, end - reach - before, width + 2 * reach, style, sampleRate);
  let best = { shift: 0, correlation: ncc(ref, 0, region, reach, width) };
  for (let d = -reach; d <= reach; d++) {
    const correlation = ncc(ref, 0, region, d + reach, width);
    if (correlation > best.correlation + 1e-9) best = { shift: d, correlation };
  }
  return best;
}

/**
 * Drum hits in (start, start + maxShift], strongest first, with strength
 * relative to the loudest hit in the area.
 * @returns {{ offset: number, time: number, strength: number }[]} offset in samples from start
 */
export function hitCandidates(mono, sampleRate, start, maxShiftSec) {
  const pad = Math.round(HIT_SEARCH_PAD_SEC * sampleRate);
  const from = Math.max(0, start - pad);
  const to = Math.min(mono.length, start + Math.round(maxShiftSec * sampleRate) + pad);
  const { values, hopSec } = onsetEnvelope(mono.subarray(from, to), sampleRate, Infinity);
  const loudest = Math.max(...values, 1e-9);
  const isPeak = (f) =>
    values[f] > 0 && values.slice(Math.max(0, f - PEAK_RADIUS), f + PEAK_RADIUS + 1).every((v) => v <= values[f]);

  return Array.from(values.keys())
    .filter(isPeak)
    .map((f) => {
      const time = from / sampleRate + f * hopSec;
      return { time, offset: Math.round((time - PRE_HIT_SEC) * sampleRate) - start, strength: values[f] / loudest };
    })
    .filter((c) => c.offset > 0 && c.offset <= maxShiftSec * sampleRate)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, MAX_CANDIDATES);
}

/**
 * Decide the join for a loop.
 * @param {Float32Array} mono
 * @param {number} sampleRate
 * @param {number} start loop start (samples)
 * @param {number} end loop end (samples)
 * @param {{ style?: 'smooth' | 'dj', grid?: { period: number } | null, hideSeam?: boolean }} [options]
 * @returns {{ endShift: number, joinOffset: number, correlation: number, onHit: boolean, hitTime: number | null }}
 *   endShift and joinOffset in samples; hitTime in seconds
 */
export function planSeam(mono, sampleRate, start, end, { style = 'smooth', grid = null, hideSeam = true } = {}) {
  const atLoopPoint = phaseLock(mono, sampleRate, start, end, style);
  const plain = { endShift: atLoopPoint.shift, joinOffset: 0, correlation: atLoopPoint.correlation, onHit: false, hitTime: null };
  if (!hideSeam) return plain;

  const maxShiftSec = Math.min(MAX_JOIN_SHIFT_SEC, grid ? grid.period : MAX_JOIN_SHIFT_SEC);
  const best = hitCandidates(mono, sampleRate, start, maxShiftSec).reduce(
    (winner, hit) => {
      const locked = phaseLock(mono, sampleRate, start + hit.offset, end + hit.offset, style);
      if (locked.correlation < atLoopPoint.correlation - MAX_CORRELATION_LOSS) return winner;
      const score = locked.correlation + MASK_BONUS * hit.strength;
      if (score <= winner.score) return winner;
      return {
        score,
        seam: { endShift: locked.shift, joinOffset: hit.offset, correlation: locked.correlation, onHit: true, hitTime: hit.time },
      };
    },
    { score: atLoopPoint.correlation, seam: plain },
  );
  return best.seam;
}
