import { createPlayer } from './audio/player.js';
import { snapToZeroCrossing } from './audio/loop.js';
import { renderLoopWav } from './audio/export.js';
import { estimateBpm } from './audio/bpm.js';
import { detectBeatGrid } from './audio/beatgrid.js';
import { autoLoopEnd } from './audio/loopfinder.js';
import { planSeam } from './audio/seam.js';
import { trackBeatsAI } from './ai/beatthis.js';
import { startTabRecording, RecorderError } from './audio/recorder.js';
import { tapTempo, shiftDownbeat } from './audio/tempo.js';
import { snapSelection, nudgeStep } from './selection.js';
import { createWaveform } from './ui/waveform.js';
import { startSparkles } from './ui/sparkles.js';
import { createSpectrum } from './ui/scopes.js';
import { renderView } from './ui/view.js';
import { formatTime, trackTitle } from './format.js';

const MIN_GRID_CONFIDENCE = 0.3;
const AI_MIN_CONFIDENCE = 0.5;
const DEFAULT_PICK_SEC = 4;
const BEATS_PER_BAR = 4;
const TAP_RESET_MS = 2000;
const TAP_SETTLE_MS = 600;
const TAP_SEARCH_BPM = 3;
const LEVEL_FLOOR_DB = -60;
const $ = (id) => document.getElementById(id);

let state = {
  buffer: null,
  mono: null,
  title: '',
  selection: null,
  fadeMs: 250,
  snapMode: 'bar',
  style: 'dj',
  hideSeam: true,
  minutes: 5,
  busy: false,
  recording: null, // { stop, startedAt } while recording a tab
  bpm: null,
  grid: null,
  auto: null, // { score, shiftMs } after an auto-find
  gridManual: false, // true once the user fixed the tempo by hand
  taps: [],
  sourceNote: '',
  ai: { status: 'idle' }, // AI beat tracker: idle | running | done | unsure | failed
};
let tapTimer = null;
let loadToken = 0; // bumps on every new song, so stale AI results are ignored
let seamCache = { key: '', seam: null };

const player = createPlayer();
const spectrum = createSpectrum($('spectrum'), () => player.analyser());

/** The beat grid, if we trust it enough to snap to. */
const usableGrid = () =>
  state.grid && (state.gridManual || state.grid.confidence >= MIN_GRID_CONFIDENCE) ? state.grid : null;
const snapOptions = () => ({ mode: state.snapMode, grid: usableGrid(), duration: state.buffer?.duration ?? 0 });

const wave = createWaveform($('wave'), {
  onSelect: (sel) => applySelection(sel),
  onSeek: (t) => playSong(t),
  snap: (sel) => snapSelection(sel, snapOptions()),
});

/** Where the loop joins (phase lock + seam under a hit). Cached: only the selection, style and toggle matter. */
function currentSeam() {
  const { buffer, mono, selection, style, hideSeam } = state;
  if (!buffer || !selection) return null;
  const grid = usableGrid();
  const key = [selection.start, selection.end, style, hideSeam, grid?.period ?? 0, buffer.length].join('|');
  if (seamCache.key !== key) {
    const rate = buffer.sampleRate;
    const seam = planSeam(mono, rate, Math.round(selection.start * rate), Math.round(selection.end * rate), { style, grid, hideSeam });
    seamCache = { key, seam };
  }
  return seamCache.seam;
}

function render() {
  const seam = currentSeam();
  renderView(state, { mode: player.mode(), grid: usableGrid(), seam });
  if (!state.buffer) return;
  const rate = state.buffer.sampleRate;
  const seams = seam && [
    state.selection.start + seam.joinOffset / rate,
    state.selection.end + (seam.endShift + seam.joinOffset) / rate,
  ];
  wave.setOverlay({ grid: usableGrid(), blendSec: state.selection ? state.fadeMs / 1000 : 0, seams });
}

function setState(patch) {
  state = { ...state, ...patch };
  render();
}

/* ---------- Loading ---------- */

function showError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

function mixToMono(buffer) {
  if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  return Float32Array.from({ length: buffer.length }, (_, i) => channels.reduce((sum, ch) => sum + ch[i], 0) / channels.length);
}

/** Run the AI beat tracker in the background; adopt its grid if it is confident. */
async function runAiBeats(mono, sampleRate, token) {
  const isCurrent = () => token === loadToken;
  setState({ ai: { status: 'running', progress: 0 } });
  try {
    const result = await trackBeatsAI(mono, sampleRate, ({ progress }) => {
      if (isCurrent()) setState({ ai: { status: 'running', progress } });
    });
    if (!isCurrent()) return;
    const confident = result.grid && result.grid.confidence >= AI_MIN_CONFIDENCE;
    const ai = { status: confident ? 'done' : 'unsure', backend: result.backend, ms: result.ms };
    if (!confident || state.gridManual) {
      setState({ ai });
      return;
    }
    setState({ ai, grid: result.grid, bpm: result.grid.bpm });
    if (state.selection) applySelection(state.selection);
  } catch (error) {
    if (!isCurrent()) return;
    console.error('AI beat tracking failed', error);
    setState({ ai: { status: 'failed', message: error.message } });
  }
}

async function loadFile(file, info = {}) {
  if (!file) return;
  if (file.type && !file.type.startsWith('audio/') && !file.type.startsWith('video/')) {
    showError('That file isn’t audio. Try an MP3, WAV or M4A.');
    return;
  }
  showError('');
  player.stop();
  try {
    const buffer = await player.decode(await file.arrayBuffer());
    const mono = mixToMono(buffer);
    const bpm = estimateBpm(mono, buffer.sampleRate);
    const grid = detectBeatGrid(mono, buffer.sampleRate, bpm);
    wave.setBuffer(buffer);
    const sourceNote = info.trimmedSec > 0.05 ? `TRIMMED ${info.trimmedSec.toFixed(1)} s SILENCE` : '';
    const token = ++loadToken;
    setState({ buffer, mono, bpm, grid, gridManual: false, taps: [], sourceNote, title: trackTitle(file.name), selection: null, auto: null });
    runAiBeats(mono, buffer.sampleRate, token);
  } catch (error) {
    console.error('Could not load audio', error);
    showError('Couldn’t read that song. Your browser may not support this format, so try an MP3.');
  }
}

/* ---------- Record from a tab ---------- */

async function startRecording() {
  if (state.recording) return;
  showError('');
  player.stop();
  try {
    const session = await startTabRecording({
      onStop: (file, info) => {
        setState({ recording: null });
        loadFile(file, info);
      },
      onError: (message) => {
        setState({ recording: null });
        showError(message);
      },
    });
    setState({ recording: { ...session, startedAt: performance.now() } });
  } catch (error) {
    if (!(error instanceof RecorderError)) console.error('Tab recording failed', error);
    showError(error instanceof RecorderError ? error.message : 'Couldn’t start recording.');
  }
}

/* ---------- Selection ---------- */

function zeroSnap(t) {
  const rate = state.buffer.sampleRate;
  return snapToZeroCrossing(state.mono, Math.round(t * rate)) / rate;
}

function applySelection(sel) {
  const snapped = snapSelection(sel, snapOptions());
  const free = state.snapMode === 'off' || !usableGrid();
  const next = free ? { start: zeroSnap(snapped.start), end: zeroSnap(snapped.end) } : snapped;
  wave.setSelection(next);
  setState({ selection: next, auto: null });
  if (player.mode() === 'loop') playLoop();
}

function nudge(edge, direction) {
  if (!state.selection) return;
  const step = nudgeStep(state.snapMode, usableGrid());
  applySelection({ ...state.selection, [edge]: state.selection[edge] + direction * step });
}

/** Keyboard I / O: set the start or end at the playhead. */
function setEdgeAtPlayhead(edge) {
  const pos = player.position();
  if (pos == null || !state.buffer) return;
  const grid = usableGrid();
  const span = grid ? grid.period * BEATS_PER_BAR * 2 : DEFAULT_PICK_SEC;
  const sel = state.selection ?? (edge === 'start' ? { start: pos, end: pos + span } : { start: pos - span, end: pos });
  if (edge === 'start') applySelection({ start: pos, end: Math.max(sel.end, pos + span / 2) });
  else applySelection({ start: Math.min(sel.start, pos - span / 2), end: pos });
}

function autoFind() {
  const { buffer, mono, selection } = state;
  if (!buffer || !selection) return;
  const rate = buffer.sampleRate;
  const result = autoLoopEnd(mono, rate, Math.round(selection.start * rate), Math.round(selection.end * rate), usableGrid());
  const next = { start: selection.start, end: result.end / rate };
  wave.setSelection(next);
  setState({ selection: next, auto: { score: result.score, shiftMs: result.shiftSec * 1000 } });
  const button = $('autoFind');
  button.classList.remove('flash');
  requestAnimationFrame(() => button.classList.add('flash'));
  if (player.mode() === 'loop') playLoop();
}

/* ---------- Tempo fixes ---------- */

function refitGrid(bpm, span) {
  const { buffer, mono } = state;
  if (!buffer || !bpm) return;
  const grid = detectBeatGrid(mono, buffer.sampleRate, bpm, { span });
  setState({ bpm, grid, gridManual: true });
  if (state.selection) applySelection(state.selection);
}

function tap() {
  const now = performance.now();
  const last = state.taps[state.taps.length - 1];
  const taps = last && now - last < TAP_RESET_MS ? [...state.taps, now] : [now];
  setState({ taps });
  clearTimeout(tapTimer);
  // Refit once tapping settles, so taps stay responsive on long songs.
  tapTimer = setTimeout(() => {
    const bpm = tapTempo(state.taps);
    if (bpm) refitGrid(bpm, TAP_SEARCH_BPM);
  }, TAP_SETTLE_MS);
}

function tempoFix(kind) {
  const current = state.grid?.bpm ?? state.bpm;
  if (kind === 'tap') tap();
  else if (kind === 'half' && current) refitGrid(current / 2, 1);
  else if (kind === 'double' && current) refitGrid(current * 2, 1);
  else if (kind === 'shift' && state.grid) {
    setState({ grid: shiftDownbeat(state.grid, 1), gridManual: true });
    if (state.selection) applySelection(state.selection);
  }
}

/* ---------- Playback ---------- */

async function playSong(from = 0) {
  if (!state.buffer) return;
  await player.playSong(state.buffer, from, render);
  render();
}

async function playLoop() {
  if (!state.buffer || !state.selection) return;
  await player.playLoop(state.buffer, state.selection, state.fadeMs / 1000, state.style, currentSeam());
  render();
}

function toggle(kind) {
  if (player.mode() === kind) {
    player.stop();
    render();
    return;
  }
  if (kind === 'loop') playLoop();
  else playSong(state.selection ? state.selection.start : 0);
}

function tick() {
  if (state.recording) {
    $('recTime').textContent = formatTime((performance.now() - state.recording.startedAt) / 1000).replace(/\.\d+$/, '');
    const db = 20 * Math.log10(Math.max(1e-6, state.recording.level()));
    $('recLevel').style.width = `${Math.max(0, Math.min(100, (1 - db / LEVEL_FLOOR_DB) * 100))}%`;
  }
  spectrum(Boolean(player.mode()));
  const pos = player.position();
  if (pos != null) {
    wave.setPlayhead(pos);
    $('clock').textContent = formatTime(pos);
  }
  requestAnimationFrame(tick);
}

/* ---------- Export ---------- */

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function exportLoop() {
  const { buffer, selection, fadeMs, minutes, title, style } = state;
  if (!buffer || !selection || state.busy) return;
  setState({ busy: true });
  // Let the button repaint before the heavy render blocks the thread.
  setTimeout(() => {
    try {
      const blob = renderLoopWav(buffer, selection, fadeMs / 1000, minutes, style, currentSeam());
      downloadBlob(blob, `${title} (loop ${minutes} min).wav`);
    } catch (error) {
      console.error('Export failed', error);
      showError('Export failed. Try a shorter length.');
    } finally {
      setState({ busy: false });
    }
  }, 30);
}

/* ---------- Events ---------- */

$('file').addEventListener('change', (e) => loadFile(e.target.files[0]));
$('swap').addEventListener('click', () => {
  loadToken++;
  player.stop();
  wave.setBuffer(null);
  setState({ buffer: null, mono: null, selection: null, grid: null, bpm: null, auto: null, sourceNote: '', ai: { status: 'idle' } });
});
$('recordBtn').addEventListener('click', startRecording);
$('recStop').addEventListener('click', () => state.recording?.stop());

const zone = $('dropZone');
['dragenter', 'dragover'].forEach((ev) =>
  zone.addEventListener(ev, (e) => {
    e.preventDefault();
    zone.classList.add('over');
  }),
);
['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove('over')));
zone.addEventListener('drop', (e) => {
  e.preventDefault();
  loadFile(e.dataTransfer.files[0]);
});
// Allow dropping anywhere once a song is loaded.
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  if (state.buffer) loadFile(e.dataTransfer.files[0]);
});

$('playSong').addEventListener('click', () => toggle('song'));
$('playLoop').addEventListener('click', () => toggle('loop'));
$('autoFind').addEventListener('click', autoFind);
$('export').addEventListener('click', exportLoop);

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-nudge], [data-min], [data-snap], [data-style], [data-tempo]');
  if (!target || target.disabled) return;
  const { nudge: edge, by, min, snap, style, tempo } = target.dataset;
  if (tempo) tempoFix(tempo);
  if (edge) nudge(edge, Math.sign(Number(by)));
  if (min) setState({ minutes: Number(min) });
  if (snap) {
    setState({ snapMode: snap });
    if (state.selection) applySelection(state.selection);
  }
  if (style) {
    setState({ style });
    if (player.mode() === 'loop') playLoop();
  }
});

$('fade').addEventListener('input', (e) => setState({ fadeMs: Number(e.target.value) }));
$('fade').addEventListener('change', () => player.mode() === 'loop' && playLoop());
$('hideSeam').addEventListener('change', (e) => {
  setState({ hideSeam: e.target.checked });
  if (player.mode() === 'loop') playLoop();
});

const KEYS = {
  Space: () => toggle(state.selection ? 'loop' : 'song'),
  KeyI: () => setEdgeAtPlayhead('start'),
  KeyO: () => setEdgeAtPlayhead('end'),
  KeyA: autoFind,
  KeyT: tap,
};
document.addEventListener('keydown', (e) => {
  const action = KEYS[e.code];
  if (!action || !state.buffer || e.metaKey || e.ctrlKey || e.target.matches('input, button')) return;
  e.preventDefault();
  action();
});

startSparkles($('sparkles'));
render();
requestAnimationFrame(tick);
