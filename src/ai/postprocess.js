// Port of Beat This!'s "minimal" postprocessor: a frame is a beat if it is the
// highest logit within ±3 frames (±70 ms) and its probability is over 50%
// (logit > 0). Neighbouring peaks are merged, and every downbeat is moved
// onto the nearest beat.

export const FPS = 50;
const POOL_RADIUS = 3;

function peakFrames(logits) {
  const peaks = [];
  for (let i = 0; i < logits.length; i++) {
    const v = logits[i];
    if (!(v > 0)) continue;
    let isMax = true;
    for (let j = Math.max(0, i - POOL_RADIUS); j <= Math.min(logits.length - 1, i + POOL_RADIUS); j++) {
      if (logits[j] > v) {
        isMax = false;
        break;
      }
    }
    if (isMax) peaks.push(i);
  }
  return peaks;
}

/** Merge runs of peaks no more than `width` frames apart into their running mean. */
export function deduplicatePeaks(peaks, width = 1) {
  if (peaks.length === 0) return [];
  const result = [];
  let mean = peaks[0];
  let count = 1;
  for (const p of peaks.slice(1)) {
    if (p - mean <= width) {
      count += 1;
      mean += (p - mean) / count;
    } else {
      result.push(mean);
      mean = p;
      count = 1;
    }
  }
  result.push(mean);
  return result;
}

/**
 * @param {Float32Array} beatLogits one value per frame
 * @param {Float32Array} downbeatLogits
 * @returns {{ beats: number[], downbeats: number[] }} times in seconds
 */
export function postprocessMinimal(beatLogits, downbeatLogits, fps = FPS) {
  const beats = deduplicatePeaks(peakFrames(beatLogits)).map((f) => f / fps);
  const rawDownbeats = deduplicatePeaks(peakFrames(downbeatLogits)).map((f) => f / fps);
  const snapped = beats.length
    ? rawDownbeats.map((d) => beats.reduce((best, b) => (Math.abs(b - d) < Math.abs(best - d) ? b : best), beats[0]))
    : rawDownbeats;
  const downbeats = [...new Set(snapped)].sort((a, b) => a - b);
  return { beats, downbeats };
}
