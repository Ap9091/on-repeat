// Synthetic "real" track for tests and the benchmark: kick on 1 and 3, snare
// on 2 and 4, eighth-note hats, a bassline that changes every bar, and a short
// silent lead-in so the first beat is not at 0.
//
// It is built like a drum machine: each hit is rendered once and placed at a
// whole-sample position, and the bass note restarts at every bar. So anything
// that repeats in the music repeats sample-for-sample in the audio, the way a
// produced track does. (Computing each sample from the time instead makes the
// hits slip by a sample here and there through floating-point rounding.)

export function drumTrack({ bpm = 100, seconds = 30, lead = 0.37, rate = 11025 } = {}) {
  const length = Math.round(seconds * rate);
  const beat = 60 / bpm;
  const bassNotes = [55, 55, 65.4, 49];
  let seed = 3;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const noise = Float32Array.from({ length: rate }, rand);

  const beatSamples = Math.round(beat * rate);
  const kick = Float32Array.from({ length: beatSamples }, (_, n) => {
    const t = n / rate;
    return Math.sin(2 * Math.PI * (50 + 80 * Math.exp(-t * 30)) * t) * Math.exp(-t * 9) * 0.9;
  });
  const snare = Float32Array.from({ length: beatSamples }, (_, n) => noise[n % rate] * Math.exp(-(n / rate) * 22) * 0.45);
  const hat = Float32Array.from({ length: Math.round((beat / 2) * rate) }, (_, n) => noise[(n + 5000) % rate] * Math.exp(-(n / rate) * 90) * 0.12);

  /** First sample of beat k (or of the k-th eighth note when per = 2). */
  const at = (k, per = 1) => Math.round((lead + (k * beat) / per) * rate);
  const data = new Float32Array(length);
  const place = (sound, start) => {
    for (let n = 0; n < sound.length && start + n < length; n++) data[start + n] += sound[n];
  };

  for (let k = 0; at(k) < length; k++) place(k % 2 === 0 ? kick : snare, at(k));
  for (let k = 0; at(k, 2) < length; k++) place(hat, at(k, 2));
  for (let bar = 0; at(4 * bar) < length; bar++) {
    const start = at(4 * bar);
    const end = Math.min(length, at(4 * bar + 4));
    const freq = bassNotes[bar % 4];
    for (let i = start; i < end; i++) {
      const beatStart = at(4 * bar + Math.min(3, Math.floor((i - start) / beatSamples)));
      const inBeat = Math.max(0, i - beatStart) / rate;
      data[i] += 0.35 * Math.sin((2 * Math.PI * freq * (i - start)) / rate) * (0.6 + 0.4 * Math.exp(-inBeat * 4));
    }
  }
  return data.map((v) => v * 0.7);
}
