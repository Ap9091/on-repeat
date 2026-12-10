// Small offline DSP toolkit: RBJ biquad low-pass and zero-phase filtering.
// Zero phase matters here: the low band must line up sample-for-sample with
// the original so that (low + high) rebuilds the signal exactly.

const DEFAULT_PAD = 2048;

/** RBJ cookbook low-pass coefficients, normalised so a0 = 1. */
export function lowpassCoefficients(cutoffHz, sampleRate, q = Math.SQRT1_2) {
  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 - cos) / 2 / a0,
    b1: (1 - cos) / a0,
    b2: (1 - cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

/** Run a biquad over the input (direct form I). Returns a new array. */
export function biquad(input, k) {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = k.b0 * x + k.b1 * x1 + k.b2 * x2 - k.a1 * y1 - k.a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

const reversed = (a) => Float32Array.from(a).reverse();

/** Forward-backward (filtfilt) low-pass: no time shift, 24 dB/oct slope. */
export function zeroPhaseLowpass(input, cutoffHz, sampleRate) {
  const k = lowpassCoefficients(cutoffHz, sampleRate);
  return reversed(biquad(reversed(biquad(input, k)), k));
}

/**
 * Low band of ch[from .. from + length), filtered with padding on both sides
 * so the filter has settled by the time it reaches the window.
 */
export function lowBand(ch, from, length, cutoffHz, sampleRate, pad = DEFAULT_PAD) {
  const begin = Math.max(0, from - pad);
  const stop = Math.min(ch.length, from + length + pad);
  const filtered = zeroPhaseLowpass(ch.subarray(begin, stop), cutoffHz, sampleRate);
  return filtered.slice(from - begin, from - begin + length);
}
