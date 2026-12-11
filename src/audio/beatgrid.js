// Beat grid: from a rough BPM to exact beat and bar positions.
//
// 1. Onset envelope of the whole song (how sharply loudness rises, per 5 ms).
// 2. Comb search: for tempos within ±1 BPM of the estimate and every phase,
//    average the envelope at each predicted beat. The best comb is the grid.
//    Using the whole song pins the tempo to a hundredth of a BPM, so the grid
//    doesn't drift by the end of the track.
// 3. Downbeat: of the four beat positions in a bar, the one with the
//    strongest kick (low-band hits) is "the one".

import { onsetEnvelope } from './bpm.js';

const BPM_SPAN = 1;
const BPM_STEP = 0.02;
const PHASE_REFINE_STEP = 0.25;
const BEATS_PER_BAR = 4;

/** [1, 2, 1] smoothing, twice: soft peaks are easier for the comb to find. */
function smooth(values) {
  const pass = (v) => v.map((x, i) => (v[i - 1] ?? x) * 0.25 + x * 0.5 + (v[i + 1] ?? x) * 0.25);
  return pass(pass(values));
}

function sampleAt(env, x) {
  const i = Math.floor(x);
  if (i < 0 || i >= env.length - 1) return 0;
  const f = x - i;
  return env[i] * (1 - f) + env[i + 1] * f;
}

/** Mean envelope value at phase, phase + period, phase + 2·period, … (in frames). */
function combScore(env, period, phase) {
  let sum = 0;
  let count = 0;
  for (let x = phase; x < env.length; x += period) {
    sum += sampleAt(env, x);
    count++;
  }
  return count ? sum / count : 0;
}

function bestPhase(env, period, from, to, step) {
  let best = { phase: from, score: -Infinity };
  for (let phase = from; phase < to; phase += step) {
    const score = combScore(env, period, phase);
    if (score > best.score) best = { phase, score };
  }
  return best;
}

function findDownbeat(env, period, phase) {
  let best = { index: 0, score: -Infinity };
  for (let index = 0; index < BEATS_PER_BAR; index++) {
    const score = combScore(env, period * BEATS_PER_BAR, phase + index * period);
    if (score > best.score) best = { index, score };
  }
  return best.index;
}

/**
 * @typedef {{ bpm: number, period: number, offset: number, barOffset: number, confidence: number }} BeatGrid
 * period, offset and barOffset are in seconds; offset is in [0, period),
 * barOffset in [0, 4·period). confidence is 0–1.
 */

/**
 * Fit a beat grid to a song.
 * @param {Float32Array} channel mono audio
 * @param {number} sampleRate
 * @param {number | null} bpmEstimate from estimateBpm, or a tapped tempo
 * @param {{ span?: number }} [options] how far (BPM) either side of the estimate to search
 * @returns {BeatGrid | null}
 */
export function detectBeatGrid(channel, sampleRate, bpmEstimate, { span = BPM_SPAN } = {}) {
  if (!bpmEstimate) return null;
  const { values, low, hopSec } = onsetEnvelope(channel, sampleRate, Infinity);
  const env = smooth(values);
  const mean = env.reduce((s, v) => s + v, 0) / Math.max(1, env.length);
  if (mean <= 0) return null;

  let best = null;
  const candidates = Math.round((2 * span) / BPM_STEP);
  for (let i = 0; i <= candidates; i++) {
    const bpm = bpmEstimate - span + i * BPM_STEP;
    const period = 60 / bpm / hopSec;
    const { phase, score } = bestPhase(env, period, 0, period, 1);
    if (!best || score > best.score) best = { bpm, period, phase, score };
  }

  const refined = bestPhase(env, best.period, Math.max(0, best.phase - 1), best.phase + 1, PHASE_REFINE_STEP);
  const downbeat = findDownbeat(smooth(low), best.period, refined.phase);
  const periodSec = best.period * hopSec;
  const offset = (refined.phase * hopSec) % periodSec;
  const barOffset = (offset + downbeat * periodSec) % (periodSec * BEATS_PER_BAR);

  return {
    bpm: Math.round(best.bpm * 100) / 100,
    period: periodSec,
    offset,
    barOffset,
    confidence: Math.max(0, Math.min(1, 1 - mean / refined.score)),
    source: 'dsp',
  };
}

/** Nearest grid line to t, for a grid starting at origin with the given step. */
export function snapToGrid(t, origin, step) {
  return origin + Math.round((t - origin) / step) * step;
}

/**
 * Every beat between from and to (seconds), with bar starts marked and
 * numbered from 1.
 * @returns {{ t: number, bar: boolean, barNumber: number | null }[]}
 */
export function gridLines(grid, from, to) {
  const { period, offset, barOffset } = grid;
  const barLength = period * BEATS_PER_BAR;
  const first = Math.ceil((from - offset) / period - 1e-9);
  const last = Math.floor((to - offset) / period + 1e-9);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
    const t = offset + (first + i) * period;
    const bars = (t - barOffset) / barLength;
    const bar = Math.abs(bars - Math.round(bars)) < 1e-6;
    return { t, bar, barNumber: bar ? Math.round(bars) + 1 : null };
  });
}
