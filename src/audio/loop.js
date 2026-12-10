// Pure audio math for building seamless loops. No DOM, no Web Audio — easy to test.

export const MIN_FADE_SAMPLES = 1;
const ZERO_SEARCH_DEFAULT = 512;

/** Equal-power crossfade gains for position t in [0, 1]. */
export function crossfadeGains(t) {
  const clamped = Math.min(1, Math.max(0, t));
  return {
    fadeOut: Math.cos((clamped * Math.PI) / 2),
    fadeIn: Math.sin((clamped * Math.PI) / 2),
  };
}

function validateRange(channels, start, end) {
  if (!Array.isArray(channels) || channels.length === 0) {
    throw new Error('Need at least one audio channel');
  }
  const length = channels[0].length;
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    throw new Error('Start and end must be whole sample positions');
  }
  if (start < 0 || end > length || end <= start) {
    throw new Error(`Invalid loop range ${start}–${end} for ${length} samples`);
  }
}

/** Clamp a requested fade so it never eats more than half the loop. */
export function clampFade(start, end, fade) {
  const maxFade = Math.floor((end - start) / 2);
  return Math.max(MIN_FADE_SAMPLES, Math.min(Math.round(fade), maxFade));
}

/**
 * One loop cycle with the seam baked in: the first `fade` samples blend the
 * tail of the selection into its head, so playing the cycle on repeat never
 * clicks or drops out. Cycle length is (end - start - fade).
 */
export function buildLoopCycle(channels, start, end, fadeRequested) {
  validateRange(channels, start, end);
  const fade = clampFade(start, end, fadeRequested);
  const length = end - start - fade;
  const tailStart = end - fade;

  const cycle = channels.map((ch) => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      if (i < fade) {
        const { fadeOut, fadeIn } = crossfadeGains((i + 0.5) / fade);
        out[i] = ch[tailStart + i] * fadeOut + ch[start + i] * fadeIn;
      } else {
        out[i] = ch[start + i];
      }
    }
    return out;
  });
  return { cycle, fade, length };
}

/**
 * Returns a sample reader for an export of `totalFrames` frames: starts with
 * the clean (un-blended) head, then repeats the cycle, then fades out at the end.
 */
export function createLoopReader(channels, start, end, fadeRequested, totalFrames, outroFrames) {
  const { cycle, fade, length } = buildLoopCycle(channels, start, end, fadeRequested);
  const outro = Math.max(0, Math.min(outroFrames, totalFrames));
  const outroStart = totalFrames - outro;

  return function sampleAt(channel, frame) {
    const raw = frame < fade ? channels[channel][start + frame] : cycle[channel][frame % length];
    if (frame < outroStart || outro === 0) return raw;
    return raw * (1 - (frame - outroStart) / outro);
  };
}

/** How many times the loop plays in an export of the given length. */
export function countPlays(start, end, fade, totalFrames) {
  const length = end - start - clampFade(start, end, fade);
  return totalFrames / length;
}

/**
 * Nudge a sample index to the nearest rising zero crossing, so cuts land
 * where the wave is quiet. Returns the original index if none is close.
 */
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
