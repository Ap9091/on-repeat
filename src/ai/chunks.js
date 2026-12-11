// Port of Beat This!'s split_piece / aggregate_prediction. The model was
// trained on 30 s excerpts (1500 frames) and is unreliable within 6 frames of
// an excerpt's edge, so long songs are cut into overlapping chunks and those
// edge frames are thrown away. Where chunks overlap, the earlier chunk wins.

export const CHUNK = 1500;
export const BORDER = 6;
const NO_PREDICTION = -1000;

/** Start frame of each chunk (the first one starts at -BORDER: zero padding). */
export function chunkStarts(frames, chunk = CHUNK, border = BORDER) {
  const step = chunk - 2 * border;
  const starts = [];
  for (let s = -border; s < frames - border; s += step) starts.push(s);
  if (frames > chunk - 2 * border) starts[starts.length - 1] = frames - (chunk - border);
  return starts;
}

/**
 * One chunk of the spectrogram, zero-padded where it runs past the song.
 * @param {{ data: Float32Array, frames: number, bins: number }} spect
 * @returns {{ data: Float32Array, frames: number }}
 */
export function chunkAt(spect, start, chunk = CHUNK, border = BORDER) {
  const { data, frames, bins } = spect;
  const from = Math.max(start, 0);
  const to = Math.min(start + chunk, frames);
  const left = Math.max(0, -start);
  const right = Math.max(0, Math.min(border, start + chunk - frames));
  const length = left + (to - from) + right;
  const out = new Float32Array(length * bins);
  out.set(data.subarray(from * bins, to * bins), left * bins);
  return { data: out, frames: length };
}

/**
 * Stitch per-chunk logits back into one track.
 * @param {{ beat: Float32Array, downbeat: Float32Array }[]} predictions
 * @returns {{ beat: Float32Array, downbeat: Float32Array }}
 */
export function aggregateChunks(predictions, starts, frames, chunk = CHUNK, border = BORDER) {
  const beat = new Float32Array(frames).fill(NO_PREDICTION);
  const downbeat = new Float32Array(frames).fill(NO_PREDICTION);
  // Write later chunks first so earlier ones overwrite them ("keep_first").
  for (let c = predictions.length - 1; c >= 0; c--) {
    const { beat: b, downbeat: d } = predictions[c];
    const kept = b.length - 2 * border;
    for (let j = 0; j < kept; j++) {
      const at = starts[c] + border + j;
      if (at < 0 || at >= frames || at >= starts[c] + chunk - border) continue;
      beat[at] = b[border + j];
      downbeat[at] = d[border + j];
    }
  }
  return { beat, downbeat };
}
