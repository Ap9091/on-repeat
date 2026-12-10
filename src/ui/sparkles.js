// Satin-black background scattered with icy crystals: tiny ice-white specks,
// four-point glints and small faceted diamonds. Calmer behind the content
// column so text stays readable, brighter toward the edges and the bottom.

const AREA_PER_SPARKLE = 1100;
const MAX_SPARKLES = 1600;
const GEM_CHANCE = 0.03;
const GLINT_CHANCE = 0.04;
const FRAME_MS = 1000 / 30;
const CONTENT_HALF_WIDTH = 400;
const CONTENT_DIM = 0.3;
const ICE = ['#ffffff', '#e6f6ff', '#bfe6ff', '#9fd4f5'];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function makeCrystal(w, h) {
  const roll = Math.random();
  const kind = roll < GEM_CHANCE ? 'gem' : roll < GEM_CHANCE + GLINT_CHANCE ? 'glint' : 'dot';
  const x = Math.random() * w;
  const fromCenter = Math.abs(x - w / 2);
  const dim = fromCenter < CONTENT_HALF_WIDTH ? CONTENT_DIM + (1 - CONTENT_DIM) * (fromCenter / CONTENT_HALF_WIDTH) ** 2 : 1;
  return {
    x,
    y: h * (1 - Math.random() ** 1.4),
    kind,
    size: kind === 'gem' ? 2.5 + Math.random() * 3.5 : kind === 'glint' ? 2 + Math.random() * 4 : 0.35 + Math.random() ** 2.4 * 1.2,
    base: (0.35 + Math.random() * 0.65) * dim,
    speed: 0.5 + Math.random() * 2,
    phase: Math.random() * Math.PI * 2,
    angle: (Math.random() - 0.5) * 0.6,
    color: pick(ICE),
  };
}

function drawDot(ctx, c, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = c.color;
  ctx.beginPath();
  ctx.arc(c.x, c.y, c.size, 0, Math.PI * 2);
  ctx.fill();
}

function drawGlint(ctx, c, alpha) {
  const s = c.size;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = c.color;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(c.x - s, c.y);
  ctx.lineTo(c.x + s, c.y);
  ctx.moveTo(c.x, c.y - s * 1.3);
  ctx.lineTo(c.x, c.y + s * 1.3);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(c.x, c.y, 0.8, 0, Math.PI * 2);
  ctx.fill();
}

/** A tiny brilliant-cut diamond seen from the side: table, crown and pavilion. */
function drawGem(ctx, c, alpha) {
  const s = c.size;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.angle);
  ctx.globalAlpha = alpha;
  const grad = ctx.createLinearGradient(-s, -s, s, s);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.45, '#bfe6ff');
  grad.addColorStop(1, '#2a4a60');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-s * 0.55, -s * 0.5); // table left
  ctx.lineTo(s * 0.55, -s * 0.5); // table right
  ctx.lineTo(s, -s * 0.1); // girdle right
  ctx.lineTo(0, s); // culet
  ctx.lineTo(-s, -s * 0.1); // girdle left
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(-s, -s * 0.1);
  ctx.lineTo(s, -s * 0.1);
  ctx.moveTo(-s * 0.2, -s * 0.1);
  ctx.lineTo(0, s);
  ctx.lineTo(s * 0.2, -s * 0.1);
  ctx.stroke();
  ctx.restore();
}

const DRAW = { dot: drawDot, glint: drawGlint, gem: drawGem };

/** Mount the crystal background on a fixed canvas. */
export function startSparkles(canvas) {
  const ctx = canvas.getContext('2d');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let crystals = [];
  let w = 0;
  let h = 0;
  let last = 0;

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    for (const c of crystals) {
      const twinkle = still ? 1 : 0.5 + 0.5 * Math.sin(t * 0.001 * c.speed + c.phase);
      DRAW[c.kind](ctx, c, c.base * twinkle);
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(MAX_SPARKLES, Math.round((w * h) / AREA_PER_SPARKLE));
    crystals = Array.from({ length: count }, () => makeCrystal(w, h));
    draw(0);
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
