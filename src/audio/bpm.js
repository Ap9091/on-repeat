// Tempo detection: multi-band onset envelope + autocorrelation with a tempo prior.
// Pure functions, no Web Audio, so it runs in tests and could move to a worker.

const HOP_SEC = 0.005;
const WINDOW_HOPS = 8; // 40 ms energy window: long enough to smooth out bass ripple
const LOW_BAND_HZ = 150;
const HIGH_BAND_HZ = 3000;
const ENERGY_FLOOR = 1e-3;
const MAX_ANALYSIS_SEC = 60;
const MIN_ANALYSIS_SEC = 4;
const SEARCH_MIN_BPM = 55;
const SEARCH_MAX_BPM = 200;
const FOLD_MIN_BPM = 70;
const FOLD_MAX_BPM = 180;
const PRIOR_CENTER_BPM = 110;
const PRIOR_OCTAVES = 1;

const onePole = (hz, sampleRate) => 1 - Math.exp((-2 * Math.PI * hz) / sampleRate);

/** Energy per hop in three bands: lows (kick, bass), highs (snare, hats), full. */
function bandEnergies(channel, sampleRate, frames, hop) {
  const bands = [new Float32Array(frames), new Float32Array(frames), new Float32Array(frames)];
  const aLow = onePole(LOW_BAND_HZ, sampleRate);
  const aHigh = onePole(HIGH_BAND_HZ, sampleRate);
  let low1 = 0;
  let low2 = 0;
  let mid = 0;
  for (let f = 0; f < frames; f++) {
    let sumLow = 0;
    let sumHigh = 0;
    let sumFull = 0;
    for (let i = f * hop, end = i + hop; i < end; i++) {
      const x = channel[i];
      low1 += aLow * (x - low1);
      low2 += aLow * (low1 - low2);
      mid += aHigh * (x - mid);
      const high = x - mid;
      sumLow += low2 * low2;
      sumHigh += high * high;
      sumFull += x * x;
    }
    bands[0][f] = sumLow;
    bands[1][f] = sumHigh;
    bands[2][f] = sumFull;
  }
  return bands;
}

/** Sum over a trailing window, so a hit registers on the frame it starts. */
function trailingSum(values, width) {
  let run = 0;
  return values.map((v, i) => {
    run += v - (i >= width ? values[i - width] : 0);
    return run;
  });
}

/** Rectified rise in log energy, scale-free thanks to a per-band floor. */
function logFlux(energy) {
  const mean = energy.reduce((s, v) => s + v, 0) / Math.max(1, energy.length);
  const floor = mean * ENERGY_FLOOR + 1e-12;
  return energy.map((v, i) => (i === 0 ? 0 : Math.max(0, Math.log(v + floor) - Math.log(energy[i - 1] + floor))));
}

/**
 * Onset strength over time: how sharply loudness rises in the low, high and
 * full bands, each measured over a 40 ms window. One value per 5 ms.
 * `low` is the low band alone (kicks), used to find the downbeat.
 * @returns {{ values: Float32Array, low: Float32Array, hopSec: number }}
 */
export function onsetEnvelope(channel, sampleRate, maxSec = MAX_ANALYSIS_SEC) {
  const hop = Math.max(1, Math.round(sampleRate * HOP_SEC));
  const usable = Math.min(channel.length, Math.round(maxSec * sampleRate));
  const frames = Math.floor(usable / hop);
  const fluxes = bandEnergies(channel, sampleRate, frames, hop).map((e) => logFlux(trailingSum(e, WINDOW_HOPS)));
  const values = new Float32Array(frames).map((_, f) => fluxes[0][f] + fluxes[1][f] + fluxes[2][f]);
  return { values, low: fluxes[0], hopSec: hop / sampleRate };
}

/** Gentle preference for common tempos, to avoid half/double-time mistakes. */
function tempoPrior(bpm) {
  return Math.exp(-0.5 * (Math.log2(bpm / PRIOR_CENTER_BPM) / PRIOR_OCTAVES) ** 2);
}

function autocorrelation(values, lag) {
  let sum = 0;
  for (let i = 0; i + lag < values.length; i++) sum += values[i] * values[i + lag];
  return sum / (values.length - lag);
}

/** Refine a peak position using the neighbours on either side. */
function parabolicPeak(prev, peak, next) {
  const denom = prev - 2 * peak + next;
  return denom === 0 ? 0 : (0.5 * (prev - next)) / denom;
}

function foldIntoRange(bpm) {
  let out = bpm;
  while (out < FOLD_MIN_BPM) out *= 2;
  while (out >= FOLD_MAX_BPM) out /= 2;
  return out;
}

/**
 * Estimate the tempo in beats per minute, or null when there is no clear beat.
 * @param {Float32Array} channel
 * @param {number} sampleRate
 * @returns {number | null}
 */
export function estimateBpm(channel, sampleRate) {
  if (channel.length < MIN_ANALYSIS_SEC * sampleRate) return null;
  const envelope = onsetEnvelope(channel, sampleRate);
  const { hopSec } = envelope;
  if (!envelope.values.some((v) => v > 0)) return null;
  const mean = envelope.values.reduce((s, v) => s + v, 0) / envelope.values.length;
  const values = envelope.values.map((v) => v - mean);

  const minLag = Math.floor(60 / SEARCH_MAX_BPM / hopSec);
  const maxLag = Math.ceil(60 / SEARCH_MIN_BPM / hopSec);
  const scores = new Float32Array(maxLag + 2);
  let best = -1;
  let bestWeighted = -Infinity;
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    scores[lag] = autocorrelation(values, lag);
    const weighted = scores[lag] * tempoPrior(60 / (lag * hopSec));
    if (lag >= minLag && lag <= maxLag && weighted > bestWeighted) {
      best = lag;
      bestWeighted = weighted;
    }
  }
  if (scores[best] <= 0) return null;

  const lag = best + parabolicPeak(scores[best - 1], scores[best], scores[best + 1]);
  return Math.round(foldIntoRange(60 / (lag * hopSec)) * 10) / 10;
}

/** How many beats fit in a span of seconds at a tempo. */
export function beatsIn(seconds, bpm) {
  return bpm ? (seconds * bpm) / 60 : null;
}
