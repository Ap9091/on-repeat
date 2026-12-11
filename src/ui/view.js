// Paints app state into the page: readouts, meters, switches, buttons.
// No state lives here; main.js owns it and calls renderView after each change.

import { describeExport, EXPORT_MINUTES } from '../audio/export.js';
import { beatsIn } from '../audio/bpm.js';
import { seamMatch } from '../audio/loopfinder.js';
import { drawSeam } from './scopes.js';
import { formatTime, formatBytes } from '../format.js';
import { MIN_TAPS } from '../audio/tempo.js';
import { PRE_HIT_SEC } from '../audio/seam.js';

const $ = (id) => document.getElementById(id);
const GOOD_MATCH = 0.6;
const STYLE_NOTES = {
  smooth: 'Full-range crossfade. The curve adapts to how alike both sides are, so the volume never dips or bumps.',
  dj: 'Like a DJ mix: the highs crossfade while the bass swaps over in one go at the centre, so two kicks or basslines never stack.',
};

const setChecked = (selector, key, value) =>
  document.querySelectorAll(selector).forEach((b) => b.setAttribute('aria-checked', String(b.dataset[key] === value)));

const trimTime = (t) => formatTime(t).replace(/\.\d+$/, '');

/** Where the grid came from and how sure we are, in one short readout. */
function gridLabel({ grid, gridManual, ai }) {
  if (gridManual) return 'GRID SET BY YOU';
  if (ai.status === 'running') return `AI ANALYSING ${Math.round((ai.progress ?? 0) * 100)}%`;
  if (!grid) return ai.status === 'failed' ? 'NO GRID · AI OFF' : 'NO GRID';
  const lock = `LOCK ${Math.round(grid.confidence * 100)}%`;
  if (grid.source === 'ai') return `AI GRID · ${lock}`;
  if (ai.status === 'failed') return `GRID ${lock} · AI OFF`;
  return `GRID ${lock}`;
}

function gridTitle({ ai }) {
  if (ai.status === 'done' || ai.status === 'unsure') {
    return `Beat This! AI (small model) on ${ai.backend.toUpperCase()} in ${(ai.ms / 1000).toFixed(1)} s${ai.status === 'unsure' ? ' — not sure enough, kept the instant grid' : ''}`;
  }
  if (ai.status === 'failed') return `AI beat tracker could not run: ${ai.message}`;
  return '';
}

function techLine(buffer) {
  const khz = Math.round(buffer.sampleRate / 100) / 10;
  const ch = buffer.numberOfChannels === 1 ? 'MONO' : 'STEREO';
  return `${khz} kHz · ${ch} · ${buffer.length.toLocaleString()} SMP`;
}

function engineLabel(state, mode) {
  if (state.recording) return 'REC';
  if (mode === 'loop') return 'LOOPING';
  if (mode === 'song') return 'PLAYING';
  return state.buffer ? 'ENGINE READY' : 'ENGINE IDLE';
}

function renderSource(state, mode) {
  const { buffer, recording, selection } = state;
  $('dropZone').hidden = Boolean(buffer || recording);
  $('recordOption').hidden = Boolean(buffer || recording);
  $('recording').hidden = !recording;
  if (recording) {
    $('recFormat').textContent = recording.format.label;
    $('recWarn').textContent = recording.format.warnings.join(' ');
    $('recWarn').hidden = recording.format.warnings.length === 0;
  }
  $('loaded').hidden = !buffer || Boolean(recording);
  $('stepPick').classList.toggle('locked', !buffer);
  ['stepTest', 'stepFade', 'stepExport'].forEach((id) => $(id).classList.toggle('locked', !selection));
  ['disc', 'loadedDisc'].forEach((id) => $(id).classList.toggle('spinning', Boolean(mode)));
  $('led').classList.toggle('on', Boolean(mode || recording));
  $('engine').textContent = engineLabel(state, mode);
  $('techSong').textContent = buffer ? techLine(buffer) : 'NO SIGNAL';
  if (!buffer) return;
  $('title').textContent = state.title;
  $('title').title = state.title;
  $('meta').textContent = [`FULL SONG ${formatTime(buffer.duration)}`, state.sourceNote].filter(Boolean).join(' · ');
}

function renderMatch(state, toSamples) {
  const { buffer, mono, selection, auto } = state;
  const score = selection ? seamMatch(mono, buffer.sampleRate, toSamples(selection.start), toSamples(selection.end)) : 0;
  const pct = Math.max(0, score) * 100;
  $('match').textContent = selection ? `${pct.toFixed(1)}%` : '—';
  $('matchFill').style.width = `${pct}%`;
  $('matchFill').classList.toggle('low', score < GOOD_MATCH);
  if (!selection) {
    $('matchNote').textContent = '';
  } else if (auto) {
    const shift = auto.shiftMs;
    $('matchNote').textContent = `AUTO-FOUND · OUT ${shift >= 0 ? '+' : ''}${shift.toFixed(1)} ms`;
  } else {
    $('matchNote').textContent = score < GOOD_MATCH ? 'PRESS AUTO-FIND TO LOCK IT IN' : 'CLEAN SEAM';
  }
}

function renderSelect(state, grid, mode, toSamples) {
  const { selection } = state;
  const bpm = grid?.bpm ?? state.bpm;
  $('bpm').textContent = bpm ? `${bpm.toFixed(2)} BPM` : '— BPM';
  $('gridLock').textContent = gridLabel(state);
  $('gridLock').title = gridTitle(state);
  $('gridLock').classList.toggle('ai', state.grid?.source === 'ai' && !state.gridManual);
  setChecked('[data-snap]', 'snap', state.snapMode);
  const taps = state.taps.length;
  $('tapBtn').textContent = taps > 0 && taps < MIN_TAPS ? `TAP ${taps}/${MIN_TAPS}` : 'TAP';
  document.querySelector('[data-tempo="shift"]').disabled = !state.grid;
  document.querySelectorAll('[data-tempo="half"], [data-tempo="double"]').forEach((b) => (b.disabled = !bpm));
  document.querySelectorAll('[data-snap="beat"], [data-snap="bar"]').forEach((b) => (b.disabled = !grid));
  $('hint').hidden = Boolean(selection);

  $('playSong').classList.toggle('active', mode === 'song');
  $('playSong').querySelector('span').textContent = mode === 'song' ? 'Stop' : 'Play song';
  $('autoFind').disabled = !selection;

  $('startTime').textContent = selection ? formatTime(selection.start) : '–';
  $('endTime').textContent = selection ? formatTime(selection.end) : '–';
  $('lenTime').textContent = selection ? formatTime(selection.end - selection.start) : '–';
  const beats = selection && beatsIn(selection.end - selection.start, bpm);
  $('beats').textContent = beats ? `${beats.toFixed(2)} BEATS · ${(beats / 4).toFixed(2)} BARS` : '';
  document.querySelectorAll('[data-nudge]').forEach((b) => (b.disabled = !selection));
  renderMatch(state, toSamples);
}

const signedMs = (ms) => `${ms >= 0 ? '+' : '−'}${Math.abs(ms).toFixed(1)} ms`;

/** One line saying where the join is and why. */
function seamReport(state, seam) {
  if (!seam) return '';
  const rate = state.buffer.sampleRate;
  const lock = `PHASE LOCK ${signedMs((seam.endShift / rate) * 1000)}`;
  if (seam.onHit) {
    const moved = `+${Math.round((seam.joinOffset / rate) * 1000)} ms`;
    return `SEAM MOVED ${moved} TO ${Math.round(PRE_HIT_SEC * 1000)} ms BEFORE THE HIT AT ${formatTime(seam.hitTime)} · ${lock}`;
  }
  return state.hideSeam ? `NO BETTER HIT NEARBY, SEAM STAYS AT THE LOOP POINT · ${lock}` : `SEAM AT THE LOOP POINT · ${lock}`;
}

function renderTransition(state, seam) {
  const { fadeMs, style } = state;
  const correlation = Math.max(0, seam?.correlation ?? 0);
  $('hideSeam').checked = state.hideSeam;
  $('seamReport').textContent = seamReport(state, seam);
  setChecked('[data-style]', 'style', style);
  $('styleNote').textContent = STYLE_NOTES[style];
  $('fadeOut').textContent = `${fadeMs} ms`;
  $('lawReadout').textContent = `ADAPTIVE LAW · r ${correlation.toFixed(2)}`;
  drawSeam($('seam'), { fadeMs, style, correlation });
}

function renderExport(state, mode) {
  const { buffer, selection, minutes, busy } = state;
  $('playLoop').classList.toggle('active', mode === 'loop');
  $('playLoop').querySelector('span').textContent = mode === 'loop' ? 'Stop' : 'Play on repeat';
  $('playLoop').disabled = !selection;
  $('chips').innerHTML = EXPORT_MINUTES.map(
    (m) => `<button role="radio" aria-checked="${m === minutes}" data-min="${m}">${m} min</button>`,
  ).join('');
  const info = selection && describeExport(buffer, selection, minutes);
  $('summary').textContent = info
    ? `≈ ${info.plays.toLocaleString()} PLAYS · ${formatBytes(info.bytes)} · LOOP ${trimTime(selection.end - selection.start)}`
    : 'PICK A PART FIRST';
  $('export').disabled = !selection || busy;
  $('export').textContent = busy ? 'Rendering…' : 'Download loop';
}

/**
 * @param {object} state app state
 * @param {{ mode: 'song' | 'loop' | null, grid: object | null, seam: object | null }} live
 *   playback mode, the usable grid and the planned seam
 */
export function renderView(state, { mode, grid, seam }) {
  renderSource(state, mode);
  if (!state.buffer) return;
  const toSamples = (t) => Math.round(t * state.buffer.sampleRate);
  renderSelect(state, grid, mode, toSamples);
  renderTransition(state, seam);
  renderExport(state, mode);
}
