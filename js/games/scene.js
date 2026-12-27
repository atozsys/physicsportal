// Animated pictures of the class games, drawn on one canvas. Own characters and
// scenery; nothing is loaded. createScene() keeps drawing until stop();
// play(events) shows one round (events from rules.js) and resolves when it is over.
import { play as snd } from './sound.js';
import { ranking } from './rules.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const out = (t) => 1 - (1 - t) ** 3;
const rnd = (a, b) => a + Math.random() * (b - a);
const CONFETTI = ['#ff2d78', '#12c8b0', '#ffb627', '#7c5cff', '#38a3ff', '#ffffff'];

// Corner points of a badge shape around 0,0 (radius 1).
export function shapePoints(kind) {
  const ring = (n, f) => Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (i / n) * TAU; const r = f ? f(i) : 1; return [Math.cos(a) * r, Math.sin(a) * r]; });
  switch (kind) {
    case 'triangle': return ring(3);
    case 'square': return [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]];
    case 'star': return ring(10, (i) => (i % 2 ? 0.45 : 1));
    case 'hexagon': return ring(6);
    case 'diamond': return [[0, -1], [0.72, 0], [0, 1], [-0.72, 0]];
    case 'heart': return Array.from({ length: 36 }, (_, i) => { const t = Math.PI + (i / 36) * TAU; return [(16 * Math.sin(t) ** 3) / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17]; });
    case 'drop': return Array.from({ length: 36 }, (_, i) => { const t = (i / 36) * TAU; return [Math.sin(t) * Math.sin(t / 2) ** 1.5 * 0.85, -Math.cos(t)]; });
    default: return ring(40);
  }
}
function tracePath(c, pts, x, y, r) { c.beginPath(); pts.forEach(([a, b], i) => (i ? c.lineTo(x + a * r, y + b * r) : c.moveTo(x + a * r, y + b * r))); c.closePath(); }
export const drawShape = (c, kind, x, y, r) => tracePath(c, shapePoints(kind), x, y, r);
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

// A player. (x, y) = the ground under the feet, s = height.
// pose: '' | 'run' | 'cheer' | 'zap' | 'fall' | 'ghost' | 'pull' | 'scared'
export function drawPlayer(c, x, y, s, side, { pose = '', t = 0, dir = 1, rot = 0, squash = 1 } = {}) {
  c.save(); c.translate(x, y); if (rot) { c.translate(0, -s / 2); c.rotate(rot); c.translate(0, s / 2); } c.scale(dir * (2 - squash), squash);
  const ghost = pose === 'ghost'; const w = s * 0.56; const step = pose === 'run' ? Math.sin(t * 16) : 0;
  const lift = pose === 'cheer' ? Math.abs(Math.sin(t * 7)) * s * 0.22 : ghost ? s * 0.18 + Math.sin(t * 2.4) * s * 0.05 : pose === 'run' ? Math.abs(step) * s * 0.06 : 0;
  if (!ghost && pose !== 'fall') { c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 0, w * 0.55, s * 0.05, 0, 0, TAU); c.fill(); }
  c.translate(0, -lift); if (ghost) c.globalAlpha *= 0.62;
  const main = ghost ? '#dfe6ff' : pose === 'zap' ? '#1b1530' : side.color;
  const dark = 'rgba(0,0,0,.22)';
  // legs, or a wavy ghost hem
  if (!ghost) {
    c.lineCap = 'round'; c.lineWidth = s * 0.13; c.strokeStyle = main;
    for (const k of [-1, 1]) { const sw = pose === 'fall' ? k * 0.12 * s : k * step * s * 0.16; c.beginPath(); c.moveTo(k * w * 0.2, -s * 0.25); c.lineTo(k * w * 0.2 + sw, -s * 0.05 - (pose === 'run' ? Math.max(0, k * step) * s * 0.08 : 0)); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(k * w * 0.2 + sw + s * 0.03, -s * 0.03, s * 0.1, s * 0.05, 0, 0, TAU); c.fill(); }
  }
  // arms
  c.lineCap = 'round'; c.lineWidth = s * 0.1; c.strokeStyle = main;
  for (const k of [-1, 1]) {
    c.beginPath(); c.moveTo(k * w * 0.42, -s * 0.46);
    if (pose === 'cheer' || pose === 'fall' || pose === 'scared') c.lineTo(k * w * 0.8, -s * (0.82 + 0.06 * Math.sin(t * 14 + k)));
    else if (pose === 'pull') c.lineTo(w * 0.85, -s * 0.42); else c.lineTo(k * w * 0.62, -s * (0.3 + 0.1 * step * k));
    c.stroke();
  }
  // body
  c.fillStyle = main; rr(c, -w / 2, -s, w, s * 0.86, [w * 0.5, w * 0.5, w * 0.28, w * 0.28]); c.fill();
  if (ghost) { c.beginPath(); for (let i = 0; i <= 6; i++) c.arc(-w / 2 + (i / 6) * w, -s * 0.14, w / 11, 0, Math.PI); c.fill(); }
  c.save(); rr(c, -w / 2, -s, w, s * 0.86, [w * 0.5, w * 0.5, w * 0.28, w * 0.28]); c.clip(); c.fillStyle = dark; c.fillRect(-w / 2, -s, w * 0.13, s); c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(w * 0.34, -s, w * 0.1, s); c.restore();
  // face
  c.fillStyle = pose === 'zap' ? '#fff' : '#ffe9d6'; rr(c, -w * 0.33, -s * 0.88, w * 0.7, s * 0.3, s * 0.13); c.fill();
  c.fillStyle = '#1b1530'; c.strokeStyle = '#1b1530'; c.lineWidth = Math.max(1, s * 0.025);
  const ey = -s * 0.75;
  for (const ex of [-w * 0.13, w * 0.18]) {
    if (pose === 'zap' || pose === 'ghost') { const d = s * 0.035; c.beginPath(); c.moveTo(ex - d, ey - d); c.lineTo(ex + d, ey + d); c.moveTo(ex + d, ey - d); c.lineTo(ex - d, ey + d); c.stroke(); } else { c.beginPath(); c.arc(ex, ey, s * (pose === 'scared' || pose === 'fall' ? 0.045 : 0.032), 0, TAU); c.fill(); }
  }
  c.beginPath();
  if (pose === 'cheer') { c.arc(w * 0.03, -s * 0.69, s * 0.05, 0, Math.PI); c.fill(); } else if (pose === 'scared' || pose === 'fall' || pose === 'zap') { c.ellipse(w * 0.03, -s * 0.65, s * 0.03, s * 0.04, 0, 0, TAU); c.fill(); } else if (ghost) { c.arc(w * 0.03, -s * 0.62, s * 0.04, Math.PI, 0); c.stroke(); } else { c.arc(w * 0.03, -s * 0.69, s * 0.035, 0.2, Math.PI - 0.2); c.stroke(); }
  // badge
  if (dir < 0) c.scale(-1, 1);
  c.fillStyle = ghost ? side.color : '#fff'; drawShape(c, side.shape, 0, -s * 0.36, s * 0.11); c.fill();
  if (ghost) { c.strokeStyle = '#ffe27a'; c.lineWidth = s * 0.04; c.beginPath(); c.ellipse(0, -s * 1.1, w * 0.36, s * 0.05, 0, 0, TAU); c.stroke(); }
  c.restore();
}

// The giant watching owl. turn: 0 = looks at the players, 1 = looks away.
function drawOwl(c, x, y, s, { turn = 0, eyes = 0, t = 0 }) {
  c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 0, s * 0.42, s * 0.05, 0, 0, TAU); c.fill();
  c.fillStyle = '#ffb627'; for (const k of [-1, 1]) for (const j of [-1, 0, 1]) { c.beginPath(); c.ellipse(k * s * 0.16 + j * s * 0.05, -s * 0.02, s * 0.03, s * 0.045, 0, 0, TAU); c.fill(); }
  const g = c.createLinearGradient(0, -s, 0, 0); g.addColorStop(0, '#ff6aa5'); g.addColorStop(1, '#c2185b');
  c.fillStyle = g; rr(c, -s * 0.34, -s * 0.66, s * 0.68, s * 0.64, s * 0.3); c.fill();
  c.fillStyle = '#ffe0ec'; c.beginPath(); c.ellipse(0, -s * 0.27, s * 0.2, s * 0.22, 0, 0, TAU); c.fill();
  c.strokeStyle = '#ff9dc2'; c.lineWidth = s * 0.012; for (let r = 0; r < 3; r++) for (let i = -1; i <= 1; i++) { c.beginPath(); c.arc(i * s * 0.1 + (r % 2) * s * 0.05, -s * 0.36 + r * s * 0.09, s * 0.04, 0, Math.PI); c.stroke(); }
  c.fillStyle = '#a3124c'; for (const k of [-1, 1]) { c.beginPath(); c.ellipse(k * s * 0.33, -s * 0.36, s * 0.07, s * 0.22, k * 0.15, 0, TAU); c.fill(); }
  // head turns like a real owl's
  const look = Math.cos(turn * Math.PI);
  c.translate(0, -s * 0.74 + Math.sin(t * 2) * s * 0.006);
  c.fillStyle = '#e83e86'; rr(c, -s * 0.33, -s * 0.24, s * 0.66, s * 0.44, s * 0.2); c.fill();
  for (const k of [-1, 1]) { c.beginPath(); c.moveTo(k * s * 0.3, -s * 0.12); c.lineTo(k * s * 0.31, -s * 0.36); c.lineTo(k * s * 0.1, -s * 0.23); c.fill(); }
  if (look > 0) {
    const sh = Math.sin(turn * Math.PI) * s * 0.25;
    for (const k of [-1, 1]) {
      const ex = k * s * 0.135 * look - sh;
      c.fillStyle = '#fff'; c.beginPath(); c.ellipse(ex, -s * 0.03, s * 0.125 * look, s * 0.125, 0, 0, TAU); c.fill();
      c.fillStyle = eyes ? '#ff1744' : '#1b1530'; if (eyes) { c.shadowColor = '#ff1744'; c.shadowBlur = s * 0.12 * eyes; }
      c.beginPath(); c.ellipse(ex - s * 0.025 * look, -s * 0.02, s * 0.065 * look, s * 0.065, 0, 0, TAU); c.fill(); c.shadowBlur = 0;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(ex - s * 0.045 * look, -s * 0.045, s * 0.018, 0, TAU); c.fill();
    }
    c.fillStyle = '#ffb627'; c.beginPath(); c.moveTo(-sh - s * 0.045, s * 0.05); c.lineTo(-sh + s * 0.045, s * 0.05); c.lineTo(-sh, s * 0.13); c.fill();
  } else { c.strokeStyle = '#c2185b'; c.lineWidth = s * 0.02; for (let i = -1; i <= 1; i++) { c.beginPath(); c.arc(i * s * 0.12, -s * 0.02, s * 0.06, 0, Math.PI); c.stroke(); } }
  c.restore();
}

// The monster of the co-op game. hp 0..1, hit 0..1 = flash, mouth 0..1 = open.
function drawMonster(c, x, y, s, { t = 0, hp = 1, hit = 0, mouth = 0, gone = 0 }) {
  if (gone >= 1) return; c.save(); c.translate(x, y); c.scale(1 + gone * 0.4, (1 - gone) * (1 + Math.sin(t * 2.2) * 0.02)); c.globalAlpha = 1 - gone * 0.6;
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, 0, s * 0.46, s * 0.06, 0, 0, TAU); c.fill();
  const main = hit > 0.05 ? '#ffffff' : hp > 0.5 ? '#7c3cff' : hp > 0.2 ? '#b02fd0' : '#e0305f';
  c.strokeStyle = main; c.lineCap = 'round'; c.lineWidth = s * 0.075;
  for (let i = 0; i < 6; i++) { const k = i < 3 ? -1 : 1; const j = i % 3; c.beginPath(); c.moveTo(k * s * 0.25, -s * (0.2 + j * 0.13)); c.quadraticCurveTo(k * s * (0.52 + j * 0.04), -s * (0.1 + j * 0.2), k * s * (0.5 + 0.05 * Math.sin(t * 3 + i)), -s * (0.32 + j * 0.22 + 0.05 * Math.sin(t * 2.4 + i * 2))); c.stroke(); }
  c.fillStyle = main; c.beginPath(); c.moveTo(-s * 0.4, 0); c.bezierCurveTo(-s * 0.48, -s * 0.65, -s * 0.28, -s * 0.95, 0, -s * 0.95); c.bezierCurveTo(s * 0.28, -s * 0.95, s * 0.48, -s * 0.65, s * 0.4, 0); for (let i = 0; i < 5; i++) c.arc(s * (0.32 - i * 0.16), 0, s * 0.08, 0, Math.PI); c.fill();
  c.fillStyle = 'rgba(255,255,255,.14)'; for (const [a, b, r] of [[-0.22, -0.3, 0.05], [0.25, -0.24, 0.07], [0.2, -0.72, 0.04], [-0.26, -0.55, 0.035]]) { c.beginPath(); c.arc(a * s, b * s, r * s, 0, TAU); c.fill(); }
  c.fillStyle = '#ffe27a'; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(k * s * 0.12, -s * 0.9); c.quadraticCurveTo(k * s * 0.2, -s * 1.12, k * s * 0.33, -s * 1.1); c.quadraticCurveTo(k * s * 0.27, -s * 0.95, k * s * 0.24, -s * 0.8); c.fill(); }
  const eyes = [[-0.19, -0.64, 0.085], [0, -0.72, 0.125], [0.2, -0.64, 0.085]]; const angry = hp < 0.5 ? 0.35 : 0.15;
  for (const [a, b, r] of eyes) { c.fillStyle = '#fff'; c.beginPath(); c.arc(a * s, b * s, r * s, 0, TAU); c.fill(); c.fillStyle = '#1b1530'; c.beginPath(); c.arc((a - r * 0.35) * s, (b + r * 0.1) * s, r * s * 0.48, 0, TAU); c.fill(); c.fillStyle = main; c.beginPath(); c.arc(a * s, b * s, r * s * 1.05, Math.PI * (1 + angry * 0.5), Math.PI * (2 - angry * 0.5)); c.fill(); }
  const m = 0.05 + mouth * 0.13; c.fillStyle = '#2a0633'; c.beginPath(); c.ellipse(0, -s * 0.36, s * 0.2, s * m, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo((i * 0.07 - 0.03) * s, -s * (0.36 + m * 0.85)); c.lineTo((i * 0.07 + 0.03) * s, -s * (0.36 + m * 0.85)); c.lineTo(i * 0.07 * s, -s * (0.36 + m * 0.2)); c.fill(); }
  c.restore();
}
function drawRobot(c, x, y, s, k, arm) {
  c.save(); c.translate(x, y); c.fillStyle = '#5a6b8c'; c.fillRect(-s * 0.16, -s * 0.22, s * 0.11, s * 0.22); c.fillRect(s * 0.05, -s * 0.22, s * 0.11, s * 0.22); c.fillStyle = '#aebddb'; rr(c, -s * 0.23, -s * 0.66, s * 0.46, s * 0.46, s * 0.07); c.fill(); c.fillStyle = '#ffb627'; c.beginPath(); c.arc(0, -s * 0.42, s * 0.07, 0, TAU); c.fill();
  c.fillStyle = '#d6e0f3'; rr(c, -s * 0.19, -s * 0.98, s * 0.38, s * 0.28, s * 0.07); c.fill(); c.fillStyle = '#12243f'; rr(c, -s * 0.14, -s * 0.92, s * 0.28, s * 0.14, s * 0.05); c.fill(); c.fillStyle = '#5dffb4'; for (const e of [-1, 1]) { c.beginPath(); c.arc(e * s * 0.06, -s * 0.85, s * 0.03, 0, TAU); c.fill(); }
  c.strokeStyle = '#5a6b8c'; c.lineWidth = s * 0.03; c.beginPath(); c.moveTo(0, -s * 0.98); c.lineTo(0, -s * 1.1); c.stroke(); c.fillStyle = '#ff2d78'; c.beginPath(); c.arc(0, -s * 1.12, s * 0.035, 0, TAU); c.fill();
  c.lineWidth = s * 0.09; c.lineCap = 'round'; c.strokeStyle = '#8496b8'; c.beginPath(); c.moveTo(k * s * 0.2, -s * 0.55); c.lineTo(k * s * 0.42, -s * 0.55 + arm * s * 0.25); c.stroke(); c.restore(); return [x + k * s * 0.42, y - s * 0.55 + arm * s * 0.25];
}

export function createScene(canvas, g, { calm = false } = {}) {
  const LIVES = g.lives || 3;
  const c = canvas.getContext('2d'); let W = 10; let H = 10; let alive = true; let raf = 0; let shake = 0; let last = performance.now(); let now = 0;
  const parts = []; const tweens = new Set(); let fast = false;
  const view = new Map(g.sides.map((s) => [s.id, { at: s.steps, y: 0, x: 0, pose: '', rot: 0, hide: 0, cracks: 0, hearts: s.hearts }]));
  const owl = { turn: 0, eyes: 0 }; let sign = ''; let beams = []; let rope = 0; let dunk = 0; let broken = new Set(); let final = null; let label = null; let swing = 0; let rocksNow = []; const mon = { hit: 0, mouth: 0, gone: 0, hp: g.game === 'boss' ? g.boss / g.goal : 1 }; const shots = [];
  const fit = () => { const r = canvas.getBoundingClientRect(); const k = Math.min(2, devicePixelRatio || 1); W = Math.max(50, r.width); H = Math.max(50, r.height); canvas.width = W * k; canvas.height = H * k; c.setTransform(k, 0, 0, k, 0, 0); };
  const ro = new ResizeObserver(fit); ro.observe(canvas); fit();

  // A timed change; it also ends when the tab is in the background or the teacher skips.
  const tw = (ms, fn) => new Promise((done) => {
    const o = { t: 0, ms: fast ? 1 : ms, fn, end: () => { if (!tweens.delete(o)) return; clearTimeout(o.guard); fn?.(1); done(); } };
    o.guard = setTimeout(o.end, ms + 1500); tweens.add(o);
  });
  const sfx = (name) => { if (!fast) snd[name]?.(); };
  const burst = (x, y, n, make) => { if (fast) return; const m = calm ? Math.ceil(n / 3) : n; for (let i = 0; i < m && parts.length < 700; i++) parts.push({ x, y, vx: 0, vy: 0, g: 600, life: 1.2, size: 6, rot: rnd(0, 6), vr: rnd(-8, 8), kind: 'rect', color: '#fff', ...make(i) }); };
  const confetti = (x, y, n = 40, v = 420) => burst(x, y, n, () => { const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05); const k = rnd(0.3, 1) * v; return { vx: Math.cos(a) * k, vy: Math.sin(a) * k, color: CONFETTI[Math.floor(rnd(0, 6))], size: rnd(5, 10), life: rnd(1, 2) }; });
  const sparks = (x, y, color, n = 24) => burst(x, y, n, () => { const a = rnd(0, TAU); const k = rnd(80, 380); return { vx: Math.cos(a) * k, vy: Math.sin(a) * k, color, kind: 'spark', g: 200, life: rnd(0.3, 0.7), size: rnd(2, 4) }; });
  const smoke = (x, y, n = 12) => burst(x, y, n, () => ({ vx: rnd(-60, 60), vy: rnd(-90, -10), color: 'rgba(230,230,255,.5)', kind: 'dot', g: -40, life: rnd(0.5, 1), size: rnd(6, 16) }));
  const jolt = (n) => { if (!calm && !fast) shake = Math.max(shake, n); };
  const pop = (text, color) => { label = { text, color, t: 0 }; };

  // ---------- places ----------
  const n = g.sides.length; const idx = new Map(g.sides.map((s, i) => [s.id, i]));
  // More than 10 players: they share lanes and stand a little apart, so nobody gets tiny.
  const crowd = n > 10; const rows = crowd ? Math.min(n, g.game === 'glass' ? 6 : 9) : n; const rowOf = (i) => i % rows;
  const lanes = () => { const top = H * (g.game === 'owl' || g.game === 'jump' ? 0.42 : 0.24); const bot = H * 0.95; const lh = (bot - top) / rows; return { top, lh, size: Math.max(14, Math.min(lh * (crowd ? (g.game === 'glass' ? 1.05 : 1.35) : g.game === 'glass' ? 0.8 : 1.05), H * 0.2, W * 0.11)) }; };
  const track = () => { const a = nameRoom() ? Math.max(W * 0.12, Math.min(135, W * 0.3)) : W * (g.game === 'owl' ? 0.06 : 0.15); return g.game === 'owl' ? [a, W * 0.74] : g.game === 'jump' ? [a + W * 0.13, W * 0.86] : [a, W * 0.87]; };
  const nameRoom = () => !crowd && !columns && g.game !== 'boss' && lanes().lh >= 17;
  const columns = g.game === 'rocket' || g.game === 'lava';
  function spot(s) {
    const v = view.get(s.id);
    if (columns) { const i = idx.get(s.id); const room = W * 0.9; const cw = room / n; const size = Math.max(14, Math.min(cw * 0.95, H * 0.2, W * 0.11), crowd ? H * 0.1 : 0); const low = H * (crowd ? 0.86 : 0.8); return { x: W * 0.05 + cw * (i + 0.5) + v.x, y: lerp(low, H * (g.game === 'rocket' ? 0.34 : 0.3), v.at / g.goal) + v.y + (crowd ? (i % 3) * size * 0.25 : 0), s: size, v, cw }; }
    if (g.game === 'boss') { const i = idx.get(s.id); const r = Math.min(n, n > 20 ? 6 : n > 8 ? 5 : 4); const colsN = Math.ceil(n / r); const size = Math.max(16, Math.min(H * 0.21, r > 1 ? W * 0.2 : W, (W * 0.5) / colsN, (H * 0.62) / Math.min(r, 3))); const q = i % r; return { x: W * 0.07 + (Math.floor(i / r) + 0.5) * Math.min(size * 1.2, (W * 0.48) / colsN) + (q % 2) * size * (colsN === 1 ? 1.15 : 0.35) + v.x, y: lerp(H * 0.48, H * 0.93, r === 1 ? 0.7 : q / (r - 1)) + v.y, s: size, v }; } const [a, b] = track(); const L = lanes(); const i = idx.get(s.id);
    const k = Math.floor(i / rows); const per = Math.ceil(n / rows); const apart = crowd ? (k - (per - 1) / 2) * Math.min(L.size * 0.5, ((b - a) / g.goal) * 0.8 / per) : 0;
    return { x: lerp(a, b, v.at / g.goal) + v.x + apart, y: L.top + L.lh * (rowOf(i) + 0.85) + (crowd ? (k % 2) * L.lh * 0.12 : 0) + v.y, s: L.size, v };
  }
  function text(str, x, y, size, color = '#fff', align = 'center', weight = 700) { c.font = `${weight} ${size}px "Space Grotesk", system-ui, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = size * 0.22; c.strokeStyle = 'rgba(15,8,35,.75)'; c.strokeText(str, x, y); c.fillStyle = color; c.fillText(str, x, y); }
  const short = (s, k = 16) => (s.length > k ? `${s.slice(0, k - 1)}…` : s);
  function tag(s, x, y, size) { const v = view.get(s.id); const fs = Math.max(10, Math.min(17, lanes().lh * 0.3)); text(short(s.name), x, y, fs, '#fff', 'left'); if (g.game !== 'tug' && lanes().lh >= 34) text('♥'.repeat(Math.max(0, v.hearts)) + '♡'.repeat(Math.max(0, LIVES - v.hearts)), x, y + fs * 1.15, fs * 0.95, '#ff5c93', 'left'); return size; }

  // ---------- sceneries ----------
  function floaters(alpha) { c.lineWidth = 3; ['circle', 'triangle', 'square', 'circle', 'triangle', 'square', 'circle', 'triangle'].forEach((k, i) => { const x = ((i * 0.137 + 0.06 + now * 0.004 * (1 + (i % 3))) % 1.1) * W; const y = H * (0.08 + ((i * 0.37) % 0.8)) + Math.sin(now * 0.6 + i) * 10; c.globalAlpha = alpha; c.strokeStyle = CONFETTI[i % 5]; drawShape(c, k, x, y, 16 + (i % 4) * 9); c.stroke(); }); c.globalAlpha = 1; }
  function sky(a, b) { const q = c.createLinearGradient(0, 0, 0, H); q.addColorStop(0, a); q.addColorStop(1, b); c.fillStyle = q; c.fillRect(-20, -20, W + 40, H + 40); }

  function owlGame() {
    sky('#2b1055', '#ff7eb3'); floaters(0.14);
    c.fillStyle = '#ffd86b'; c.beginPath(); c.arc(W * 0.2, H * 0.17, H * 0.07, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 4; i++) { const x = ((i * 0.31 + now * 0.008) % 1.3) * W - W * 0.1; const y = H * (0.1 + (i % 3) * 0.07); c.beginPath(); c.ellipse(x, y, 46, 13, 0, 0, TAU); c.ellipse(x + 22, y - 9, 24, 13, 0, 0, TAU); c.fill(); }
    const L = lanes(); c.fillStyle = '#12866f'; c.fillRect(-20, L.top - H * 0.05, W + 40, H); for (let i = 0; i < rows; i++) { c.fillStyle = i % 2 ? '#17a589' : '#1abc9c'; c.fillRect(-20, L.top + i * L.lh, W + 40, L.lh + 1); }
    const [a, b] = track(); c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 2; for (let k = 0; k < g.goal; k++) { const x = lerp(a, b, k / g.goal); c.beginPath(); c.moveTo(x, L.top); c.lineTo(x, H); c.stroke(); }
    const q = 10; for (let y = L.top; y < H; y += q) for (let k = 0; k < 2; k++) { c.fillStyle = (Math.round((y - L.top) / q) + k) % 2 ? '#fff' : '#1b1530'; c.fillRect(b - q + k * q, y, q, q); }
    drawOwl(c, W * 0.88, H * 0.8, Math.min(H * 0.72, W * 0.3), { ...owl, t: now });
    if (sign) { c.save(); c.translate(W * 0.5, H * 0.15); const red = sign === 'RED LIGHT'; c.fillStyle = red ? '#d50000' : '#00a152'; rr(c, -150, -26, 300, 52, 26); c.fill(); text(sign, 0, 1, 27); c.restore(); }
    everyone();
    for (const m of beams) { c.globalAlpha = m.a; c.strokeStyle = '#ff1744'; c.shadowColor = '#ff1744'; c.shadowBlur = 18; c.lineWidth = 7; c.beginPath(); c.moveTo(m.x0, m.y0); c.lineTo(m.x, m.y); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); c.shadowBlur = 0; c.globalAlpha = 1; }
  }
  function everyone() {
    const room = nameRoom(); const best = ranking(g).slice(0, 5);
    for (const s of crowd ? [...g.sides].sort((x, y) => spot(x).y - spot(y).y) : g.sides) { const p = spot(s); if (p.v.hide) continue; drawPlayer(c, p.x, p.y, p.s, s, { pose: p.v.pose || (s.out ? 'ghost' : ''), t: now + idx.get(s.id), rot: p.v.rot }); }
    for (const s of g.sides) if (room || best.includes(s)) { const p = spot(s); const L = lanes(); if (room) tag(s, 8, L.top + L.lh * (idx.get(s.id) + 0.3), 12); else text(short(s.name, 12), p.x, p.y - p.s * 1.15, Math.max(11, H * 0.022)); }
  }
  function glassGame() {
    sky('#0b0620', '#3b0d5c'); floaters(0.35); const L = lanes(); const [a, b] = track(); const gap = (b - a) / g.goal;
    for (let i = 0; i < 16; i++) { const x = (i + 0.5) * (W / 16); const y = H * 0.1 + Math.sin((i / 16) * Math.PI) * 22; c.fillStyle = Math.sin(now * 3 + i) > 0 ? '#ffe27a' : '#a3701a'; c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill(); }
    c.fillStyle = '#12c8b0'; c.fillRect(-20, L.top, a - gap * 0.4 + 20, H); c.fillStyle = '#ff2d78'; c.fillRect(b - gap * 0.4, L.top, W, H);
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(-20, L.top, a - gap * 0.4 + 20, 8); c.fillRect(b - gap * 0.4, L.top, W, 8);
    g.sides.slice(0, rows).forEach((s, i) => {
      const y = L.top + L.lh * (i + 0.85); const v = view.get(s.id);
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(a - gap * 0.4, y + 4); c.lineTo(b - gap * 0.4, y + 4); c.stroke();
      for (let k = 1; k < g.goal; k++) {
        if (broken.has(`${s.id}:${k}`)) continue; const x = lerp(a, b, k / g.goal); const w = gap * 0.8; const hh = Math.min(L.lh * 0.34, 26); const done = !crowd && k <= Math.round(v.at);
        c.fillStyle = done ? `${s.color}aa` : 'rgba(160,220,255,.28)'; c.strokeStyle = done ? '#fff' : 'rgba(200,240,255,.7)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(x - w / 2 + 5, y - hh / 2); c.lineTo(x + w / 2 + 5, y - hh / 2); c.lineTo(x + w / 2 - 5, y + hh / 2); c.lineTo(x - w / 2 - 5, y + hh / 2); c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.moveTo(x - w * 0.2, y + hh * 0.3); c.lineTo(x + w * 0.05, y - hh * 0.3); c.stroke();
      }
    });
    everyone();
  }
  // Names (and lives) under each player: rockets, ropes and the monster game.
  function plates() {
    if (crowd) { for (const s of ranking(g).slice(0, 5)) { const p = spot(s); text(short(s.name, 12), p.x, p.y - p.s * 1.15, Math.max(11, H * 0.022)); } return; }
    for (const s of g.sides) { const p = spot(s); const v = p.v; const fs = columns ? Math.max(10, Math.min(18, p.cw * 0.13)) : Math.max(10, Math.min(16, p.s * 0.17)); const y = columns ? H * 0.94 : p.y + fs * 0.7; const x = columns ? p.x - v.x : p.x; const life = '♥'.repeat(Math.max(0, v.hearts)) + '♡'.repeat(Math.max(0, LIVES - v.hearts)); text(short(s.name, columns ? Math.max(7, Math.floor(p.cw / fs * 1.5)) : 12), x, y, fs); if (columns || p.s > 60) text(life, columns ? x : p.x, columns ? y + fs * 1.15 : p.y - p.s * 1.12, fs * 0.9, '#ff5c93'); }
  }
  function rocketGame() {
    sky('#050318', '#26105a'); for (let i = 0; i < 70; i++) { c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(now * 1.5 + i)); c.fillStyle = '#fff'; c.beginPath(); c.arc(((i * 0.7548777) % 1) * W, ((i * 0.5698403 + now * 0.006) % 1) * H * 0.92, 1 + (i % 3) * 0.7, 0, TAU); c.fill(); } c.globalAlpha = 1; floaters(0.15);
    const mr = Math.max(W * 0.62, H * 0.7); c.fillStyle = '#e8e6f3'; c.beginPath(); c.arc(W / 2, H * 0.13 - mr, mr, 0, TAU); c.fill(); c.fillStyle = '#c9c6dd'; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(W * (0.16 + i * 0.115), H * (0.025 + (i % 3) * 0.022), W * 0.028, H * 0.012, 0, 0, TAU); c.fill(); } text('THE MOON', W / 2, H * 0.05, Math.min(24, H * 0.04));
    c.fillStyle = '#17a589'; c.beginPath(); c.ellipse(W / 2, H * 1.06, W * 0.75, H * 0.22, 0, 0, TAU); c.fill();
    for (const s of g.sides) {
      const p = spot(s); const v = p.v; const z = p.s; const gone = v.pose === 'ghost' || (s.out && !v.pose); c.save(); c.translate(p.x, p.y); if (!crowd) { c.strokeStyle = 'rgba(255,255,255,.14)'; c.setLineDash([4, 9]); c.lineWidth = 2; c.beginPath(); c.moveTo(-v.x, H * 0.9 - p.y); c.lineTo(-v.x, H * 0.16 - p.y); c.stroke(); c.setLineDash([]); }
      c.rotate(v.rot); if (gone) c.globalAlpha = 0.45;
      if (v.pose === 'run' || (v.at > 0 && !gone && v.pose !== 'zap')) { const f = (v.pose === 'run' ? 1 : 0.35) * (0.8 + 0.3 * Math.random()); for (const [col, k] of [['#ff6b35', 1], ['#ffe27a', 0.6]]) { c.fillStyle = col; c.beginPath(); c.moveTo(-z * 0.13 * k, -z * 0.08); c.quadraticCurveTo(0, z * 0.75 * f * k, z * 0.13 * k, -z * 0.08); c.fill(); } }
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillStyle = s.color; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(k * z * 0.2, -z * 0.42); c.lineTo(k * z * 0.42, -z * 0.02); c.lineTo(k * z * 0.18, -z * 0.12); c.fill(); }
      c.fillStyle = '#f7f5ff'; c.beginPath(); c.moveTo(0, -z * 1.12); c.quadraticCurveTo(z * 0.3, -z * 0.75, z * 0.21, -z * 0.08); c.lineTo(-z * 0.21, -z * 0.08); c.quadraticCurveTo(-z * 0.3, -z * 0.75, 0, -z * 1.12); c.fill();
      c.fillStyle = s.color; c.beginPath(); c.moveTo(0, -z * 1.12); c.quadraticCurveTo(z * 0.15, -z * 0.95, z * 0.19, -z * 0.82); c.lineTo(-z * 0.19, -z * 0.82); c.quadraticCurveTo(-z * 0.15, -z * 0.95, 0, -z * 1.12); c.fill(); drawShape(c, s.shape, 0, -z * 0.21, z * 0.075); c.fill();
      c.fillStyle = '#241150'; c.beginPath(); c.arc(0, -z * 0.55, z * 0.155, 0, TAU); c.fill(); c.save(); c.beginPath(); c.arc(0, -z * 0.55, z * 0.14, 0, TAU); c.clip(); drawPlayer(c, 0, -z * 0.28, z * 0.4, s, { pose: v.pose === 'run' ? 'cheer' : v.pose === 'fall' ? 'scared' : v.pose || (s.out ? 'ghost' : ''), t: now }); c.restore(); c.strokeStyle = s.color; c.lineWidth = z * 0.035; c.beginPath(); c.arc(0, -z * 0.55, z * 0.155, 0, TAU); c.stroke(); c.restore();
      if (v.pose === 'run' && Math.random() < 0.5) smoke(p.x + rnd(-6, 6), p.y + z * 0.2, 1);
    }
    plates();
  }
  function lavaGame() {
    sky('#3a0d1e', '#8a2412'); floaters(0.12); c.fillStyle = '#2a0a14'; c.beginPath(); c.moveTo(-20, H); c.lineTo(-20, 0); c.lineTo(W * 0.05, 0); for (let i = 0; i <= 8; i++) c.lineTo(W * (i % 2 ? 0.03 : 0.06), (H * i) / 8); c.fill(); c.beginPath(); c.moveTo(W + 20, H); c.lineTo(W + 20, 0); c.lineTo(W * 0.95, 0); for (let i = 0; i <= 8; i++) c.lineTo(W * (i % 2 ? 0.97 : 0.94), (H * i) / 8); c.fill();
    const topY = H * 0.13; c.fillStyle = '#12c8b0'; c.fillRect(0, 0, W, topY - H * 0.03); c.fillStyle = '#0a8f7e'; for (let x = 0; x < W; x += 26) { c.beginPath(); c.arc(x + 13, topY - H * 0.03, 13, 0, Math.PI); c.fill(); } text('SAFE!', W / 2, H * 0.045, Math.min(28, H * 0.05));
    if (!crowd) for (const s of g.sides) { const p = spot(s); const x = p.x - p.v.x; c.strokeStyle = '#d9a866'; c.lineWidth = Math.max(3, p.s * 0.05); c.beginPath(); c.moveTo(x, topY - H * 0.02); for (let y = topY; y < H; y += 20) c.lineTo(x + Math.sin(y * 0.02 + now * 1.4 + idx.get(s.id)) * 3, y); c.stroke(); c.fillStyle = '#b07d3e'; for (let k = 0; k <= g.goal; k++) { c.beginPath(); c.arc(x, lerp(H * 0.8, H * 0.3, k / g.goal), p.s * 0.055, 0, TAU); c.fill(); } }
    for (const s of g.sides) { const p = spot(s); if (!p.v.hide) drawPlayer(c, p.x, p.y, p.s, s, { pose: p.v.pose || (s.out ? 'ghost' : 'scared'), t: p.v.pose ? now : now * 0.12 + idx.get(s.id), rot: p.v.rot }); }
    const ly = H * (0.9 - 0.05 * Math.min(1, g.asked / g.total)); const lg = c.createLinearGradient(0, ly, 0, H); lg.addColorStop(0, '#ffcf3f'); lg.addColorStop(0.3, '#ff6b1a'); lg.addColorStop(1, '#c2185b'); c.fillStyle = lg; c.beginPath(); c.moveTo(-20, H + 20); for (let x = -20; x <= W + 20; x += 14) c.lineTo(x, ly + Math.sin(x * 0.02 + now * 2) * 6 + Math.sin(x * 0.05 - now * 1.3) * 3); c.lineTo(W + 20, H + 20); c.fill();
    if (Math.random() < 0.12) parts.push({ x: rnd(0, W), y: ly, vx: rnd(-20, 20), vy: rnd(-150, -60), g: 60, life: rnd(0.8, 1.6), size: rnd(2, 5), rot: 0, vr: 0, kind: 'dot', color: '#ffcf3f' });
    for (const r of rocksNow) { c.fillStyle = '#6d4c41'; drawShape(c, 'hexagon', r.x, r.y ?? -50, r.r); c.fill(); c.strokeStyle = '#ff8a3d'; c.lineWidth = 3; c.stroke(); }
    plates();
  }
  function jumpGame() {
    sky('#0a2a5e', '#ff9d6b'); floaters(0.14); const L = lanes(); c.fillStyle = '#5b3fa8'; c.fillRect(-20, L.top - H * 0.05, W + 40, H); for (let i = 0; i < rows; i++) { c.fillStyle = i % 2 ? '#6f4fc4' : '#7d5cd6'; c.fillRect(-20, L.top + i * L.lh, W + 40, L.lh + 1); }
    const [a, b] = track(); c.fillStyle = '#ffe27a'; c.fillRect(b - 6, L.top, 12, H); text('🏁', b, L.top - H * 0.03, Math.min(34, H * 0.05)); c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 2; for (let k = 0; k < g.goal; k++) { const x = lerp(a, b, k / g.goal); c.beginPath(); c.moveTo(x, L.top); c.lineTo(x, H); c.stroke(); }
    // the rope goes over the players (behind them) and under their feet (in front)
    const an = swing || now * 1.5; const up = Math.cos(an); const rs = Math.min(H * 0.34, W * 0.16); const arm = Math.sin(an * 1) * 0.4 - up * 0.3; const A = drawRobot(c, Math.max(rs * 0.3, track()[0] - W * 0.1), H * 0.72, rs, 1, arm); const B2 = drawRobot(c, W * 0.955, H * 0.72, rs, -1, arm);
    const rope2 = () => { c.strokeStyle = '#ffe27a'; c.shadowColor = '#ffb627'; c.shadowBlur = 10; c.lineWidth = Math.max(4, H * 0.009); c.beginPath(); c.moveTo(...A); const my = up > 0 ? lerp(A[1], -H * 0.12, up) : lerp(A[1], H * 1.22, -up); c.quadraticCurveTo(W / 2, my, ...B2); c.stroke(); c.shadowBlur = 0; };
    if (Math.sin(an) > 0) rope2(); everyone(); if (Math.sin(an) <= 0) rope2();
  }
  const monAt = () => { const s = Math.min(H * 0.72, W * 0.36); return { x: W * 0.77, y: H * 0.93, s }; };
  function bossGame() {
    sky('#101036', '#5e1450'); floaters(0.2); c.fillStyle = '#2b1a5c'; c.beginPath(); c.moveTo(-20, H * 0.5); for (let i = 0; i <= 12; i++) c.lineTo((i / 12) * W, H * (i % 2 ? 0.4 : 0.5)); c.lineTo(W + 20, H * 0.5); c.lineTo(W + 20, H + 20); c.lineTo(-20, H + 20); c.fill(); c.fillStyle = '#3d2580'; c.fillRect(-20, H * 0.56, W + 40, H);
    const m = monAt(); drawMonster(c, m.x + (mon.hit ? rnd(-6, 6) : 0), m.y, m.s, { t: now, ...mon });
    const bw = W * 0.46; const bx = W * 0.5 - bw / 2; const by = H * 0.06; c.fillStyle = 'rgba(0,0,0,.45)'; rr(c, bx - 5, by - 5, bw + 10, 32, 16); c.fill(); c.fillStyle = mon.hp > 0.5 ? '#5dffb4' : mon.hp > 0.2 ? '#ffb627' : '#ff2d78'; if (mon.hp > 0.01) { rr(c, bx, by, bw * mon.hp, 22, 11); c.fill(); } text(`PROFESSOR ENTROPY  ${Math.max(0, Math.ceil(mon.hp * g.goal))}/${g.goal}`, W / 2, by + 12, Math.min(16, W * 0.024));
    for (const s of [...g.sides].sort((x, y) => spot(x).y - spot(y).y)) { const p = spot(s); drawPlayer(c, p.x, p.y, p.s, s, { pose: p.v.pose || (s.out ? 'ghost' : ''), t: now + idx.get(s.id), rot: p.v.rot }); }
    plates(); for (const q of shots) { const x = lerp(q.x0, q.x1, q.p); const y = lerp(q.y0, q.y1, q.p) - Math.sin(q.p * Math.PI) * H * 0.16; c.shadowColor = q.color; c.shadowBlur = 22; c.fillStyle = q.color; c.beginPath(); c.arc(x, y, q.r, 0, TAU); c.fill(); c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(x - q.r * 0.3, y - q.r * 0.3, q.r * 0.35, 0, TAU); c.fill(); }
  }
  const crew = (s) => Math.max(3, Math.min(6, s.players.length || 4));
  function tugGame() {
    sky('#140a33', '#4a1259'); floaters(0.22); const y = H * 0.66;
    c.fillStyle = 'rgba(255,240,190,.08)'; for (const k of [0.22, 0.78]) { c.beginPath(); c.moveTo(W * k - 20, 0); c.lineTo(W * k + 20, 0); c.lineTo(W * k + W * 0.2, y); c.lineTo(W * k - W * 0.2, y); c.fill(); }
    // slime pool
    const pw = W * 0.09; c.fillStyle = '#5bd41f'; c.beginPath(); c.moveTo(W / 2 - pw - 6, H); for (let x = -pw - 6; x <= pw + 6; x += 6) c.lineTo(W / 2 + x, H * 0.86 + Math.sin(x * 0.09 + now * 3) * 5); c.lineTo(W / 2 + pw + 6, H); c.fill();
    c.fillStyle = 'rgba(255,255,255,.4)'; for (let i = 0; i < 5; i++) { const p = (now * 0.5 + i * 0.21) % 1; c.beginPath(); c.arc(W / 2 + Math.sin(i * 9) * pw * 0.7, lerp(H * 0.98, H * 0.87, p), 5 * (1 - p) + 2, 0, TAU); c.fill(); }
    [[g.sides[0].color, -20, W / 2 - pw + 20], [g.sides[1].color, W / 2 + pw, W / 2 - pw + 20]].forEach(([col, x, w]) => { c.fillStyle = col; c.fillRect(x, y, w, H); c.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) c.fillRect(x + i * (w / 9), y + 14 + j * 34, w / 9, 34); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x, y, w, 7); });
    const [A, B] = g.sides; const s = Math.min(H * 0.26, W * 0.1); const mid = W / 2 + rope * W * 0.11; const strain = tweens.size ? 1 : 0.25; const wob = Math.sin(now * 5) * 3 * strain;
    const ry = y - s * 0.42; const gap = s * 0.62;
    c.strokeStyle = '#d9a866'; c.lineWidth = Math.max(5, s * 0.07); c.beginPath(); c.moveTo(mid - pw - s * 0.4 - gap * 6, ry + 6); c.lineTo(mid + wob, ry); c.lineTo(mid + pw + s * 0.4 + gap * 6, ry + 6); c.stroke();
    c.fillStyle = '#ff1744'; c.beginPath(); c.moveTo(mid + wob - 9, ry); c.lineTo(mid + wob + 9, ry); c.lineTo(mid + wob, ry + 32); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.setLineDash([5, 6]); c.lineWidth = 2; c.beginPath(); c.moveTo(W / 2, y - s * 1.1); c.lineTo(W / 2, y + 8); c.stroke(); c.setLineDash([]);
    [[A, -1], [B, 1]].forEach(([t, k]) => {
      if (!t) return; const v = view.get(t.id); const lose = dunk && dunk.loser === t.id;
      for (let i = crew(t) - 1; i >= 0; i--) {
        let x = mid + k * (pw + s * 0.45 + i * gap) + wob; let yy = y; let rot = k * 0.22 * (v.pose === 'pull' ? 1.5 : 1); let pose = v.pose === 'cheer' ? 'cheer' : 'pull';
        if (pose === 'cheer') rot = 0;
        if (lose) { const p = Math.max(0, Math.min(1, dunk.t * 2.2 - i * 0.2)); x = lerp(x, W / 2 + k * i * 6, p); yy = y - Math.sin(p * Math.PI) * s * 0.6 + p * p * H * 0.32; rot = -k * p * 3; pose = 'fall'; if (p >= 1) continue; }
        drawPlayer(c, x, yy, s, t, { pose, t: now + i * 0.3, dir: pose === 'pull' ? -k : 1, rot });
      }
      text(short(t.name, 18), W * (k < 0 ? 0.2 : 0.8), H * 0.14, Math.min(30, W * 0.04), t.color); text(String(t.steps), W * (k < 0 ? 0.2 : 0.8), H * 0.14 + Math.min(42, W * 0.06), Math.min(38, W * 0.055));
    });
  }
  function cookieGrid() { const cols = Math.max(1, Math.min(n, Math.ceil(Math.sqrt((n * W) / (H * 0.95))))); const rows = Math.ceil(n / cols); const cw = W / cols; const ch = (H * 0.93) / rows; return { cols, rows, cw, ch, r: Math.min(cw, ch * 0.82) * 0.38 }; }
  function cookieSpot(s) { const G = cookieGrid(); const i = idx.get(s.id); const row = Math.floor(i / G.cols); const inRow = Math.min(G.cols, n - row * G.cols); return { x: W / 2 + ((i % G.cols) - (inRow - 1) / 2) * G.cw, y: H * 0.05 + (row + 0.46) * G.ch, r: G.r }; }
  function cookieGame() {
    sky('#ffd3e6', '#b9f3e4');
    c.fillStyle = 'rgba(255,45,120,.12)'; for (let i = 0; i < 14; i++) for (let j = 0; j < 9; j++) if ((i + j) % 2) c.fillRect((i * W) / 14, (j * H) / 9, W / 14, H / 9);
    g.sides.forEach((s) => {
      const v = view.get(s.id); const p = cookieSpot(s); const r = p.r; const pts = shapePoints(s.shape); const sr = r * 0.52;
      c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(p.x + r * 0.05, p.y + r * 0.1, r * 1.16, r * 1.14, 0, 0, TAU); c.fill();
      const tin = c.createLinearGradient(p.x - r, p.y - r, p.x + r, p.y + r); tin.addColorStop(0, '#f4f6fb'); tin.addColorStop(0.5, '#9aa4b8'); tin.addColorStop(1, '#dde3ee'); c.fillStyle = tin; c.beginPath(); c.arc(p.x, p.y, r * 1.14, 0, TAU); c.fill(); c.fillStyle = '#6d768a'; c.beginPath(); c.arc(p.x, p.y, r * 1.02, 0, TAU); c.fill();
      if (!v.hide) {
        c.save(); c.translate(p.x + v.x, p.y + v.y); c.rotate(v.rot);
        const cook = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r); cook.addColorStop(0, '#f6bf66'); cook.addColorStop(1, '#c97f22'); c.fillStyle = cook; c.beginPath(); c.arc(0, 0, r * 0.94, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,240,200,.35)'; for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(Math.cos(i * 2.4) * r * 0.07 * i, Math.sin(i * 2.4) * r * 0.07 * i, r * 0.025, 0, TAU); c.fill(); }
        const done = v.at / g.goal; if (done >= 0.999) { c.fillStyle = `${s.color}`; tracePath(c, pts, 0, 0, sr); c.fill(); }
        c.strokeStyle = '#8d5310'; c.lineWidth = Math.max(2, r * 0.05); c.setLineDash([r * 0.07, r * 0.06]); tracePath(c, pts, 0, 0, sr); c.stroke(); c.setLineDash([]);
        // the carved part of the outline
        const all = [...pts, pts[0]]; const len = all.slice(1).map((q, i) => Math.hypot(q[0] - all[i][0], q[1] - all[i][1])); let left = len.reduce((a, b) => a + b, 0) * Math.min(1, done); let tip = [pts[0][0] * sr, pts[0][1] * sr];
        c.strokeStyle = '#fff6df'; c.shadowColor = s.color; c.shadowBlur = 12; c.lineWidth = Math.max(3, r * 0.075); c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(...tip);
        for (let i = 0; i < len.length && left > 0; i++) { const k = Math.min(1, left / len[i]); tip = [lerp(all[i][0], all[i + 1][0], k) * sr, lerp(all[i][1], all[i + 1][1], k) * sr]; c.lineTo(...tip); left -= len[i]; } if (done > 0) c.stroke(); c.shadowBlur = 0; v.tip = [p.x + tip[0], p.y + tip[1]];
        c.strokeStyle = '#5b3308'; c.lineWidth = Math.max(1.5, r * 0.025); for (let k = 0; k < LIVES - v.hearts; k++) { const a = 0.7 + k * 2.2; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94); for (let j = 1; j < 6; j++) c.lineTo(Math.cos(a + (j % 2 ? 0.13 : -0.1)) * r * (0.94 - j * 0.12), Math.sin(a + (j % 2 ? 0.13 : -0.1)) * r * (0.94 - j * 0.12)); c.stroke(); }
        if (v.pose === 'run') { c.strokeStyle = '#444c5e'; c.lineWidth = Math.max(2, r * 0.03); c.beginPath(); c.moveTo(...tip); c.lineTo(tip[0] + r * 0.4, tip[1] - r * 0.5); c.stroke(); c.fillStyle = s.color; c.beginPath(); c.arc(tip[0] + r * 0.4, tip[1] - r * 0.5, r * 0.07, 0, TAU); c.fill(); }
        c.restore();
      }
      const fs = Math.max(10, Math.min(22, r * 0.24)); text(short(s.name), p.x, p.y + r * 1.14 + fs * 0.8, fs); if (r > 45) text(`${s.steps}/${g.goal}`, p.x + r * 0.95, p.y - r * 0.95, fs * 0.9, '#ffe27a');
    });
  }

  // ---------- the end ----------
  function finale() {
    const F = final; sky('#0d0628', '#4a1259'); c.save(); c.translate(W / 2, H * 0.62);
    for (let i = 0; i < 16; i++) { c.rotate(TAU / 16); c.fillStyle = i % 2 ? 'rgba(255,45,120,.13)' : 'rgba(18,200,176,.13)'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, W, now * 0.12, now * 0.12 + TAU / 32); c.fill(); } c.restore(); floaters(0.3);
    if (!F.top.length && g.game === 'boss') { drawMonster(c, W / 2, H * 0.94, H * 0.72, { t: now * 2, hp: 1, mouth: Math.abs(Math.sin(now * 6)) }); return; }
    if (!F.top.length) { drawOwl(c, W / 2, H * 0.9, H * 0.62, { turn: 0, eyes: 1, t: now * 4 }); return; }
    // glass ball filling with coins
    const R = Math.min(H * 0.125, W * 0.11); const bx = W / 2; const by = H * 0.145 + Math.sin(now * 1.3) * 5; c.save(); c.beginPath(); c.arc(bx, by, R, 0, TAU); c.fillStyle = 'rgba(255,255,255,.08)'; c.fill(); c.clip(); const lvl = Math.min(0.85, F.t / 4);
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { const y = by + R - (j + 0.5) * R * 0.22; if ((by + R - y) / (2 * R) > lvl) continue; c.fillStyle = (i + j) % 3 ? '#ffc93c' : '#ffe27a'; c.beginPath(); c.ellipse(bx - R + (i + (j % 2) / 2) * R * 0.25, y, R * 0.12, R * 0.09, 0, 0, TAU); c.fill(); }
    c.restore(); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 3; c.beginPath(); c.arc(bx, by, R, 0, TAU); c.stroke(); c.beginPath(); c.arc(bx - R * 0.3, by - R * 0.3, R * 0.5, Math.PI, Math.PI * 1.4); c.stroke();
    if (F.t < 4.5 && !fast && Math.random() < 0.35) parts.push({ x: bx + rnd(-R, R) * 0.6, y: -10, vx: 0, vy: 100, g: 500, life: Math.max(0.3, Math.sqrt((by * 2) / 600)), size: 8, rot: 0, vr: 6, kind: 'coin', color: '#ffc93c' });
    const pw = Math.min(W * 0.24, 230); const cols = [[1, -1, 0.24], [2, 1, 0.17], [0, 0, 0.34]];
    for (const [k, side, hh] of cols) {
      const s = F.top[k]; if (!s) continue; const up = out(Math.max(0, Math.min(1, (F.t - (k === 0 ? 1.1 : 0.4 + (2 - k) * 0.25)) * 1.6))); const x = W / 2 + side * pw; const y = H - H * hh * up;
      c.fillStyle = s.color; c.fillRect(x - pw / 2 + 4, y, pw - 8, H); c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(x - pw / 2 + 4, y, pw - 8, 8); const same = F.win.has(s.id);
      text(same ? '1' : String(k + 1), x, y + H * 0.075, H * 0.075); const crewN = k === 0 && s.players.length > 1 ? Math.min(3, s.players.length) : 1; const sz = Math.min(H * 0.2, pw * 0.75) * (same ? 1.1 : 0.85);
      for (let i = 0; i < crewN; i++) drawPlayer(c, x + (i - (crewN - 1) / 2) * sz * 0.6, y, sz, s, { pose: same || k === 0 ? 'cheer' : '', t: now + i * 0.4 });
      text(short(s.name), x, y - sz * (same ? 1.38 : 1.15), Math.min(28, pw * 0.13));
    }
  }

  // ---------- loop ----------
  function frame(ts) {
    if (!alive) return; const dt = Math.min(0.05, (ts - last) / 1000); last = ts; now += dt;
    for (const o of [...tweens]) { o.t += dt * 1000; const p = Math.min(1, o.t / o.ms); if (p >= 1) o.end(); else o.fn?.(p); }
    c.save(); if (shake > 0.4) { c.translate(rnd(-shake, shake), rnd(-shake, shake)); shake *= 0.9; } else shake = 0;
    if (final) { final.t += dt; finale(); } else ({ owl: owlGame, glass: glassGame, tug: tugGame, cookie: cookieGame, rocket: rocketGame, lava: lavaGame, jump: jumpGame, boss: bossGame })[g.game]();
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      c.save(); c.globalAlpha = Math.min(1, p.life * 2); c.translate(p.x, p.y); c.fillStyle = c.strokeStyle = p.color;
      if (p.kind === 'spark') { c.lineWidth = p.size; c.beginPath(); c.moveTo(0, 0); c.lineTo(-p.vx * 0.04, -p.vy * 0.04); c.stroke(); } else if (p.kind === 'dot') { c.beginPath(); c.arc(0, 0, p.size, 0, TAU); c.fill(); } else if (p.kind === 'coin') { c.beginPath(); c.ellipse(0, 0, p.size * Math.abs(Math.cos(p.rot)) + 1, p.size, 0, 0, TAU); c.fill(); } else { c.rotate(p.rot); if (p.kind === 'shard') { c.beginPath(); c.moveTo(-p.size, p.size * 0.5); c.lineTo(p.size, p.size * 0.2); c.lineTo(0, -p.size); c.fill(); } else c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); }
      c.restore();
    }
    if (label) { label.t += dt; const k = Math.min(1, label.t * 5); c.globalAlpha = Math.max(0, Math.min(1, (1.6 - label.t) * 2)); c.save(); c.translate(W / 2, H * 0.3); c.rotate(-0.05); c.scale(2 - k, 2 - k); text(label.text, 0, 0, Math.min(70, W * 0.085), label.color); c.restore(); c.globalAlpha = 1; if (label.t > 1.6) label = null; }
    c.restore(); raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  // ---------- one round ----------
  const S = (e) => g.sides[idx.get(e.id)]; const V = (e) => view.get(e.id);
  const settle = () => { for (const s of g.sides) Object.assign(view.get(s.id), { at: s.steps, x: 0, y: 0, rot: 0, pose: '', hide: g.game === 'cookie' && s.out ? 1 : 0, hearts: s.hearts }); swing = 0; shots.length = 0; Object.assign(mon, { hit: 0, mouth: 0, hp: g.game === 'boss' ? g.boss / g.goal : 1 }); broken = new Set(); beams = []; sign = ''; owl.turn = 0; owl.eyes = 0; };
  const revive = async (list) => { if (!list.length) return; sfx('chime'); pop('BACK IN THE GAME!', '#7dffcf'); await tw(900, (p) => list.forEach((e) => { V(e).pose = p > 0.5 ? 'cheer' : 'ghost'; V(e).y = -Math.sin(p * Math.PI) * 30; })); list.forEach((e) => { const p = spot(S(e)); V(e).hearts = 1; confetti(p.x, p.y - p.s, 24); }); await tw(400); };

  const rounds = {
    async owl(ev) {
      const run = ev.filter((e) => ['right', 'wrong', 'out'].includes(e.type)); const good = run.filter((e) => e.type === 'right'); const bad = run.filter((e) => e.type !== 'right');
      await tw(350, (p) => { owl.turn = ease(p); }); sign = 'GREEN LIGHT'; sfx('green'); run.forEach((e) => { V(e).pose = 'run'; });
      await tw(1300, (p) => { good.forEach((e) => { V(e).at = lerp(e.from, e.to, ease(p)); }); bad.forEach((e) => { V(e).at = e.from + 0.35 * ease(p); }); });
      sign = 'RED LIGHT'; sfx('red'); jolt(6); good.forEach((e) => { V(e).pose = ''; }); bad.forEach((e) => { V(e).pose = 'scared'; });
      await tw(260, (p) => { owl.turn = 1 - p; owl.eyes = p; }); await tw(500);
      const wait = Math.min(520, 1800 / Math.max(1, bad.length));
      for (const e of bad) {
        const p = spot(S(e)); const os = Math.min(H * 0.72, W * 0.3); sfx('zap'); jolt(9); V(e).pose = 'zap'; V(e).hearts = S(e).hearts; sparks(p.x, p.y - p.s / 2, '#ffe27a', 26); smoke(p.x, p.y - p.s / 2);
        beams = [-1, 1].map((k) => ({ x0: W * 0.88 + k * os * 0.13, y0: H * 0.8 - os * 0.77, x: p.x, y: p.y - p.s * 0.5, a: 1 })); await tw(wait, (t) => beams.forEach((b) => { b.a = 1 - t; }));
      }
      beams = []; if (bad.length) { await tw(450, (p) => bad.forEach((e) => { V(e).at = lerp(e.from + 0.35, e.to, p); V(e).pose = e.type === 'out' ? 'ghost' : 'zap'; })); }
      if (good.length) { sfx('right'); good.forEach((e) => { V(e).pose = 'cheer'; const p = spot(S(e)); confetti(p.x, p.y - p.s, Math.max(8, 40 - good.length)); }); await tw(900); }
    },
    async glass(ev) {
      const go = ev.filter((e) => ['right', 'wrong', 'out'].includes(e.type)); const bad = go.filter((e) => e.type !== 'right'); const good = go.filter((e) => e.type === 'right');
      sfx('hop'); go.forEach((e) => { V(e).pose = 'cheer'; }); await tw(650, (p) => go.forEach((e) => { V(e).at = e.type === 'right' ? lerp(e.from, e.to, ease(p)) : Math.min(g.goal, e.from + ease(p)); V(e).y = -Math.sin(p * Math.PI) * lanes().size * 0.8; }));
      go.forEach((e) => { V(e).y = 0; V(e).pose = 'scared'; }); sfx('drum'); await tw(850, (p) => go.forEach((e) => { V(e).x = Math.sin(p * 50) * 2.5; }));
      go.forEach((e) => { V(e).x = 0; });
      if (bad.length) {
        sfx('glass'); sfx('fall'); jolt(10); bad.forEach((e) => { if (!crowd) broken.add(`${e.id}:${e.from + 1}`); const p = spot(S(e)); V(e).pose = 'fall'; V(e).hearts = S(e).hearts; burst(p.x, p.y, 22, () => ({ vx: rnd(-180, 180), vy: rnd(-220, 60), g: 900, kind: 'shard', color: Math.random() > 0.5 ? '#bfeaff' : '#ffffff', size: rnd(4, 11), life: rnd(0.7, 1.4) })); });
      }
      if (good.length) { sfx('chime'); good.forEach((e) => { V(e).pose = 'cheer'; const p = spot(S(e)); confetti(p.x, p.y - p.s, Math.max(6, 30 - good.length)); }); }
      await tw(1100, (p) => bad.forEach((e) => { V(e).y = p * p * H; V(e).rot = p * 9; }));
      if (bad.length) { bad.forEach((e) => { V(e).at = e.to; V(e).rot = 0; V(e).pose = e.type === 'out' ? 'ghost' : 'fall'; }); await tw(600, (p) => bad.forEach((e) => { V(e).y = lerp(-H * 0.7, 0, out(p)); })); sfx('pop'); }
      await tw(350);
    },
    async tug(ev) {
      const good = ev.filter((e) => e.type === 'right'); const to = -Math.max(-1.2, Math.min(1.2, (g.sides[0].steps - g.sides[1].steps) / g.goal)); const from = rope;
      ev.forEach((e) => { V(e).pose = 'pull'; }); sfx('drum'); await tw(900, (p) => { rope = from + Math.sin(p * 40) * 0.05; });
      for (let i = 0; i < 2; i++) { sfx('pull'); jolt(4); const a = rope; await tw(480, (p) => { rope = lerp(i ? a : from, lerp(from, to, (i + 1) / 2), out(p)); }); }
      rope = to; if (good.length) { sfx('right'); good.forEach((e) => { V(e).pose = 'cheer'; confetti(W * (idx.get(e.id) ? 0.8 : 0.2), H * 0.4, 45); }); } else sfx('wrong');
      if (good.length === 2) pop('STILL EQUAL!', '#ffe27a'); await tw(900);
      if (g.over && g.winners.length === 1) { const w = g.winners[0].id; const l = g.sides.find((s) => s.id !== w).id; view.get(w).pose = 'cheer'; dunk = { loser: l, t: 0 }; sfx('fall'); await tw(1700, (p) => { dunk.t = p * 1.4; }); sfx('splash'); jolt(12); burst(W / 2, H * 0.86, 70, () => ({ vx: rnd(-260, 260), vy: rnd(-560, -160), kind: 'dot', color: '#7dff3a', size: rnd(3, 9), g: 900, life: 1.3 })); await tw(900); }
    },
    async cookie(ev) {
      const good = ev.filter((e) => e.type === 'right'); const bad = ev.filter((e) => e.type !== 'right'); const burstUp = (e) => e.type === 'broken' || e.type === 'out';
      ev.forEach((e) => { V(e).pose = 'run'; }); sfx('scratch');
      await tw(1300, (p) => { ev.forEach((e) => { V(e).at = e.type === 'right' ? lerp(e.from, e.to, p) : e.from + 0.3 * Math.min(1, p * 1.4); const tp = V(e).tip; if (tp && Math.random() < 0.3) burst(tp[0], tp[1], 1, () => ({ vx: rnd(-50, 50), vy: rnd(-90, 0), color: '#f6bf66', size: rnd(3, 6), life: 0.6 })); }); });
      ev.forEach((e) => { V(e).pose = ''; });
      if (bad.length) {
        sfx('crack'); jolt(9); bad.forEach((e) => { const p = cookieSpot(S(e)); V(e).hearts = burstUp(e) ? 0 : S(e).hearts; burst(p.x, p.y, burstUp(e) ? 50 : 16, () => ({ vx: rnd(-260, 260), vy: rnd(-360, 20), kind: 'shard', color: Math.random() > 0.5 ? '#e79b3a' : '#c97f22', size: rnd(4, burstUp(e) ? 18 : 8), life: rnd(0.6, 1.3) })); if (burstUp(e)) V(e).hide = 1; });
        if (bad.some(burstUp)) { sfx('boom'); pop('CRUMBLED!', '#ffb627'); }
        await tw(600, (p) => bad.forEach((e) => { V(e).rot = Math.sin(p * 30) * 0.08 * (1 - p); V(e).at = lerp(e.from + 0.3, e.to, p); }));
        const fresh = bad.filter((e) => e.type === 'broken'); if (fresh.length) { fresh.forEach((e) => { V(e).hide = 0; V(e).hearts = e.type === 'out' ? 0 : LIVES; }); await tw(500, (p) => fresh.forEach((e) => { V(e).y = lerp(-H, 0, out(p)); })); sfx('pop'); }
      }
      if (good.length) { sfx('right'); good.forEach((e) => { const p = cookieSpot(S(e)); confetti(p.x, p.y, Math.max(8, 36 - good.length)); }); await tw(900, (p) => good.forEach((e) => { V(e).y = -Math.abs(Math.sin(p * 9)) * 12 * (1 - p); if (e.to >= g.goal) V(e).rot = p * TAU; })); }
    },
    async rocket(ev) {
      const good = ev.filter((e) => e.type === 'right'); const bad = ev.filter((e) => e.type !== 'right');
      sfx('drum'); ev.forEach((e) => { V(e).pose = 'scared'; }); await tw(850, (p) => ev.forEach((e) => { V(e).x = Math.sin(p * 60 + idx.get(e.id)) * 3 * p; }));
      ev.forEach((e) => { V(e).x = 0; V(e).pose = 'run'; }); sfx('blast'); jolt(5); await tw(650, (p) => { good.forEach((e) => { V(e).at = lerp(e.from, e.to, ease(p) * 0.5); }); bad.forEach((e) => { V(e).at = e.from + 0.45 * out(p); }); });
      if (bad.length) { sfx('boom'); bad.forEach((e) => { const p = spot(S(e)); V(e).pose = e.type === 'out' ? 'zap' : 'fall'; V(e).hearts = S(e).hearts; sparks(p.x, p.y, '#ffb627', 22); smoke(p.x, p.y, 14); }); jolt(9); sfx('fall'); }
      await tw(1100, (p) => { good.forEach((e) => { V(e).at = lerp(e.from, e.to, 0.5 + out(p) * 0.5); }); bad.forEach((e) => { V(e).at = lerp(e.from + 0.45, e.to, p * p); V(e).rot = Math.sin(p * 14) * 0.7 * (1 - p); if (Math.random() < 0.25) { const q = spot(S(e)); smoke(q.x, q.y - q.s / 2, 1); } }); });
      if (good.length) { sfx('right'); good.forEach((e) => { const p = spot(S(e)); V(e).pose = 'cheer'; confetti(p.x, p.y - p.s, Math.max(6, 34 - good.length)); }); } await tw(700);
    },
    async lava(ev) {
      const good = ev.filter((e) => e.type === 'right'); const bad = ev.filter((e) => e.type !== 'right');
      ev.forEach((e) => { V(e).pose = 'cheer'; }); sfx('scratch'); await tw(1100, (p) => { good.forEach((e) => { V(e).at = lerp(e.from, e.to, ease(p)); }); bad.forEach((e) => { V(e).at = e.from + 0.4 * out(p); }); ev.forEach((e) => { V(e).x = Math.sin(p * 22) * 4; }); });
      ev.forEach((e) => { V(e).x = 0; }); good.forEach((e) => { V(e).pose = ''; });
      if (bad.length) {
        const rocks = bad.map((e) => { const p = spot(S(e)); return { x: p.x, to: p.y - p.s, r: p.s * 0.24 }; }); sfx('fall'); bad.forEach((e) => { V(e).pose = 'scared'; }); rocksNow = rocks; await tw(520, (p) => rocks.forEach((r) => { r.y = lerp(-40, r.to, p * p); })); rocksNow = [];
        sfx('crack'); jolt(10); bad.forEach((e) => { const p = spot(S(e)); V(e).hearts = S(e).hearts; V(e).pose = 'zap'; burst(p.x, p.y - p.s, 14, () => ({ vx: rnd(-220, 220), vy: rnd(-260, 0), kind: 'shard', color: '#8d6e63', size: rnd(5, 11), g: 900 })); });
        const fallen = bad.filter((e) => e.type === 'out'); await tw(800, (p) => bad.forEach((e) => { V(e).at = lerp(e.from + 0.4, e.to, p); if (e.type === 'out') { V(e).y = p * p * H * 0.7; V(e).rot = p * 6; } }));
        if (fallen.length) { sfx('splash'); fallen.forEach((e) => { const p = spot(S(e)); burst(p.x, H * 0.88, 26, () => ({ vx: rnd(-150, 150), vy: rnd(-420, -120), kind: 'dot', color: Math.random() > 0.5 ? '#ffcf3f' : '#ff6b1a', size: rnd(3, 9), g: 900 })); V(e).pose = 'ghost'; V(e).rot = 0; }); await tw(700, (p) => fallen.forEach((e) => { V(e).y = lerp(H * 0.25, 0, out(p)); })); }
      }
      if (good.length) { sfx('right'); good.forEach((e) => { const p = spot(S(e)); V(e).pose = 'cheer'; confetti(p.x, p.y - p.s, Math.max(6, 34 - good.length)); }); } await tw(700);
    },
    async jump(ev) {
      const good = ev.filter((e) => e.type === 'right'); const bad = ev.filter((e) => e.type !== 'right'); const h0 = lanes().size;
      swing = 0.01; sfx('green'); await tw(900, (p) => { swing = 0.01 + p * TAU * 0.75; ev.forEach((e) => { V(e).pose = 'run'; V(e).at = e.type === 'right' ? lerp(e.from, e.to, p * 0.5) : e.from + 0.3 * p; }); }); sfx('whoosh');
      ev.forEach((e) => { V(e).pose = 'cheer'; }); await tw(420, (p) => { swing = TAU * (0.75 - 0.25 + p * 0.25) ; ev.forEach((e) => { V(e).y = -Math.sin(Math.min(1, p * (e.type === 'right' ? 1 : 0.55)) * Math.PI) * h0 * (e.type === 'right' ? 0.9 : 0.25); }); });
      if (bad.length) { sfx('boing'); jolt(8); bad.forEach((e) => { const p = spot(S(e)); V(e).pose = 'fall'; V(e).hearts = S(e).hearts; sparks(p.x, p.y, '#ffe27a', 18); }); }
      await tw(950, (p) => { swing = TAU * (0.75 + p); good.forEach((e) => { V(e).y = 0; V(e).at = lerp(e.from, e.to, 0.5 + 0.5 * out(p)); }); bad.forEach((e) => { V(e).rot = -p * TAU * 2; V(e).y = -Math.sin(p * Math.PI) * h0 * 1.6; V(e).at = lerp(e.from + 0.3, e.to, p); }); });
      bad.forEach((e) => { V(e).rot = 0; V(e).pose = e.type === 'out' ? 'ghost' : 'zap'; }); if (good.length) { sfx('right'); good.forEach((e) => { const p = spot(S(e)); V(e).pose = 'cheer'; confetti(p.x, p.y - p.s, Math.max(6, 34 - good.length)); }); } await tw(700, (p) => { swing = TAU * (0.75 + 1 + p * 0.25); });
    },
    async boss(ev) {
      const good = ev.filter((e) => e.type === 'right'); const bad = ev.filter((e) => e.type !== 'right'); const m = monAt(); const hp0 = mon.hp; const hp1 = g.boss / g.goal;
      if (good.length) {
        good.forEach((e) => { V(e).pose = 'cheer'; const p = spot(S(e)); shots.push({ x0: p.x, y0: p.y - p.s * 0.7, x1: m.x + rnd(-0.15, 0.15) * m.s, y1: m.y - m.s * rnd(0.35, 0.75), p: 0, wait: Math.random() * 0.35, r: Math.max(6, p.s * (e.big ? 0.26 : 0.16)), color: S(e).color }); }); sfx('whoosh');
        await tw(950, (p) => shots.forEach((q) => { q.p = Math.max(0, Math.min(1, (p - q.wait) / 0.65)); })); shots.forEach((q) => sparks(q.x1, q.y1, q.color, Math.max(8, 30 - shots.length))); shots.length = 0; sfx('boom'); jolt(10); mon.hit = 1; await tw(500, (p) => { mon.hp = lerp(hp0, hp1, p); mon.hit = 1 - p; }); mon.hit = 0; good.forEach((e) => { V(e).pose = ''; });
      }
      if (hp1 <= 0) { pop('MONSTER DOWN!', '#5dffb4'); sfx('fall'); await tw(1100, (p) => { mon.gone = p; if (Math.random() < 0.4) sparks(m.x + rnd(-0.3, 0.3) * m.s, m.y - rnd(0.1, 0.9) * m.s, CONFETTI[Math.floor(rnd(0, 6))], 16); }); mon.gone = 1; sfx('boom'); confetti(m.x, m.y - m.s / 2, 90, 600); good.forEach((e) => { V(e).pose = 'cheer'; }); await tw(900); return; }
      if (bad.length) {
        sfx('growl'); await tw(450, (p) => { mon.mouth = p; }); bad.forEach((e) => { const p = spot(S(e)); V(e).pose = 'scared'; shots.push({ x0: m.x, y0: m.y - m.s * 0.36, x1: p.x, y1: p.y - p.s * 0.5, p: 0, wait: Math.random() * 0.3, r: Math.max(6, p.s * 0.17), color: '#6bd425' }); }); await tw(850, (p) => { shots.forEach((q) => { q.p = Math.max(0, Math.min(1, (p - q.wait) / 0.7)); }); mon.mouth = 1 - p; });
        shots.forEach((q) => burst(q.x1, q.y1, Math.max(6, 20 - shots.length), () => ({ vx: rnd(-160, 160), vy: rnd(-240, 20), kind: 'dot', color: '#6bd425', size: rnd(3, 8), g: 800 }))); shots.length = 0; sfx('splash'); jolt(7); bad.forEach((e) => { V(e).hearts = S(e).hearts; V(e).pose = e.type === 'out' ? 'ghost' : 'zap'; }); await tw(900);
      } else await tw(350);
    },
  };

  return {
    async play(events) {
      fast = false; const back = events.filter((e) => e.type === 'back');
      if (events.some((e) => !['back', 'still'].includes(e.type))) await rounds[g.game](events.filter((e) => !['back', 'still'].includes(e.type)));
      await revive(back); settle(); fast = false;
    },
    skip() { fast = true; [...tweens].forEach((o) => o.end()); },
    async finale() {
      settle(); fast = false; const top = ranking(g).slice(0, 3); final = { t: 0, top: g.winners.length ? top : [], win: new Set(g.winners.map((s) => s.id)) };
      if (!g.winners.length) { snd.wrong(); return; } snd.drum(); await tw(1100); snd.win(); jolt(8);
      const party = async () => { for (let i = 0; i < 14 && alive; i++) { const x = rnd(W * 0.12, W * 0.88); const y = rnd(H * 0.1, H * 0.45); confetti(x, y, 45, 380); sparks(x, y, CONFETTI[i % 6], 26); if (i < 5) snd.boom(); if (i < 10) snd.coin(); await tw(420); } }; party();
    },
    parts: () => parts.length, stop() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); [...tweens].forEach((o) => o.end()); },
  };
}
