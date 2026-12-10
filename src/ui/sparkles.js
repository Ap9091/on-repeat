// Full-screen background of tiny, bright crystal sparkles on near-black.
// Dense toward the bottom, scattered everywhere, gently twinkling.

const AREA_PER_SPARKLE = 650;
const MAX_SPARKLES = 2600;
const GLINT_CHANCE = 0.05;
const BOKEH_CHANCE = 0.02;
const FRAME_MS = 1000 / 30;

function makeSparkle(w, h) {
  // Bias toward the bottom like light catching a pile of crystals.
  const y = h * (1 - Math.random() ** 1.35);
  const roll = Math.random();
  const kind = roll < GLINT_CHANCE ? 'glint' : roll < GLINT_CHANCE + BOKEH_CHANCE ? 'bokeh' : 'dot';
  return {
    x: Math.random() * w,
    y,
    kind,
    size: kind === 'glint' ? 2.5 + Math.random() * 3.5 : kind === 'bokeh' ? 4 + Math.random() * 8 : 0.4 + Math.random() ** 2.2 * 1.5,
    base: kind === 'bokeh' ? 0.05 + Math.random() * 0.08 : 0.6 + Math.random() * 0.4,
    speed: 0.6 + Math.random() * 2.2,
    phase: Math.random() * Math.PI * 2,
    cool: Math.random() < 0.25, // a few with an icy blue tint
  };
}

function drawGlint(ctx, s, alpha) {
  const { x, y, size } = s;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 0.9, 0, Math.PI * 2);
  ctx.fill();
}

function drawDot(ctx, s, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = s.cool ? '#cfefff' : '#ffffff';
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
  ctx.fill();
}

function drawBokeh(ctx, s, alpha) {
  const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.size);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
  ctx.fill();
}

/** Mount the sparkle background on a fixed canvas. */
export function startSparkles(canvas) {
  const ctx = canvas.getContext('2d');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sparkles = [];
  let w = 0;
  let h = 0;
  let last = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(MAX_SPARKLES, Math.round((w * h) / AREA_PER_SPARKLE));
    sparkles = Array.from({ length: count }, () => makeSparkle(w, h));
    draw(0);
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    for (const s of sparkles) {
      const twinkle = still ? 1 : 0.55 + 0.45 * Math.sin(t * 0.001 * s.speed + s.phase);
      const alpha = s.base * twinkle;
      if (s.kind === 'glint') drawGlint(ctx, s, alpha);
      else if (s.kind === 'bokeh') drawBokeh(ctx, s, alpha);
      else drawDot(ctx, s, alpha);
    }
    ctx.globalAlpha = 1;
  }

  function loop(t) {
    if (t - last >= FRAME_MS) {
      last = t;
      draw(t);
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resize);
  resize();
  if (!still) requestAnimationFrame(loop);
}
