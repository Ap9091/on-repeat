// Seamless loop engine. Pure functions: no DOM, no Web Audio.
//
// Model: the loop plays song[start .. end) over and over, so one cycle is
// exactly (end - start) long. The blend is centred on the loop point: for
// `half` samples either side, the song running on past `end` fades out while
// the song running up to `start` fades in.

import { lowBand } from './dsp.js';

export const TRANSITION_STYLES = ['smooth', 'dj'];
export const DJ_CROSSOVER_HZ = 150;
const BASS_SWAP_RAMP_SEC = 0.012;
const ZERO_SEARCH_DEFAULT = 512;

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/**
 * Crossfade gains at position t in [0, 1], adapted to how alike the two
 * sides are. r = 0 (unrelated) gives equal power; r = 1 (identical) gives
 * equal gain. Either way the loudness through the seam stays constant.
 */
export function crossfadeGains(t, correlation = 0) {
  const x = clamp01(t);
  const c = Math.cos((x * Math.PI) / 2);
  const s = Math.sin((x * Math.PI) / 2);
  const k = 1 / Math.sqrt(1 + 2 * clamp01(correlation) * c * s);
  return { fadeOut: c * k, fadeIn: s * k };
}

/** Half the blend, limited by the song edges and by half the loop. */
export function clampHalf(start, end, songLength, fade) {
  const wanted = Math.floor(Math.max(0, fade) / 2);
  return Math.max(0, Math.min(wanted, start, songLength - end, Math.floor((end - start) / 2)));
}

/** Normalised cross-correlation of two windows, in [-1, 1]; 0 for silence. */
export function ncc(a, aOffset, b, bOffset, n) {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[aOffset + i];
    const y = b[bOffset + i];
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  const denom = Math.sqrt(aa * bb);
  return denom > 1e-12 ? ab / denom : 0;
}

/** How alike the audio around the end is to the audio around the start. */
export function seamCorrelation(ch, start, end, half) {
  return half > 0 ? ncc(ch, end - half, ch, start - half, half * 2) : 0;
}

function validateRange(channels, start, end) {
  if (!Array.isArray(channels) || channels.length === 0) {
    throw new Error('Need at least one audio channel');
  }
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    throw new Error('Start and end must be whole sample positions');
  }
  const length = channels[0].length;
  if (start < 0 || end > length || end <= start) {
    throw new Error(`Invalid loop range ${start}–${end} for ${length} samples`);
  }
}

function smoothSeam(ch, start, end, half) {
  const n = half * 2;
  const r = seamCorrelation(ch, start, end, half);
  const seam = new Float32Array(n);
  for (let u = 0; u < n; u++) {
    const { fadeOut, fadeIn } = crossfadeGains((u + 0.5) / n, r);
    seam[u] = ch[end - half + u] * fadeOut + ch[start - half + u] * fadeIn;
  }
  return { seam, correlation: r };
}

/** Outgoing bass level: full until just before the middle, then swapped out. */
function bassOutGain(u, half, ramp) {
  if (u < half - ramp) return 1;
  if (u >= half + ramp) return 0;
  return 1 - (u - (half - ramp) + 0.5) / (2 * ramp);
}

/**
 * DJ-style seam: split both sides at 150 Hz. Highs crossfade; the bass is
 * swapped at the midpoint so two basslines or kicks never play at once.
 */
function djSeam(ch, start, end, half, sampleRate) {
  const n = half * 2;
  const outFrom = end - half;
  const inFrom = start - half;
  const outLow = lowBand(ch, outFrom, n, DJ_CROSSOVER_HZ, sampleRate);
  const inLow = lowBand(ch, inFrom, n, DJ_CROSSOVER_HZ, sampleRate);
  const outHigh = outLow.map((low, u) => ch[outFrom + u] - low);
  const inHigh = inLow.map((low, u) => ch[inFrom + u] - low);
  const r = ncc(outHigh, 0, inHigh, 0, n);
  const ramp = Math.max(1, Math.min(half, Math.round(BASS_SWAP_RAMP_SEC * sampleRate)));

  const seam = new Float32Array(n);
  for (let u = 0; u < n; u++) {
    const { fadeOut, fadeIn } = crossfadeGains((u + 0.5) / n, r);
    const bass = bassOutGain(u, half, ramp);
    seam[u] = outHigh[u] * fadeOut + inHigh[u] * fadeIn + outLow[u] * bass + inLow[u] * (1 - bass);
  }
  return { seam, correlation: r };
}

/**
 * One loop cycle with the seam baked in, ready to play on repeat.
 * @param {Float32Array[]} channels
 * @param {number} start  first sample of the loop
 * @param {number} end    sample where the loop jumps back to start
 * @param {number} fadeRequested blend length in samples
 * @param {{ style?: 'smooth' | 'dj', sampleRate?: number }} [options]
 */
export function buildLoopCycle(channels, start, end, fadeRequested, options = {}) {
  validateRange(channels, start, end);
  const { style = 'smooth', sampleRate = 44100 } = options;
  const length = end - start;
  const half = clampHalf(start, end, channels[0].length, fadeRequested);

  const built = channels.map((ch) => {
    const out = ch.slice(start, end);
    if (half === 0) return { out, correlation: 0 };
    const { seam, correlation } = style === 'dj' ? djSeam(ch, start, end, half, sampleRate) : smoothSeam(ch, start, end, half);
    out.set(seam.subarray(half), 0);
    out.set(seam.subarray(0, half), length - half);
    return { out, correlation };
  });

  return {
    cycle: built.map((b) => b.out),
    half,
    fade: half * 2,
    length,
    correlation: built[0].correlation,
  };
}

const rotate = (data, by) => {
  const out = new Float32Array(data.length);
  out.set(data.subarray(by), 0);
  out.set(data.subarray(0, by), data.length - by);
  return out;
};

/**
 * Everything needed to play the loop: an intro that plays once, then `loop`
 * on repeat.
 *
 * The seam doesn't have to sit at the loop point. With `joinOffset` > 0 the
 * repeating region is shifted later, [start + x, end + x), so the join can
 * land just before a drum hit that masks it. Since the music repeats every
 * (end − start), what you hear is the same; only where the splice sits moves.
 *
 * The intro is the clean song from `start` up to the middle of the first
 * blend; the loop is the cycle rotated to continue seamlessly from there.
 * @returns {{ intro: Float32Array[], loop: Float32Array[], introLength: number,
 *   length: number, half: number, joinOffset: number, correlation: number }}
 */
export function buildLoopPlan(channels, start, end, fadeRequested, options = {}) {
  const { joinOffset: wanted = 0, ...cycleOptions } = options;
  const songLength = channels[0].length;
  const fits = wanted >= 0 && end + wanted + Math.floor(Math.max(0, fadeRequested) / 2) <= songLength;
  const joinOffset = fits ? Math.round(wanted) : 0;

  const { cycle, half, length, correlation } = buildLoopCycle(
    channels,
    start + joinOffset,
    end + joinOffset,
    fadeRequested,
    cycleOptions,
  );
  const introLength = joinOffset + half;
  return {
    intro: channels.map((ch) => ch.slice(start, start + introLength)),
    loop: cycle.map((c) => rotate(c, half)),
    introLength,
    length,
    half,
    joinOffset,
    correlation,
  };
}

/**
 * Sample reader for an export of `totalFrames`: the intro once, then the loop
 * on repeat, then a fade-out over the last `outroFrames`.
 */
export function createLoopReader(channels, start, end, fadeRequested, totalFrames, outroFrames, options = {}) {
  const { intro, loop, introLength, length } = buildLoopPlan(channels, start, end, fadeRequested, options);
  const outro = Math.max(0, Math.min(outroFrames, totalFrames));
  const outroStart = totalFrames - outro;

  return function sampleAt(channel, frame) {
    const raw = frame < introLength ? intro[channel][frame] : loop[channel][(frame - introLength) % length];
    if (outro === 0 || frame < outroStart) return raw;
    return raw * (1 - (frame - outroStart) / outro);
  };
}

/** How many times the loop plays in an export of the given length. */
export function countPlays(start, end, totalFrames) {
  return totalFrames / (end - start);
}

/** Nudge a sample index to the nearest rising zero crossing, if one is close. */
export function snapToZeroCrossing(ch, index, radius = ZERO_SEARCH_DEFAULT) {
  const isRising = (i) => i > 0 && i < ch.length && ch[i - 1] <= 0 && ch[i] > 0;
  for (let d = 0; d <= radius; d++) {
    if (isRising(index - d)) return index - d;
    if (isRising(index + d)) return index + d;
  }
  return index;
}

/** Min/max peaks per column for drawing a waveform `width` columns wide. */
export function computePeaks(ch, width) {
  const columns = Math.max(1, Math.floor(width));
  const step = ch.length / columns;
  const min = new Float32Array(columns);
  const max = new Float32Array(columns);
  for (let x = 0; x < columns; x++) {
    const from = Math.floor(x * step);
    const to = Math.max(from + 1, Math.floor((x + 1) * step));
    let lo = 0;
    let hi = 0;
    for (let i = from; i < to && i < ch.length; i++) {
      if (ch[i] < lo) lo = ch[i];
      if (ch[i] > hi) hi = ch[i];
    }
    min[x] = lo;
    max[x] = hi;
  }
  return { min, max };
}
