import { createPlayer } from './audio/player.js';
import { snapToZeroCrossing } from './audio/loop.js';
import { describeExport, renderLoopWav, EXPORT_MINUTES } from './audio/export.js';
import { createWaveform } from './ui/waveform.js';
import { startTabRecording, RecorderError } from './audio/recorder.js';
import { startSparkles } from './ui/sparkles.js';
import { createSpectrum, drawSeam } from './ui/scopes.js';
import { estimateBpm, beatsIn } from './audio/bpm.js';
import { formatTime, formatBytes, trackTitle } from './format.js';

const MIN_LOOP_SEC = 0.25;
const $ = (id) => document.getElementById(id);

let state = {
  buffer: null,
  title: '',
  selection: null,
  fadeMs: 250,
  snap: true,
  minutes: 5,
  busy: false,
  recording: null, // { stop, startedAt } while recording a tab
  bpm: null,
};
const setState = (patch) => {
  state = { ...state, ...patch };
  render();
};

const player = createPlayer();
const wave = createWaveform($('wave'), {
  onSelect: (sel) => applySelection(sel),
  onSeek: (t) => playSong(t),
});

/* ---------- Loading ---------- */

function showError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

async function loadFile(file) {
  if (!file) return;
  if (file.type && !file.type.startsWith('audio/') && !file.type.startsWith('video/')) {
    showError('That file isn’t audio. Try an MP3, WAV or M4A.');
    return;
  }
  showError('');
  player.stop();
  try {
    const buffer = await player.decode(await file.arrayBuffer());
    wave.setBuffer(buffer);
    const bpm = estimateBpm(buffer.getChannelData(0), buffer.sampleRate);
    setState({ buffer, bpm, title: trackTitle(file.name), selection: null });
  } catch (error) {
    console.error('Could not decode audio', error);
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
      onStop: (file) => {
        setState({ recording: null });
        loadFile(file);
      },
      onError: (message) => {
        setState({ recording: null });
        showError(message);
      },
    });
    setState({ recording: { stop: session.stop, startedAt: performance.now() } });
  } catch (error) {
    if (!(error instanceof RecorderError)) console.error('Tab recording failed', error);
    showError(error instanceof RecorderError ? error.message : 'Couldn’t start recording.');
  }
}

/* ---------- Selection ---------- */

function snapTime(t) {
  const { buffer } = state;
  const rate = buffer.sampleRate;
  return snapToZeroCrossing(buffer.getChannelData(0), Math.round(t * rate)) / rate;
}

function applySelection(sel) {
  const { buffer, snap } = state;
  const start = Math.max(0, Math.min(sel.start, buffer.duration - MIN_LOOP_SEC));
  const end = Math.min(buffer.duration, Math.max(sel.end, start + MIN_LOOP_SEC));
  const next = snap ? { start: snapTime(start), end: snapTime(end) } : { start, end };
  wave.setSelection(next);
  setState({ selection: next });
  if (player.mode() === 'loop') playLoop();
}

function nudge(edge, by) {
  if (!state.selection) return;
  applySelection({ ...state.selection, [edge]: state.selection[edge] + by });
}

/* ---------- Playback ---------- */

async function playSong(from = 0) {
  if (!state.buffer) return;
  await player.playSong(state.buffer, from, render);
  render();
}

async function playLoop() {
  if (!state.buffer || !state.selection) return;
  await player.playLoop(state.buffer, state.selection, state.fadeMs / 1000);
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
  const { buffer, selection, fadeMs, minutes, title } = state;
  if (!buffer || !selection || state.busy) return;
  setState({ busy: true });
  // Let the button repaint before the heavy render blocks the thread.
  setTimeout(() => {
    try {
      const blob = renderLoopWav(buffer, selection, fadeMs / 1000, minutes);
      downloadBlob(blob, `${title} (loop ${minutes} min).wav`);
    } catch (error) {
      console.error('Export failed', error);
      showError('Export failed. Try a shorter length.');
    } finally {
      setState({ busy: false });
    }
  }, 30);
}

/* ---------- Render ---------- */

const spectrum = createSpectrum($('spectrum'), () => player.analyser());

function techLine(buffer) {
  const khz = Math.round(buffer.sampleRate / 100) / 10;
  const ch = buffer.numberOfChannels === 1 ? 'MONO' : 'STEREO';
  return `${khz} kHz · ${ch} · ${buffer.length.toLocaleString()} SMP`;
}

function renderChips() {
  $('chips').innerHTML = EXPORT_MINUTES.map(
    (m) => `<button role="radio" aria-checked="${m === state.minutes}" data-min="${m}">${m} min</button>`,
  ).join('');
}

function render() {
  const { buffer, selection, fadeMs, busy, minutes } = state;
  const mode = player.mode();

  const { recording } = state;
  $('dropZone').hidden = Boolean(buffer || recording);
  $('recordOption').hidden = Boolean(buffer || recording);
  $('recording').hidden = !recording;
  $('loaded').hidden = !buffer || Boolean(recording);
  $('stepPick').classList.toggle('locked', !buffer);
  ['stepTest', 'stepFade', 'stepExport'].forEach((id) => $(id).classList.toggle('locked', !selection));
  $('disc').classList.toggle('spinning', Boolean(mode));
  $('loadedDisc').classList.toggle('spinning', Boolean(mode));
  $('led').classList.toggle('on', Boolean(mode || recording));
  $('engine').textContent = recording ? 'REC' : mode === 'loop' ? 'LOOPING' : mode === 'song' ? 'PLAYING' : buffer ? 'ENGINE READY' : 'ENGINE IDLE';
  $('techSong').textContent = buffer ? techLine(buffer) : 'NO SIGNAL';
  if (!buffer) return;

  $('title').textContent = state.title;
  $('title').title = state.title;
  $('meta').textContent = `FULL SONG ${formatTime(buffer.duration)}`;
  $('bpm').textContent = state.bpm ? `${state.bpm.toFixed(1)} BPM` : '— BPM';
  $('hint').hidden = Boolean(selection);

  $('playSong').classList.toggle('active', mode === 'song');
  $('playSong').querySelector('span').textContent = mode === 'song' ? 'Stop' : 'Play song';
  $('playLoop').classList.toggle('active', mode === 'loop');
  $('playLoop').querySelector('span').textContent = mode === 'loop' ? 'Stop' : 'Play on repeat';
  $('playLoop').disabled = !selection;

  $('startTime').textContent = selection ? formatTime(selection.start) : '–';
  $('endTime').textContent = selection ? formatTime(selection.end) : '–';
  $('lenTime').textContent = selection ? formatTime(selection.end - selection.start) : '–';
  const beats = selection && beatsIn(selection.end - selection.start, state.bpm);
  $('beats').textContent = beats ? `${beats.toFixed(1)} BEATS · ${(beats / 4).toFixed(2)} BARS` : '';
  document.querySelectorAll('[data-nudge]').forEach((b) => (b.disabled = !selection));

  $('fadeOut').textContent = `${fadeMs} ms`;
  drawSeam($('seam'), fadeMs);
  renderChips();

  const info = selection && describeExport(buffer, selection, fadeMs / 1000, minutes);
  $('summary').textContent = info
    ? `≈ ${info.plays.toLocaleString()} PLAYS · ${formatBytes(info.bytes)} · ${Math.round(buffer.sampleRate / 100) / 10} kHz`
    : 'PICK A PART FIRST';
  $('export').disabled = !selection || busy;
  $('export').textContent = busy ? 'Making your loop…' : 'Download loop';
}

/* ---------- Events ---------- */

$('file').addEventListener('change', (e) => loadFile(e.target.files[0]));
$('swap').addEventListener('click', () => {
  player.stop();
  wave.setBuffer(null);
  setState({ buffer: null, selection: null });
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
$('export').addEventListener('click', exportLoop);

document.addEventListener('click', (e) => {
  const n = e.target.closest('[data-nudge]');
  if (n) nudge(n.dataset.nudge, Number(n.dataset.by));
  const chip = e.target.closest('[data-min]');
  if (chip) setState({ minutes: Number(chip.dataset.min) });
});

$('fade').addEventListener('input', (e) => setState({ fadeMs: Number(e.target.value) }));
$('fade').addEventListener('change', () => player.mode() === 'loop' && playLoop());
$('snap').addEventListener('change', (e) => setState({ snap: e.target.checked }));

document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || !state.buffer || e.target.matches('input, button')) return;
  e.preventDefault();
  toggle(state.selection ? 'loop' : 'song');
});

startSparkles($('sparkles'));
render();
requestAnimationFrame(tick);
