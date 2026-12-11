import { createLoopReader, countPlays } from './loop.js';
import { encodeWavFrom, wavByteLength } from './wav.js';

export const OUTRO_SEC = 3;
export const EXPORT_MINUTES = [1, 3, 5, 10, 20];

function toSamples(buffer, selection) {
  const rate = buffer.sampleRate;
  return { rate, start: Math.round(selection.start * rate), end: Math.round(selection.end * rate) };
}

/** Size and play count for the export summary, without rendering anything. */
export function describeExport(buffer, selection, minutes) {
  const { rate, start, end } = toSamples(buffer, selection);
  const frames = Math.round(minutes * 60 * rate);
  return {
    bytes: wavByteLength(buffer.numberOfChannels, frames),
    plays: Math.floor(countPlays(start, end, frames)),
  };
}

/** Render the looped part to a WAV blob of the chosen length. */
export function renderLoopWav(buffer, selection, fadeSec, minutes, style = 'smooth', seam = null) {
  const { rate, start, end: rawEnd } = toSamples(buffer, selection);
  const end = rawEnd + (seam?.endShift ?? 0);
  const frames = Math.round(minutes * 60 * rate);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const sampleAt = createLoopReader(channels, start, end, fadeSec * rate, frames, OUTRO_SEC * rate, {
    style,
    sampleRate: rate,
    joinOffset: seam?.joinOffset ?? 0,
  });
  const wav = encodeWavFrom(channels.length, rate, frames, sampleAt);
  return new Blob([wav], { type: 'audio/wav' });
}
