import { buildLoopPlan } from './loop.js';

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
    if (opts.loopStart != null) {
      node.loopStart = opts.loopStart;
      node.loopEnd = opts.loopEnd;
    }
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

  /**
   * Play the selection on repeat exactly as it will export: the intro once,
   * then the loop region forever (AudioBufferSourceNode loop points).
   * @param {{ endShift: number, joinOffset: number }} [seam] from planSeam
   */
  async function playLoop(buffer, selection, fadeSec, style = 'smooth', seam = null) {
    stop();
    const ac = context();
    await ac.resume();
    const rate = buffer.sampleRate;
    const startS = Math.round(selection.start * rate);
    const endS = Math.round(selection.end * rate) + (seam?.endShift ?? 0);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    const plan = buildLoopPlan(channels, startS, endS, fadeSec * rate, {
      style,
      sampleRate: rate,
      joinOffset: seam?.joinOffset ?? 0,
    });

    const total = plan.introLength + plan.length;
    const playable = ac.createBuffer(channels.length, total, rate);
    plan.loop.forEach((loop, c) => {
      const data = new Float32Array(total);
      data.set(plan.intro[c], 0);
      data.set(loop, plan.introLength);
      playable.copyToChannel(data, c);
    });
    start(playable, { loop: true, offset: 0, loopStart: plan.introLength / rate, loopEnd: total / rate });
    session = { mode: 'loop', startedAt: ac.currentTime, cycleSec: plan.length / rate, loopStart: selection.start };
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
