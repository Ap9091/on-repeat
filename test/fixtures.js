// Synthetic "real" track for tests: kick on 1 and 3, snare on 2 and 4,
// eighth-note hats, a sustained bassline that changes every bar, and a short
// silent lead-in so the first beat is not at 0.

export function drumTrack({ bpm = 100, seconds = 30, lead = 0.37, rate = 11025 } = {}) {
  const data = new Float32Array(Math.round(seconds * rate));
  const beat = 60 / bpm;
  const bassNotes = [55, 55, 65.4, 49];
  // Drum hits are samples: every snare and hat is the same noise burst.
  let seed = 3;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const noiseTable = Float32Array.from({ length: rate }, rand);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate - lead;
    if (t < 0) continue;
    const b = t / beat;
    const inBeat = (b % 1) * beat;
    const beatIndex = Math.floor(b) % 4;
    const bar = Math.floor(b / 4);
    const kick = beatIndex % 2 === 0 ? Math.sin(2 * Math.PI * (50 + 80 * Math.exp(-inBeat * 30)) * inBeat) * Math.exp(-inBeat * 9) * 0.9 : 0;
    // Round, not floor: the position inside a hit is a whole sample, and floor would
    // occasionally slip by one on floating-point error, breaking the repeat.
    const snare = beatIndex % 2 === 1 ? noiseTable[Math.round(inBeat * rate) % rate] * Math.exp(-inBeat * 22) * 0.45 : 0;
    const inEighth = ((b * 2) % 1) * (beat / 2);
    const hat = noiseTable[(Math.round(inEighth * rate) + 5000) % rate] * Math.exp(-inEighth * 90) * 0.12;
    const f = bassNotes[bar % 4];
    const bass = 0.35 * Math.sin(2 * Math.PI * f * t) * (0.6 + 0.4 * Math.exp(-inBeat * 4));
    data[i] = 0.7 * (kick + snare + hat + bass);
  }
  return data;
}
