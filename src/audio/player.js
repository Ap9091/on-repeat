import { buildLoopCycle } from './loop.js';

/**
 * Plays either the whole song from a point, or the selected part on a
 * seamless loop (the same cycle the export uses, so what you hear is what you get).
 */
export function createPlayer() {
  const FFT_SIZE = 2048;
  let ctx = null;
  let analyser = null;
  let source = null;
  let session = null; // { mode, startedAt, offset, cycleSec, loopStart }

  function context() {
    if (!ctx) {
      ctx = new AudioContext();
      analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.78;
      analyser.connect(ctx.destination);
    }
    return ctx;
  }

  function stop() {
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // already stopped
      }
      source.disconnect();
    }
    source = null;
    session = null;
  }

  function start(audioBuffer, opts, onEnded) {
    const ac = context();
    const node = ac.createBufferSource();
    node.buffer = audioBuffer;
    node.loop = opts.loop;
    node.connect(analyser);
    node.onended = () => {
      if (source === node) {
        stop();
        onEnded?.();
      }
    };
    node.start(0, opts.offset);
    source = node;
  }

  async function playSong(buffer, from, onEnded) {
    stop();
    await context().resume();
    start(buffer, { loop: false, offset: from }, onEnded);
    session = { mode: 'song', startedAt: ctx.currentTime, offset: from };
  }

  async function playLoop(buffer, selection, fadeSec, style = 'smooth') {
    stop();
    const ac = context();
    await ac.resume();
    const rate = buffer.sampleRate;
    const startS = Math.round(selection.start * rate);
    const endS = Math.round(selection.end * rate);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    const { cycle, length } = buildLoopCycle(channels, startS, endS, fadeSec * rate, { style, sampleRate: rate });

    const loopBuffer = ac.createBuffer(cycle.length, length, rate);
    cycle.forEach((data, c) => loopBuffer.copyToChannel(data, c));
    start(loopBuffer, { loop: true, offset: 0 });
    session = { mode: 'loop', startedAt: ac.currentTime, cycleSec: length / rate, loopStart: selection.start };
  }

  /** Where in the song we are, for drawing the playhead. */
  function position() {
    if (!session || !ctx) return null;
    const elapsed = ctx.currentTime - session.startedAt;
    if (session.mode === 'song') return session.offset + elapsed;
    return session.loopStart + (elapsed % session.cycleSec);
  }

  return {
    playSong,
    playLoop,
    stop,
    position,
    mode: () => session?.mode ?? null,
    analyser: () => analyser,
    decode: (arrayBuffer) => context().decodeAudioData(arrayBuffer),
  };
}
