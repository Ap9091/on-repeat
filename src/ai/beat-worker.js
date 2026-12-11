// Web Worker: runs the Beat This! model off the main thread.
// In:  { id, signal: Float32Array (mono, 22.05 kHz), modelUrl, backend?: 'webgpu' | 'wasm' }
// Out: { id, stage, progress } while working, then { id, done, beats, downbeats, backend, ms }
//      or { id, error }.

import * as ort from 'onnxruntime-web/webgpu';
import { logMelSpectrogram } from './melspec.js';
import { chunkStarts, chunkAt, aggregateChunks } from './chunks.js';
import { postprocessMinimal } from './postprocess.js';

const SPECT_SHARE = 0.25; // rough share of total time spent on the spectrogram

// An absolute URL: Vite's dev server rewrites relative runtime imports
// (adding "?import"), which breaks loading ONNX Runtime's glue module.
ort.env.wasm.wasmPaths = new URL('/ort/', self.location.origin).href;
// One CPU thread: ONNX Runtime's multi-threaded mode hung inside this worker
// in testing, and WebGPU (the normal path) runs on the graphics card anyway.
const hasWebGpu = 'gpu' in navigator;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';
const LOG_ERRORS_ONLY = 3; // ONNX Runtime severity: hide routine notices about which ops run on the CPU

const sessions = new Map(); // preferred backend → Promise<{ session, backend }>

async function createSession(modelUrl, preferred) {
  const attempts = preferred ? [preferred] : hasWebGpu ? ['webgpu', 'wasm'] : ['wasm'];
  const failures = [];
  for (const provider of attempts) {
    try {
      const session = await ort.InferenceSession.create(modelUrl, {
        executionProviders: [provider],
        logSeverityLevel: LOG_ERRORS_ONLY,
      });
      return { session, backend: provider };
    } catch (error) {
      failures.push(`${provider}: ${error?.message ?? error}`);
    }
  }
  throw new Error(`Could not start the AI model (${failures.join(' | ')})`);
}

function getSession(modelUrl, preferred) {
  const key = preferred ?? 'auto';
  if (!sessions.has(key)) {
    const pending = createSession(modelUrl, preferred).catch((error) => {
      sessions.delete(key); // allow a retry on the next song
      throw error;
    });
    sessions.set(key, pending);
  }
  return sessions.get(key);
}

async function analyse({ id, signal, modelUrl, backend: preferred }) {
  const started = performance.now();
  const report = (stage, progress) => self.postMessage({ id, stage, progress });

  report('loading', 0);
  const sessionReady = getSession(modelUrl, preferred);
  const spect = logMelSpectrogram(signal, (f) => report('spectrogram', f * SPECT_SHARE));
  const { session, backend } = await sessionReady;

  const starts = chunkStarts(spect.frames);
  const predictions = [];
  for (const [i, start] of starts.entries()) {
    const chunk = chunkAt(spect, start);
    const input = new ort.Tensor('float32', chunk.data, [1, chunk.frames, spect.bins]);
    const output = await session.run({ spect: input });
    predictions.push({ beat: output.beat.data, downbeat: output.downbeat.data });
    report('model', SPECT_SHARE + (1 - SPECT_SHARE) * ((i + 1) / starts.length));
  }

  const logits = aggregateChunks(predictions, starts, spect.frames);
  const { beats, downbeats } = postprocessMinimal(logits.beat, logits.downbeat);
  self.postMessage({ id, done: true, beats, downbeats, backend, ms: Math.round(performance.now() - started) });
}

self.onmessage = (e) => {
  analyse(e.data).catch((error) => self.postMessage({ id: e.data.id, error: String(error?.message ?? error) }));
};
