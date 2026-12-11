// Record a browser tab's sound, losslessly.
//
// Why not MediaRecorder: it compresses to Opus, and capture can come with
// voice-call processing (noise suppression smears hi-hats and snares, auto
// gain pumps the level). Both wreck the sound and the beat detection. Here we
// turn every bit of processing off and pull raw float samples straight out of
// the stream with an AudioWorklet, then save them as a WAV.

import { concatChunks, peakLevel, trimSilence } from './pcm.js';
import { encodeWav } from './wav.js';

const MAX_RECORD_SEC = 600;
const BATCH_FRAMES = 4096;
const FLUSH_TIMEOUT_MS = 800;
const SILENT_PEAK = 1e-4;
const CHANNELS = 2;

const CAPTURE_AUDIO = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: CHANNELS,
  sampleRate: 48000,
  suppressLocalAudioPlayback: false,
};

// Runs on the audio thread. Batches 128-frame blocks and posts them out.
const WORKLET_SOURCE = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.batch = [];
    this.frames = 0;
    this.port.onmessage = (e) => {
      if (e.data === 'flush') this.send(true);
    };
  }
  send(done) {
    const transfer = this.batch.flat().map((a) => a.buffer);
    this.port.postMessage({ batch: this.batch, done }, transfer);
    this.batch = [];
    this.frames = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (input && input.length) {
      this.batch.push(input.map((ch) => ch.slice(0)));
      this.frames += input[0].length;
      if (this.frames >= ${BATCH_FRAMES}) this.send(false);
    }
    return true;
  }
}
registerProcessor('pcm-capture', PcmCapture);
`;

export class RecorderError extends Error {}

export function canRecordTabAudio(nav = globalThis.navigator) {
  return Boolean(nav?.mediaDevices?.getDisplayMedia) && typeof globalThis.AudioWorkletNode === 'function';
}

/**
 * Human-readable capture format plus anything that will hurt quality.
 * @param {MediaTrackSettings} settings
 * @param {number} [contextRate]
 */
export function describeCapture(settings = {}, contextRate = 48000) {
  const rate = settings.sampleRate || contextRate;
  const mono = settings.channelCount === 1;
  const warnings = [];
  if (settings.echoCancellation || settings.noiseSuppression || settings.autoGainControl) {
    warnings.push('The browser is processing this audio, which can smear the drums.');
  }
  if (mono) warnings.push('This tab is sending mono audio.');
  const khz = Math.round(rate / 100) / 10;
  return { label: `LOSSLESS PCM · ${khz} kHz · ${mono ? 'MONO' : 'STEREO'}`, warnings };
}

async function askForTab() {
  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1 },
      audio: CAPTURE_AUDIO,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'include',
    });
  } catch (error) {
    if (error?.name === 'NotAllowedError') throw new RecorderError('Recording was cancelled.');
    throw new RecorderError('Couldn’t start recording. Try again in Chrome or Edge.');
  }
}

async function loadWorklet(ctx) {
  const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'text/javascript' }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function recordingFile(channels, sampleRate) {
  const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return new File([encodeWav(channels, sampleRate)], `Recording ${stamp}.wav`, { type: 'audio/wav' });
}

/**
 * Ask the user to pick a tab, then record its audio losslessly.
 * @param {{
 *   onStop: (file: File, info: { trimmedSec: number }) => void,
 *   onError: (message: string) => void,
 * }} handlers
 * @returns {Promise<{ stop: () => void, level: () => number, format: { label: string, warnings: string[] } }>}
 */
export async function startTabRecording({ onStop, onError }) {
  if (!canRecordTabAudio()) throw new RecorderError('Recording a tab needs Chrome or Edge on a computer.');

  const stream = await askForTab();
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
  stream.getVideoTracks().forEach((t) => t.stop());
  const audioTracks = stream.getAudioTracks();
  if (audioTracks.length === 0) {
    stopTracks();
    throw new RecorderError('No sound was shared. Pick a tab and turn on “Also share tab audio”.');
  }

  const settings = audioTracks[0].getSettings?.() ?? {};
  const ctx = new AudioContext(settings.sampleRate ? { sampleRate: settings.sampleRate } : undefined);
  try {
    await loadWorklet(ctx);
  } catch (error) {
    stopTracks();
    ctx.close();
    console.error('Audio worklet failed to load', error);
    throw new RecorderError('Couldn’t start the recorder in this browser.');
  }

  const source = ctx.createMediaStreamSource(new MediaStream(audioTracks));
  const node = new AudioWorkletNode(ctx, 'pcm-capture', { channelCount: CHANNELS, channelCountMode: 'explicit' });
  const mute = ctx.createGain();
  mute.gain.value = 0; // keep the graph running without playing the tab twice
  source.connect(node).connect(mute).connect(ctx.destination);

  const chunks = [];
  let frames = 0;
  let level = 0;
  let stopping = false;
  let finished = false;

  function finish() {
    if (finished) return;
    finished = true;
    source.disconnect();
    node.disconnect();
    stopTracks();
    const rate = ctx.sampleRate;
    ctx.close();
    const channels = concatChunks(chunks, CHANNELS);
    if (frames === 0 || peakLevel(channels) < SILENT_PEAK) {
      onError('Nothing was recorded. Make sure the tab is playing sound and “Also share tab audio” is on.');
      return;
    }
    const trimmed = trimSilence(channels, rate);
    onStop(recordingFile(trimmed.channels, rate), { trimmedSec: trimmed.trimmedSec });
  }

  function stop() {
    if (stopping) return;
    stopping = true;
    node.port.postMessage('flush');
    setTimeout(finish, FLUSH_TIMEOUT_MS);
  }

  node.port.onmessage = (e) => {
    const { batch, done } = e.data;
    for (const block of batch) {
      chunks.push(block);
      frames += block[0].length;
    }
    if (batch.length) level = peakLevel(batch[batch.length - 1]);
    if (done) finish();
    else if (frames >= MAX_RECORD_SEC * ctx.sampleRate) stop();
  };

  // The browser's own "Stop sharing" button ends the recording too.
  audioTracks[0].addEventListener('ended', stop);

  return { stop, level: () => level, format: describeCapture(settings, ctx.sampleRate) };
}
