// Manual tempo fixes for when detection gets it wrong: tap tempo and moving bar 1.

export const MIN_TAPS = 4;
const MAX_TAPS = 12;
const BEATS_PER_BAR = 4;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Tempo from tap times (ms). Uses the median gap of the last 12 taps, so one
 * sloppy tap doesn't throw it off.
 * @param {number[]} times
 * @returns {number | null} BPM to one decimal, or null with too few taps
 */
export function tapTempo(times) {
  if (times.length < MIN_TAPS) return null;
  const recent = times.slice(-MAX_TAPS);
  const gaps = recent.slice(1).map((t, i) => t - recent[i]);
  return Math.round((60000 / median(gaps)) * 10) / 10;
}

/** A copy of the grid with bar 1 moved by a number of beats. */
export function shiftDownbeat(grid, beats) {
  const bar = grid.period * BEATS_PER_BAR;
  const barOffset = (((grid.barOffset + beats * grid.period) % bar) + bar) % bar;
  return { ...grid, barOffset };
}
