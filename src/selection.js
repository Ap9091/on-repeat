// Selection rules: clamping, snapping to the beat grid, nudge sizes.
// Pure functions on { start, end } in seconds; they always return new objects.

import { snapToGrid } from './audio/beatgrid.js';

export const SNAP_MODES = ['off', 'beat', 'bar'];
export const MIN_LOOP_SEC = 0.25;
const FREE_NUDGE_SEC = 0.05;
const BEATS_PER_BAR = 4;

function gridUnit(mode, grid) {
  if (!grid || mode === 'off') return null;
  return mode === 'bar'
    ? { step: grid.period * BEATS_PER_BAR, origin: grid.barOffset }
    : { step: grid.period, origin: grid.offset };
}

/** Keep the selection inside the song and at least MIN_LOOP_SEC long. */
export function clampSelection(sel, duration) {
  const start = Math.max(0, Math.min(sel.start, duration - MIN_LOOP_SEC));
  const end = Math.min(duration, Math.max(sel.end, start + MIN_LOOP_SEC));
  return { start, end };
}

/**
 * Snap start to the nearest beat or bar line and make the length a whole
 * number of beats or bars (at least one), so the loop stays in time.
 * @param {{ start: number, end: number }} sel
 * @param {{ mode: 'off' | 'beat' | 'bar', grid: object | null, duration: number }} options
 */
export function snapSelection(sel, { mode, grid, duration }) {
  const unit = gridUnit(mode, grid);
  if (!unit) return clampSelection(sel, duration);

  const { step, origin } = unit;
  const snapped = snapToGrid(sel.start, origin, step);
  const start = snapped < 0 ? snapped + step : snapped;
  const room = Math.floor((duration - start) / step + 1e-9);
  if (room < 1) return clampSelection(sel, duration);

  const units = Math.min(room, Math.max(1, Math.round((sel.end - sel.start) / step)));
  return { start, end: start + units * step };
}

/** How far one press of − / + moves an edge. */
export function nudgeStep(mode, grid) {
  const unit = gridUnit(mode, grid);
  return unit ? unit.step : FREE_NUDGE_SEC;
}
