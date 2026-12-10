// Satin-black background scattered with tiny rhinestone crystals, like a
// crystal-covered glove catching light: round stones with a bright pin of
// light, fine ice specks, a few glints and faint horizontal light streaks.
// Dimmed behind the content column so text stays readable.

const AREA_PER_CRYSTAL = 900;
const MAX_CRYSTALS = 2000;
const STONE_CHANCE = 0.32;
const GLINT_CHANCE = 0.02;
const FLASH_CHANCE = 0.3;
const STREAKS = 9;
const FRAME_MS = 1000 / 30;
const SPRITE_PX = 32;
const CONTENT_HALF_WIDTH = 420;
const CONTENT_DIM = 0.28;
const ICE = ['#ffffff', '#eef9ff', '#d3efff', '#b2def6'];
const STREAK_TINTS = ['rgba(190,230,255,', 'rgba(255,214,230,', 'rgba(255,246,214,'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Pre-render one rhinestone: dark rim, coloured body, white hot spot. */
function makeStoneSprite(color) {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_PX;
  canvas.height = SPRITE_PX;
  const g = canvas.getContext('2d');
  const r = SPRITE_PX / 2;
  const body = g.createRadialGradient(r * 0.82, r * 0.78, 0, r, r, r);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.28, color);
  body.addColorStop(0.72, 'rgba(78, 104, 124, 0.55)');
  body.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = body;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255, 255, 255, 0.95)';
  g.beginPath();
  g.arc(r * 0.74, r * 0.7, r * 0.17, 0, Math.PI * 2);
  g.fill();
  return canvas;
}

function dimFor(x, w) {
  const fromCenter = Math.abs(x - w / 2);
  if (fromCenter >= CONTENT_HALF_WIDTH) return 1;
  return CONTENT_DIM + (1 - CONTENT_DIM) * (fromCenter / CONTENT_HALF_WIDTH) ** 2;
}

function makeCrystal(w, h, spriteCount) {
  const roll = Math.random();
  const kind = roll < GLINT_CHANCE ? 'glint' : roll < GLINT_CHANCE + STONE_CHANCE ? 'stone' : 'speck';
  const x = Math.random() * w;
  const sizes = { glint: 1.6 + Math.random() * 2.4, stone: 1 + Math.random() ** 1.6 * 1.6, speck: 0.3 + Math.random() ** 2.4 * 0.9 };
  return {
    x,
    y: h * (1 - Math.random() ** 1.4),
    kind,
    size: sizes[kind],
    base: (0.4 + Math.random() * 0.6) * dimFor(x, w),
    speed: 0.5 + Math.random() * 2,
    phase: Math.random() * Math.PI * 2,
    flash: Math.random() < FLASH_CHANCE,
    sprite: Math.floor(Math.random() * spriteCount),
    color: pick(ICE),
  };
}

function makeStreak(w, h) {
  const y = h * (0.15 + Math.random() * 0.8);
  return {
    x: Math.random() * w,
    y,
    length: 30 + Math.random() * 90,
    alpha: (0.06 + Math.random() * 0.12) * dimFor(Math.random() * w, w),
    drift: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 10),
    tint: pick(STREAK_TINTS),
  };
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
}

function drawStreak(ctx, s, t, w) {
  const x = (((s.x + (t / 1000) * s.drift) % (w + s.length)) + w + s.length) % (w + s.length) - s.length;
  const grad = ctx.createLinearGradient(x, 0, x + s.length, 0);
  grad.addColorStop(0, `${s.tint}0)`);
  grad.addColorStop(0.5, `${s.tint}${s.alpha})`);
  grad.addColorStop(1, `${s.tint}0)`);
  ctx.globalAlpha = 1;
  ctx.fillStyle = grad;
  ctx.fillRect(x, s.y, s.length, 1);
}

/** Mount the crystal background on a fixed canvas. */
export function startSparkles(canvas) {
  const ctx = canvas.getContext('2d');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sprites = ICE.map(makeStoneSprite);
  let crystals = [];
  let streaks = [];
  let w = 0;
  let h = 0;
  let last = 0;

  function twinkle(c, t) {
    if (still) return 1;
    const wave = Math.sin(t * 0.001 * c.speed + c.phase);
    return c.flash ? 0.25 + 0.75 * Math.max(0, wave) ** 4 : 0.55 + 0.45 * wave;
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    streaks.forEach((s) => drawStreak(ctx, s, still ? 0 : t, w));
    for (const c of crystals) {
      const alpha = c.base * twinkle(c, t);
      if (c.kind === 'stone') {
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprites[c.sprite], c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
      } else if (c.kind === 'glint') {
        drawGlint(ctx, c, alpha);
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = c.color;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.size, 0, Math.PI * 2);
        ctx.fill();
      }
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
    const count = Math.min(MAX_CRYSTALS, Math.round((w * h) / AREA_PER_CRYSTAL));
    crystals = Array.from({ length: count }, () => makeCrystal(w, h, sprites.length));
    streaks = Array.from({ length: STREAKS }, () => makeStreak(w, h));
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
