// 16-bit PCM WAV encoder. Pulls samples through a callback so a long export
// never needs a second full-size float copy in memory.

const HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;
const INT16_MAX = 0x7fff;
const INT16_MIN = 0x8000;

export function wavByteLength(numChannels, frames) {
  return HEADER_BYTES + frames * numChannels * BYTES_PER_SAMPLE;
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function writeHeader(view, numChannels, sampleRate, dataBytes) {
  const blockAlign = numChannels * BYTES_PER_SAMPLE;
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BYTES_PER_SAMPLE * 8, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
}

export function floatToInt16(sample) {
  const s = Math.max(-1, Math.min(1, sample));
  return s < 0 ? Math.round(s * INT16_MIN) : Math.round(s * INT16_MAX);
}

/** Encode `frames` frames, reading each sample from sampleAt(channel, frame). */
export function encodeWavFrom(numChannels, sampleRate, frames, sampleAt) {
  if (numChannels < 1 || sampleRate <= 0 || frames < 0) {
    throw new Error('Invalid WAV parameters');
  }
  const buffer = new ArrayBuffer(wavByteLength(numChannels, frames));
  const view = new DataView(buffer);
  writeHeader(view, numChannels, sampleRate, frames * numChannels * BYTES_PER_SAMPLE);

  let offset = HEADER_BYTES;
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < numChannels; c++) {
      view.setInt16(offset, floatToInt16(sampleAt(c, f)), true);
      offset += BYTES_PER_SAMPLE;
    }
  }
  return buffer;
}

export function encodeWav(channels, sampleRate) {
  return encodeWavFrom(channels.length, sampleRate, channels[0].length, (c, f) => channels[c][f]);
}
