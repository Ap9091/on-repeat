// Turn the AI's beat list into the app's steady beat grid. Produced music sits
// on a fixed tempo, so a straight line through the beats (robust least
// squares, ignoring misses and false hits) pins the tempo very precisely.

const MIN_BEATS = 8;
const PASSES = 3;
const INLIER_FRACTION = 0.2; // within 20% of a beat of the line counts as on-grid
const BEATS_PER_BAR = 4;
const SEQUENCE_TOLERANCE = 0.25; // a beat must land within a quarter beat of a whole step

const mod = (x, m) => ((x % m) + m) % m;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function leastSquares(points) {
  const n = points.length;
  const mk = points.reduce((s, p) => s + p.k, 0) / n;
  const mt = points.reduce((s, p) => s + p.t, 0) / n;
  const cov = points.reduce((s, p) => s + (p.k - mk) * (p.t - mt), 0);
  const varK = points.reduce((s, p) => s + (p.k - mk) ** 2, 0);
  const slope = cov / varK;
  return { period: slope, origin: mt - slope * mk };
}

/**
 * Number the beats gap by gap. The rough period is ~1% off (beats arrive
 * rounded to 20 ms frames): harmless over one gap, but it would add up over
 * hundreds of beats if we divided by it globally. A missed beat shows up as a
 * gap of 2; a beat that lands between whole steps is a false hit and skipped.
 */
function numberBeats(beats, gaps, roughPeriod) {
  const first = Math.max(0, gaps.findIndex((g) => Math.abs(g - roughPeriod) < roughPeriod * SEQUENCE_TOLERANCE));
  const numbered = [{ t: beats[first], k: 0 }];
  for (const t of beats.slice(first + 1)) {
    const last = numbered[numbered.length - 1];
    const steps = Math.round((t - last.t) / roughPeriod);
    const off = Math.abs(t - last.t - steps * roughPeriod);
    if (steps >= 1 && off <= roughPeriod * SEQUENCE_TOLERANCE) numbered.push({ t, k: last.k + steps });
  }
  return numbered;
}

/**
 * @param {number[]} beats beat times in seconds
 * @param {number[]} downbeats downbeat times in seconds
 * @returns {{ bpm: number, period: number, offset: number, barOffset: number, confidence: number, source: 'ai' } | null}
 */
export function gridFromBeats(beats, downbeats) {
  if (beats.length < MIN_BEATS) return null;
  const gaps = beats.slice(1).map((t, i) => t - beats[i]);
  const roughPeriod = median(gaps);

  let { period, origin } = leastSquares(numberBeats(beats, gaps, roughPeriod));

  for (let pass = 0; pass < PASSES; pass++) {
    const points = beats.map((t) => ({ t, k: Math.round((t - origin) / period) }));
    const inliers = points.filter((p) => Math.abs(p.t - (origin + p.k * period)) < period * INLIER_FRACTION);
    const distinct = new Set(inliers.map((p) => p.k)).size;
    if (distinct < 2) break;
    ({ period, origin } = leastSquares(inliers));
  }

  const onGrid = beats.filter((t) => Math.abs(mod(t - origin + period / 2, period) - period / 2) < period * INLIER_FRACTION / 2);
  const offset = mod(origin, period);

  const votes = new Array(BEATS_PER_BAR).fill(0);
  downbeats.forEach((d) => votes[mod(Math.round((d - offset) / period), BEATS_PER_BAR)]++);
  const one = votes.indexOf(Math.max(...votes));

  return {
    bpm: Math.round((60 / period) * 100) / 100,
    period,
    offset,
    barOffset: mod(offset + one * period, period * BEATS_PER_BAR),
    confidence: onGrid.length / beats.length,
    source: 'ai',
  };
}
