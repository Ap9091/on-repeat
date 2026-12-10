// Two small technical displays: a live log-frequency spectrum analyzer and
// the equal-power crossfade curve used at the loop seam.

import { crossfadeGains } from '../audio/loop.js';

const BANDS = 64;
const MIN_HZ = 30;
const MAX_HZ = 16000;
const SEAM_STEPS = 64;

function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

const css = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();

function drawGrid(ctx, w, h, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < 4; i++) {
    const y = Math.round((h * i) / 4) + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
}

/** Live spectrum: 64 log-spaced bands with peak-hold caps. */
export function createSpectrum(canvas, getAnalyser) {
  let bins = null;
  let peaks = new Float32Array(BANDS);

  function bandEdges(sampleRate, binCount) {
    const nyquist = sampleRate / 2;
    return Array.from({ length: BANDS + 1 }, (_, i) => {
      const hz = MIN_HZ * (MAX_HZ / MIN_HZ) ** (i / BANDS);
      return Math.min(binCount - 1, Math.round((hz / nyquist) * binCount));
    });
  }

  function levels(analyser) {
    if (!bins || bins.length !== analyser.frequencyBinCount) bins = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(bins);
    const edges = bandEdges(analyser.context.sampleRate, bins.length);
    return Array.from({ length: BANDS }, (_, b) => {
      let max = 0;
      for (let i = edges[b]; i <= Math.max(edges[b], edges[b + 1] - 1); i++) max = Math.max(max, bins[i]);
      return max / 255;
    });
  }

  return function draw(isPlaying) {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.clearRect(0, 0, w, h);
    drawGrid(ctx, w, h, css(canvas, '--grid'));
    const analyser = getAnalyser();
    const values = analyser && isPlaying ? levels(analyser) : new Array(BANDS).fill(0);
    peaks = peaks.map((p, i) => Math.max(values[i], p - 0.012));

    const slot = w / BANDS;
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, css(canvas, '--ice-deep'));
    grad.addColorStop(1, css(canvas, '--ice'));
    values.forEach((v, i) => {
      const barH = Math.max(1, v * (h - 4));
      ctx.fillStyle = grad;
      ctx.fillRect(i * slot + 1, h - barH, slot - 2, barH);
      ctx.fillStyle = css(canvas, '--ink');
      ctx.fillRect(i * slot + 1, h - Math.max(2, peaks[i] * (h - 4)) - 2, slot - 2, 1.5);
    });
  };
}

/**
 * Plot of the seam: highs crossfade (adaptive law for correlation r); in DJ
 * mode the bass is drawn as a hard swap at the midpoint.
 * @param {HTMLCanvasElement} canvas
 * @param {{ fadeMs: number, style: 'smooth' | 'dj', correlation: number }} seam
 */
export function drawSeam(canvas, { fadeMs, style, correlation }) {
  const { ctx, w, h } = fitCanvas(canvas);
  const pad = 8;
  const top = 24;
  const bottom = style === 'dj' ? 18 : pad;
  ctx.clearRect(0, 0, w, h);
  drawGrid(ctx, w, h, css(canvas, '--grid'));
  const xAt = (t) => pad + t * (w - pad * 2);
  const yAt = (gain) => h - bottom - gain * (h - bottom - top);

  const plot = (gainAt, color, dash, width = 2) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    for (let i = 0; i <= SEAM_STEPS; i++) {
      const t = i / SEAM_STEPS;
      if (i === 0) ctx.moveTo(xAt(t), yAt(gainAt(t)));
      else ctx.lineTo(xAt(t), yAt(gainAt(t)));
    }
    ctx.stroke();
  };
  plot((t) => crossfadeGains(t, correlation).fadeOut, css(canvas, '--mute'), [4, 4]);
  plot((t) => crossfadeGains(t, correlation).fadeIn, css(canvas, '--ice'), []);
  if (style === 'dj') {
    plot((t) => (t < 0.5 ? 1 : 0), 'rgba(255, 255, 255, 0.35)', [2, 3], 1);
    plot((t) => (t < 0.5 ? 0 : 1), 'rgba(255, 255, 255, 0.85)', [], 1);
  }
  ctx.setLineDash([]);

  ctx.fillStyle = css(canvas, '--mute');
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.fillText('END ↘ OUT', pad, 14);
  const label = `IN ↗ START · ${fadeMs} ms`;
  ctx.fillText(label, w - pad - ctx.measureText(label).width, 14);
  if (style === 'dj') ctx.fillText('BASS < 150 Hz SWAPS AT CENTRE', pad, h - 4);
}
