// Raw PCM helpers for the lossless recorder. Pure functions; inputs are never changed.

const DEFAULT_GATE_DB = -50;
const DEFAULT_PAD_SEC = 0.05;

/**
 * Join captured blocks into one array per channel. A mono block is copied
 * into every channel.
 * @param {Float32Array[][]} chunks blocks, each an array of channel data
 * @param {number} channelCount
 * @returns {Float32Array[]}
 */
export function concatChunks(chunks, channelCount) {
  const frames = chunks.reduce((n, block) => n + block[0].length, 0);
  return Array.from({ length: channelCount }, (_, ch) => {
    const out = new Float32Array(frames);
    let at = 0;
    for (const block of chunks) {
      out.set(block[Math.min(ch, block.length - 1)], at);
      at += block[0].length;
    }
    return out;
  });
}

/** Loudest absolute sample across all channels (0–1 for normal audio). */
export function peakLevel(channels) {
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}

/**
 * Cut the silence before the music starts and after it stops, keeping a
 * short pad so the first transient isn't clipped.
 * @returns {{ channels: Float32Array[], startSec: number, trimmedSec: number }}
 */
export function trimSilence(channels, sampleRate, { thresholdDb = DEFAULT_GATE_DB, padSec = DEFAULT_PAD_SEC } = {}) {
  const length = channels[0]?.length ?? 0;
  const gate = 10 ** (thresholdDb / 20);
  const loud = (i) => channels.some((ch) => Math.abs(ch[i]) > gate);

  let first = 0;
  while (first < length && !loud(first)) first++;
  if (first === length) {
    return { channels: channels.map(() => new Float32Array(0)), startSec: 0, trimmedSec: length / sampleRate };
  }
  let last = length - 1;
  while (last > first && !loud(last)) last--;

  const pad = Math.round(padSec * sampleRate);
  const from = Math.max(0, first - pad);
  const to = Math.min(length, last + 1 + pad);
  return {
    channels: channels.map((ch) => ch.slice(from, to)),
    startSec: from / sampleRate,
    trimmedSec: (length - (to - from)) / sampleRate,
  };
}
