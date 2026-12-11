// Log-mel spectrogram, a line-for-line port of Beat This!'s LogMelSpect
// (torchaudio MelSpectrogram): 22.05 kHz input, 1024-point periodic Hann
// window, hop 441 (50 frames/s), reflect padding (center=True), magnitude
// spectrum scaled by 1/sqrt(n_fft) (normalized="frame_length"), 128 Slaney
// mel bands from 30 Hz to 11 kHz without area normalisation, then
// log1p(1000 · x). Checked against the Python output in the tests.

export const MEL = {
  sampleRate: 22050,
  nFft: 1024,
  hop: 441,
  fMin: 30,
  fMax: 11000,
  nMels: 128,
  logMultiplier: 1000,
};

const F_SP = 200 / 3;
const MIN_LOG_HZ = 1000;
const MIN_LOG_MEL = MIN_LOG_HZ / F_SP;
const LOG_STEP = Math.log(6.4) / 27;

const hzToMel = (hz) => (hz >= MIN_LOG_HZ ? MIN_LOG_MEL + Math.log(hz / MIN_LOG_HZ) / LOG_STEP : hz / F_SP);
const melToHz = (mel) => (mel >= MIN_LOG_MEL ? MIN_LOG_HZ * Math.exp(LOG_STEP * (mel - MIN_LOG_MEL)) : mel * F_SP);

/**
 * Triangular Slaney mel filters, stored sparsely: each band keeps only the
 * FFT bins it actually touches.
 * @returns {{ start: number, weights: Float64Array }[]}
 */
export function melFilterbank({ sampleRate, nFft, fMin, fMax, nMels } = MEL) {
  const nFreqs = nFft / 2 + 1;
  const nyquist = Math.floor(sampleRate / 2); // torchaudio uses sample_rate // 2
  const freqs = Array.from({ length: nFreqs }, (_, i) => (nyquist * i) / (nFreqs - 1));
  const mMin = hzToMel(fMin);
  const mMax = hzToMel(fMax);
  const points = Array.from({ length: nMels + 2 }, (_, i) => melToHz(mMin + ((mMax - mMin) * i) / (nMels + 1)));

  return Array.from({ length: nMels }, (_, m) => {
    const [left, center, right] = [points[m], points[m + 1], points[m + 2]];
    const dense = freqs.map((f) => Math.max(0, Math.min((f - left) / (center - left), (right - f) / (right - center))));
    const start = dense.findIndex((w) => w > 0);
    const end = dense.findLastIndex((w) => w > 0);
    return start < 0 ? { start: 0, weights: new Float64Array(0) } : { start, weights: Float64Array.from(dense.slice(start, end + 1)) };
  });
}

/** In-place iterative radix-2 FFT with precomputed tables. */
function createFft(n) {
  const levels = Math.log2(n);
  const reverse = Uint32Array.from({ length: n }, (_, i) => {
    let r = 0;
    for (let b = 0; b < levels; b++) r = (r << 1) | ((i >> b) & 1);
    return r;
  });
  const cos = Float64Array.from({ length: n / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / n));
  const sin = Float64Array.from({ length: n / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / n));

  return function fft(re, im) {
    for (let i = 0; i < n; i++) {
      const j = reverse[i];
      if (j > i) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k++) {
          const a = start + k;
          const b = a + half;
          const wr = cos[k * step];
          const wi = sin[k * step];
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  };
}

/** Sample from the signal as if reflect-padded by n_fft/2 on both sides. */
function reflected(signal, index) {
  const last = signal.length - 1;
  let i = index < 0 ? -index : index;
  if (i > last) i = 2 * last - i;
  return signal[Math.max(0, Math.min(last, i))];
}

/**
 * @param {Float32Array} signal mono audio at 22.05 kHz
 * @param {(fraction: number) => void} [onProgress]
 * @returns {{ data: Float32Array, frames: number, bins: number }} row-major (frames × 128)
 */
export function logMelSpectrogram(signal, onProgress) {
  const { nFft, hop, nMels, logMultiplier } = MEL;
  const frames = 1 + Math.floor(signal.length / hop);
  const pad = nFft / 2;
  const window = Float64Array.from({ length: nFft }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / nFft));
  const scale = 1 / Math.sqrt(nFft);
  const bank = melFilterbank();
  const fft = createFft(nFft);
  const re = new Float64Array(nFft);
  const im = new Float64Array(nFft);
  const magnitude = new Float64Array(nFft / 2 + 1);
  const data = new Float32Array(frames * nMels);
  const progressEvery = Math.max(1, Math.floor(frames / 20));

  for (let f = 0; f < frames; f++) {
    const origin = f * hop - pad;
    for (let i = 0; i < nFft; i++) {
      re[i] = reflected(signal, origin + i) * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < magnitude.length; b++) magnitude[b] = Math.hypot(re[b], im[b]) * scale;
    for (let m = 0; m < nMels; m++) {
      const { start, weights } = bank[m];
      let sum = 0;
      for (let w = 0; w < weights.length; w++) sum += weights[w] * magnitude[start + w];
      data[f * nMels + m] = Math.log1p(logMultiplier * sum);
    }
    if (onProgress && f % progressEvery === 0) onProgress(f / frames);
  }
  return { data, frames, bins: nMels };
}
