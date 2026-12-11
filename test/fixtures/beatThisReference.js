// The test signal used by tools/make_beat_this_reference.py. Must match
// reference_signal() there exactly, so JS and Python see the same audio.
import { readFileSync } from 'node:fs';

export const REFERENCE = JSON.parse(readFileSync(new URL('./beat_this_reference.json', import.meta.url), 'utf8'));

export function referenceSignal(seconds = 12, rate = 22050) {
  const n = Math.floor(seconds * rate);
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / rate;
    const rel = t - 0.25;
    const idx = Math.floor(rel / 0.5);
    const d = rel - idx * 0.5;
    const accent = ((idx % 4) + 4) % 4 === 0 ? 0.9 : 0.5;
    const kick = rel >= 0 && d < 0.1 ? Math.exp(-d * 40) * Math.sin(2 * Math.PI * (60 + 100 * Math.exp(-d * 30)) * d) * accent : 0;
    return 0.2 * Math.sin(2 * Math.PI * 220 * t) + kick;
  });
}
