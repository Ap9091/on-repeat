// Main-thread entry point for the AI beat tracker (Beat This!, small model).
// Resamples to 22.05 kHz with the browser's own high-quality resampler, hands
// the audio to a worker, and turns the beats it finds into a steady grid.

import { MEL } from './melspec.js';
import { gridFromBeats } from './gridfit.js';

const MODEL_URL = '/models/beat_this_small0.onnx';
const SILENCE_TIMEOUT_MS = 60_000; // give up if the worker goes quiet this long

let worker = null;
let nextId = 0;

function getWorker() {
  if (!worker) worker = new Worker(new URL('./beat-worker.js', import.meta.url), { type: 'module' });
  return worker;
}

/** Resample mono audio with an OfflineAudioContext. Returns a new array. */
export async function resample(mono, fromRate, toRate = MEL.sampleRate) {
  if (fromRate === toRate) return mono.slice();
  const ctx = new OfflineAudioContext(1, Math.ceil((mono.length * toRate) / fromRate), toRate);
  const buffer = ctx.createBuffer(1, mono.length, fromRate);
  buffer.copyToChannel(mono, 0);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
  const rendered = await ctx.startRendering();
  return rendered.getChannelData(0).slice();
}

/**
 * Find beats and downbeats with the AI model.
 * @param {Float32Array} mono
 * @param {number} sampleRate
 * @param {(update: { stage: string, progress: number }) => void} [onProgress]
 * @param {{ backend?: 'webgpu' | 'wasm' }} [options] force a backend (default: WebGPU, then WebAssembly)
 * @returns {Promise<{ beats: number[], downbeats: number[], grid: object | null, backend: string, ms: number }>}
 */
export async function trackBeatsAI(mono, sampleRate, onProgress, { backend } = {}) {
  const signal = await resample(mono, sampleRate);
  const id = ++nextId;
  const w = getWorker();

  return new Promise((resolve, reject) => {
    let timer = null;
    const cleanup = () => {
      clearTimeout(timer);
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
    };
    const armTimeout = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        cleanup();
        w.terminate();
        worker = null;
        reject(new Error('The AI beat tracker stopped responding'));
      }, SILENCE_TIMEOUT_MS);
    };
    const onError = (event) => {
      cleanup();
      worker = null; // a crashed worker is replaced next time
      reject(new Error(event.message || 'AI worker crashed'));
    };
    function onMessage(e) {
      const msg = e.data;
      if (msg.id !== id) return;
      armTimeout();
      if (msg.error) {
        cleanup();
        reject(new Error(msg.error));
      } else if (msg.done) {
        cleanup();
        resolve({ ...msg, grid: gridFromBeats(msg.beats, msg.downbeats) });
      } else {
        onProgress?.(msg);
      }
    }
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    armTimeout();
    w.postMessage({ id, signal, modelUrl: MODEL_URL, backend }, [signal.buffer]);
  });
}
