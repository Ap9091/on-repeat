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

/** Static plot of the fade-out / fade-in gains across the blend. */
export function drawSeam(canvas, fadeMs) {
  const { ctx, w, h } = fitCanvas(canvas);
  const pad = 8;
  const top = 24;
  ctx.clearRect(0, 0, w, h);
  drawGrid(ctx, w, h, css(canvas, '--grid'));

  const plot = (gainKey, color, dashed) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(dashed ? [4, 4] : []);
    ctx.beginPath();
    for (let i = 0; i <= SEAM_STEPS; i++) {
      const t = i / SEAM_STEPS;
      const x = pad + t * (w - pad * 2);
      const y = h - pad - crossfadeGains(t)[gainKey] * (h - pad - top);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  plot('fadeOut', css(canvas, '--mute'), true);
  plot('fadeIn', css(canvas, '--ice'), false);
  ctx.setLineDash([]);

  ctx.fillStyle = css(canvas, '--mute');
  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.fillText('END → OUT', pad, 14);
  const label = `START → IN · ${fadeMs} ms`;
  ctx.fillText(label, w - pad - ctx.measureText(label).width, 14);
}
