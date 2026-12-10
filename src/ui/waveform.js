import { computePeaks } from '../audio/loop.js';
import { formatTime } from '../format.js';
import { gridLines } from '../audio/beatgrid.js';

const HANDLE_HIT_PX = 12;
const CLICK_SLOP_PX = 4;
const MIN_SELECTION_SEC = 0.1;
const RULER_PX = 22;
const MIN_BEAT_PX = 6;
const MIN_BAR_PX = 5;
const BAR_LABEL_PX = 30;

/**
 * Canvas waveform with a draggable selection, beat grid and blend zones.
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   onSelect: (sel: {start:number,end:number}) => void,
 *   onSeek: (t:number) => void,
 *   snap?: (sel: {start:number,end:number}) => {start:number,end:number},
 * }} handlers
 */
export function createWaveform(canvas, { onSelect, onSeek, snap }) {
  const ctx = canvas.getContext('2d');
  let buffer = null;
  let peaks = null;
  let selection = null;
  let playhead = null;
  let drag = null;
  let overlay = { grid: null, blendSec: 0 };

  const css = (name) => getComputedStyle(canvas).getPropertyValue(name).trim();
  const width = () => canvas.clientWidth;
  const duration = () => (buffer ? buffer.duration : 1);
  const toX = (t) => (t / duration()) * width();
  const toTime = (x) => Math.min(duration(), Math.max(0, (x / width()) * duration()));

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    peaks = buffer ? computePeaks(buffer.getChannelData(0), Math.floor(width() / 3)) : null;
    draw();
  }

  function drawBars(h) {
    const mid = (h - RULER_PX) / 2;
    const barW = 2;
    const step = width() / peaks.min.length;
    const [muted, hot] = [css('--wave'), css('--accent')];
    for (let i = 0; i < peaks.min.length; i++) {
      const x = i * step;
      const t = toTime(x + step / 2);
      const inSel = selection && t >= selection.start && t <= selection.end;
      const amp = Math.max(Math.abs(peaks.min[i]), peaks.max[i]);
      const bar = Math.max(1.5, amp * mid * 0.92);
      ctx.fillStyle = inSel ? hot : muted;
      ctx.fillRect(x, mid - bar, barW, bar * 2);
    }
  }

  function drawRuler(h) {
    const every = [1, 2, 5, 10, 15, 30, 60].find((s) => (s / duration()) * width() > 64) || 60;
    ctx.fillStyle = css('--mute');
    ctx.font = '10px "JetBrains Mono", monospace';
    for (let t = 0; t <= duration(); t += every) {
      const x = toX(t);
      ctx.fillRect(x, h - RULER_PX, 1, 5);
      ctx.fillText(formatTime(t).replace(/\.\d+$/, ''), x + 4, h - 6);
    }
  }

  function drawSelection(h) {
    if (!selection) return;
    const [x1, x2] = [toX(selection.start), toX(selection.end)];
    const waveH = h - RULER_PX;
    ctx.fillStyle = css('--sel');
    ctx.fillRect(x1, 0, x2 - x1, waveH);
    ctx.fillStyle = css('--ink');
    for (const x of [x1, x2]) {
      ctx.fillRect(x - 1, 0, 2, waveH);
      ctx.beginPath();
      ctx.roundRect(x - 6, 0, 12, 18, 4);
      ctx.fill();
    }
  }

  function drawGrid(h) {
    const { grid } = overlay;
    if (!grid) return;
    const waveH = h - RULER_PX;
    const beatPx = toX(grid.period);
    const barPx = beatPx * 4;
    if (barPx < MIN_BAR_PX) return;
    const labelEvery = barPx >= BAR_LABEL_PX ? 1 : barPx * 4 >= BAR_LABEL_PX ? 4 : 16;
    const [beatColor, barColor, labelColor] = [css('--grid-beat'), css('--grid-bar'), css('--mute')];
    ctx.font = '9px "JetBrains Mono", monospace';
    for (const line of gridLines(grid, 0, duration())) {
      if (!line.bar && beatPx < MIN_BEAT_PX) continue;
      const x = Math.round(toX(line.t)) + 0.5;
      ctx.fillStyle = line.bar ? barColor : beatColor;
      ctx.fillRect(x - 0.5, 0, 1, waveH);
      const label = String(line.barNumber);
      const fits = x + 3 + ctx.measureText(label).width <= width();
      if (line.bar && fits && (line.barNumber - 1) % labelEvery === 0) {
        ctx.fillStyle = labelColor;
        ctx.fillText(label, x + 3, waveH - 6);
      }
    }
  }

  /** Shade where the blend happens: around the end (fading out) and the start (fading in). */
  function drawBlend(h) {
    if (!selection || !overlay.blendSec) return;
    const half = overlay.blendSec / 2;
    ctx.fillStyle = css('--blend');
    for (const t of [selection.start, selection.end]) {
      const x1 = toX(Math.max(0, t - half));
      const x2 = toX(Math.min(duration(), t + half));
      ctx.fillRect(x1, 0, Math.max(1, x2 - x1), h - RULER_PX);
    }
  }

  function drawPlayhead(h) {
    if (playhead == null) return;
    ctx.fillStyle = css('--ink');
    ctx.fillRect(toX(playhead) - 1, 0, 2, h - RULER_PX);
  }

  function draw() {
    const h = canvas.clientHeight;
    ctx.clearRect(0, 0, width(), h);
    if (!peaks) return;
    drawGrid(h);
    drawSelection(h);
    drawBlend(h);
    drawBars(h);
    drawRuler(h);
    drawPlayhead(h);
  }

  function hitTest(x) {
    if (!selection) return 'new';
    if (Math.abs(x - toX(selection.start)) <= HANDLE_HIT_PX) return 'start';
    if (Math.abs(x - toX(selection.end)) <= HANDLE_HIT_PX) return 'end';
    if (x > toX(selection.start) && x < toX(selection.end)) return 'move';
    return 'new';
  }

  function nextSelection(x) {
    const t = toTime(x);
    const { mode, originX, origin } = drag;
    if (mode === 'start') return { start: Math.min(t, origin.end - MIN_SELECTION_SEC), end: origin.end };
    if (mode === 'end') return { start: origin.start, end: Math.max(t, origin.start + MIN_SELECTION_SEC) };
    if (mode === 'move') {
      const len = origin.end - origin.start;
      const start = Math.min(duration() - len, Math.max(0, origin.start + toTime(x) - toTime(originX)));
      return { start, end: start + len };
    }
    const anchor = toTime(originX);
    return { start: Math.min(anchor, t), end: Math.max(anchor, t) };
  }

  const localX = (e) => e.clientX - canvas.getBoundingClientRect().left;

  canvas.addEventListener('pointerdown', (e) => {
    if (!buffer) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { mode: hitTest(localX(e)), originX: localX(e), origin: selection, moved: false };
  });

  canvas.addEventListener('pointermove', (e) => {
    const x = localX(e);
    if (!drag) {
      const mode = buffer ? hitTest(x) : 'none';
      canvas.style.cursor = mode === 'start' || mode === 'end' ? 'ew-resize' : mode === 'move' ? 'grab' : 'crosshair';
      return;
    }
    if (!drag.moved && Math.abs(x - drag.originX) < CLICK_SLOP_PX) return;
    drag = { ...drag, moved: true };
    const raw = nextSelection(x);
    const sel = snap ? snap(raw) : raw;
    if (sel.end - sel.start >= MIN_SELECTION_SEC) {
      selection = sel;
      draw();
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const wasClick = !drag.moved;
    drag = null;
    if (wasClick) onSeek(toTime(localX(e)));
    else if (selection) onSelect(selection);
  });

  new ResizeObserver(resize).observe(canvas);

  return {
    setBuffer(next) {
      buffer = next;
      selection = null;
      playhead = null;
      resize();
    },
    setSelection(sel) {
      selection = sel;
      draw();
    },
    setOverlay(next) {
      overlay = next;
      draw();
    },
    setPlayhead(t) {
      playhead = t;
      draw();
    },
  };
}
