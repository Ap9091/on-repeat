// Tempo detection: onset-strength envelope + autocorrelation.
// Pure functions, no Web Audio, so it runs in tests and could move to a worker.

const HOP_SEC = 0.005;
const MAX_ANALYSIS_SEC = 60;
const MIN_ANALYSIS_SEC = 4;
const SEARCH_MIN_BPM = 55;
const SEARCH_MAX_BPM = 200;
const FOLD_MIN_BPM = 80;
const FOLD_MAX_BPM = 160;

/**
 * How sharply loudness rises over time (spectral-flux-style onset strength,
 * computed on energy for speed). One value per 5 ms hop.
 * @returns {{ values: Float32Array, hopSec: number }}
 */
export function onsetEnvelope(channel, sampleRate) {
  const hop = Math.max(1, Math.round(sampleRate * HOP_SEC));
  const usable = Math.min(channel.length, Math.round(MAX_ANALYSIS_SEC * sampleRate));
  const frames = Math.floor(usable / hop);
  const energy = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * hop, end = i + hop; i < end; i++) sum += channel[i] * channel[i];
    energy[f] = Math.log1p(1000 * (sum / hop));
  }
  const values = new Float32Array(frames);
  for (let f = 1; f < frames; f++) values[f] = Math.max(0, energy[f] - energy[f - 1]);
  return { values, hopSec: hop / sampleRate };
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
  while (out >= FOLD_MAX_BPM + 20) out /= 2;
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
  const { values, hopSec } = onsetEnvelope(channel, sampleRate);
  if (!values.some((v) => v > 0)) return null;

  const minLag = Math.floor(60 / SEARCH_MAX_BPM / hopSec);
  const maxLag = Math.ceil(60 / SEARCH_MIN_BPM / hopSec);
  const scores = new Float32Array(maxLag + 2);
  let best = -1;
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    scores[lag] = autocorrelation(values, lag);
    if (lag >= minLag && lag <= maxLag && (best < 0 || scores[lag] > scores[best])) best = lag;
  }
  if (scores[best] <= 0) return null;

  const lag = best + parabolicPeak(scores[best - 1], scores[best], scores[best + 1]);
  return Math.round(foldIntoRange(60 / (lag * hopSec)) * 10) / 10;
}

/** How many beats fit in a span of seconds at a tempo. */
export function beatsIn(seconds, bpm) {
  return bpm ? (seconds * bpm) / 60 : null;
}
