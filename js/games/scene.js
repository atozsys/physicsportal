// Animated pictures of the class games, drawn on one canvas. Everything is drawn
// here; nothing is loaded. The scene never makes the game wait: play(events) only
// sets where each side is going, and the movement runs while the next question is
// already on the screen. A new round can start before the last one has settled.
// The action never stops: the camera travels along with the players, the scenery rolls
// past (roll()), and an answer only changes who is ahead.
import { play as snd } from './sound.js';
import { ranking, newGame, makeSide, playRound, COLORS } from './rules.js';

const TAU = Math.PI * 2; const { sin, cos, min, max, abs, PI } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const rnd = (a, b) => a + Math.random() * (b - a);
const hash = (i) => { const v = sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };   // the same "random" number each time
const FONT = 'Inter, system-ui, sans-serif'; const GREY = '#5c6780';
const SKIN = ['#c98d62', '#8a5638', '#e2b08a', '#6f432b', '#d9a074', '#a86d48']; const HAIR = ['#1b1514', '#2a1c16', '#3b2417', '#120f10'];
const shades = new Map();
function shade(hex, k) {   // k < 0 darker, k > 0 lighter
  const key = hex + k; if (shades.has(key)) return shades.get(key); const n = parseInt(hex.slice(1), 16);
  const v = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(k < 0 ? x * (1 + k) : x + (255 - x) * k)); const s = `rgb(${v})`; shades.set(key, s); return s;
}

// ---------- badges ----------
// Corner points of a badge shape around 0,0 (radius 1).
export function shapePoints(kind) {
  const ring = (n, f) => Array.from({ length: n }, (_, i) => { const a = -PI / 2 + (i / n) * TAU; const r = f ? f(i) : 1; return [cos(a) * r, sin(a) * r]; });
  switch (kind) {
    case 'triangle': return ring(3);
    case 'square': return [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]];
    case 'star': return ring(10, (i) => (i % 2 ? 0.45 : 1));
    case 'hexagon': return ring(6);
    case 'diamond': return [[0, -1], [0.72, 0], [0, 1], [-0.72, 0]];
    case 'cross': return [[-0.35, -1], [0.35, -1], [0.35, -0.35], [1, -0.35], [1, 0.35], [0.35, 0.35], [0.35, 1], [-0.35, 1], [-0.35, 0.35], [-1, 0.35], [-1, -0.35], [-0.35, -0.35]];
    case 'drop': return Array.from({ length: 36 }, (_, i) => { const t = (i / 36) * TAU; return [sin(t) * sin(t / 2) ** 1.5 * 0.85, -cos(t)]; });
    default: return ring(40);
  }
}
function path(c, pts, x = 0, y = 0, r = 1) { c.beginPath(); pts.forEach(([a, b], i) => (i ? c.lineTo(x + a * r, y + b * r) : c.moveTo(x + a * r, y + b * r))); c.closePath(); }
export const drawShape = (c, kind, x, y, r) => path(c, shapePoints(kind), x, y, r);
const disc = (c, x, y, r, ry = r) => { c.beginPath(); c.ellipse(x, y, max(0, r), max(0, ry), 0, 0, TAU); c.fill(); };

// ---------- people ----------
// A limb that gets thinner, with light from above on one side.
function limb(c, x1, y1, x2, y2, r1, r2, color) {
  const a = Math.atan2(y2 - y1, x2 - x1); c.fillStyle = color; c.beginPath(); c.arc(x1, y1, r1, a + PI / 2, a - PI / 2); c.arc(x2, y2, r2, a - PI / 2, a + PI / 2); c.closePath(); c.fill();
}
function bent(ax, ay, bx, by, l1, l2, side) {   // elbow or knee between two points
  const d = clamp(Math.hypot(bx - ax, by - ay), 0.01, l1 + l2 - 0.01); const a = Math.atan2(by - ay, bx - ax); const k = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)); return [ax + cos(a + side * k) * l1, ay + sin(a + side * k) * l1];
}
// Joint angles: from straight down, positive = forward. knee: how far the shin folds back.
function joints(pose, p) {
  const q = p + PI;
  switch (pose) {
    case 'run': return { lean: 0.2, thigh: [0.22 + 0.85 * sin(p), 0.22 + 0.85 * sin(q)], knee: [0.3 + 1.35 * max(0, cos(p)), 0.3 + 1.35 * max(0, cos(q))], arm: [0.85 * sin(q) - 0.1, 0.85 * sin(p) - 0.1], elbow: [1.5, 1.5], bob: abs(cos(p)) * 0.035 };
    case 'hike': return { lean: 0.42, thigh: [0.5 + 0.5 * sin(p), 0.5 + 0.5 * sin(q)], knee: [0.5 + 0.6 * max(0, cos(p)), 0.5 + 0.6 * max(0, cos(q))], arm: [0.7 + 0.6 * sin(q), 0.7 + 0.6 * sin(p)], elbow: [0.9, 0.9], bob: 0 };
    case 'cheer': return { lean: -0.04, thigh: [0.12, -0.16], knee: [0.04, 0.04], arm: [2.75 + 0.12 * sin(p), -2.75 - 0.12 * sin(p)], elbow: [0.25, -0.25], bob: max(0, sin(p)) * 0.05 };
    case 'stumble': return { lean: 0.75, thigh: [0.95, -0.5], knee: [0.9, 0.35], arm: [1.6 + 0.3 * sin(p), -0.9], elbow: [0.4, -0.3], bob: 0 };
    case 'spent': return { lean: 0.95, thigh: [0.42, 0.25], knee: [0.55, 0.4], arm: [0.12, 0.02], elbow: [0.15, 0.15], bob: 0 };
    case 'fall': return { lean: -0.5, thigh: [0.9 + 0.3 * sin(p), 0.2], knee: [0.6, 0.9], arm: [2.4 + 0.4 * sin(p), -2.2], elbow: [0.3, -0.4], bob: 0 };
    case 'pull': return { lean: -0.62 - 0.1 * sin(p), thigh: [0.62 + 0.14 * sin(p), 0.3 - 0.16 * sin(p)], knee: [0.35 + 0.18 * sin(p), 0.75 - 0.2 * sin(p)], arm: [1.4, 1.4], elbow: [0.1, 0.1], bob: 0 };
    case 'row': { const k = 0.5 + 0.5 * cos(p); return { lean: -0.32 + 0.75 * k, thigh: [1.5 + 0.45 * k, 1.5 + 0.45 * k], knee: [0.25 + 1.7 * k, 0.25 + 1.7 * k], arm: [1.3, 1.3], elbow: [0.1, 0.1], bob: 0 }; }
    default: return { lean: 0.04 + 0.015 * sin(p), thigh: [0.12, -0.1], knee: [0.08, 0.05], arm: [0.12, -0.08], elbow: [0.35, 0.3], bob: 0 };
  }
}
// (x, y) = the ground under the hips (or the seat, with sit), s = height. Returns the front hand.
function person(c, x, y, s, look, { pose = '', p = 0, dir = 1, rot = 0, sit = false, hands = null } = {}) {
  const J = joints(pose, p); const U = 0.245 * s; const K = 0.245 * s; const T = 0.29 * s; const A = 0.165 * s; const F = 0.15 * s; const { kit, skin, hair } = look;
  c.save(); c.translate(x, y); c.scale(dir, 1); if (rot) { c.translate(0, -s / 2); c.rotate(rot); c.translate(0, s / 2); }
  const leg = [0, 1].map((i) => { const a = J.thigh[i]; const b = a - J.knee[i]; const kx = sin(a) * U; const ky = cos(a) * U; return { kx, ky, fx: kx + sin(b) * K, fy: ky + cos(b) * K, b }; });
  const hy = sit ? 0 : -max(leg[0].fy, leg[1].fy) - 0.025 * s - J.bob * s; const hx = 0;
  const sx = hx + sin(J.lean) * T; const sy = hy - cos(J.lean) * T; let hand = [0, 0];
  const drawLeg = (i, dim) => {
    const l = leg[i]; const sk = shade(skin, dim); limb(c, hx + l.kx, hy + l.ky, hx + l.fx, hy + l.fy, 0.036 * s, 0.021 * s, sk); limb(c, hx, hy, hx + l.kx, hy + l.ky, 0.054 * s, 0.037 * s, sk);
    limb(c, hx, hy, hx + l.kx * 0.62, hy + l.ky * 0.62, 0.058 * s, 0.05 * s, shade('#1d2740', dim));
    const a = pose === 'run' ? l.b : l.b * 0.4; limb(c, hx + l.fx - cos(a) * 0.012 * s, hy + l.fy, hx + l.fx + cos(a) * 0.062 * s, hy + l.fy - sin(a) * 0.062 * s + 0.006 * s, 0.022 * s, 0.015 * s, shade('#f3f5fa', dim));
  };
  const drawArm = (i, dim) => {
    let ex; let ey; let wx; let wy; const ay = sy + 0.03 * s;
    if (hands) { wx = (hands[0] - x) * dir + (i ? 0.03 : -0.02) * s; wy = hands[1] - y; [ex, ey] = bent(sx, ay, wx, wy, A, F, 1); } else { const a = J.arm[i]; const b = a + J.elbow[i]; ex = sx + sin(a) * A; ey = ay + cos(a) * A; wx = ex + sin(b) * F; wy = ey + cos(b) * F; }
    limb(c, sx, ay, ex, ey, 0.032 * s, 0.024 * s, shade(skin, dim)); limb(c, ex, ey, wx, wy, 0.024 * s, 0.017 * s, shade(skin, dim)); limb(c, sx, ay, lerp(sx, ex, 0.3), lerp(ay, ey, 0.3), 0.038 * s, 0.035 * s, shade(kit, dim)); if (!i) hand = [wx, wy];
  };
  drawArm(1, -0.42); drawLeg(1, -0.38);
  // head and neck
  const hr = 0.066 * s; const nx = sx + sin(J.lean * 0.6) * 0.1 * s + 0.012 * s; const ny = sy - 0.105 * s; limb(c, sx, sy, nx, ny, 0.03 * s, 0.026 * s, shade(skin, -0.15));
  c.fillStyle = skin; disc(c, nx, ny - 0.012 * s, hr * 0.88, hr * 1.06); c.fillStyle = shade(skin, -0.08); disc(c, nx + hr * 0.82, ny, hr * 0.16, hr * 0.2);
  c.fillStyle = hair; c.beginPath(); c.arc(nx - hr * 0.08, ny - 0.022 * s, hr * 1.02, PI * 0.72, PI * 1.9); c.quadraticCurveTo(nx + hr * 0.1, ny - hr * 0.7, nx - hr * 0.25, ny - hr * 0.1); c.closePath(); c.fill();
  if (s > 40) { c.fillStyle = '#fff'; disc(c, nx + hr * 0.42, ny - hr * 0.22, hr * 0.17, hr * 0.13); c.fillStyle = '#1a1310'; disc(c, nx + hr * 0.48, ny - hr * 0.22, hr * 0.085, hr * 0.11); c.strokeStyle = hair; c.lineWidth = hr * 0.11; c.beginPath(); c.moveTo(nx + hr * 0.22, ny - hr * 0.46); c.lineTo(nx + hr * 0.66, ny - hr * 0.42); c.stroke(); c.strokeStyle = shade(skin, -0.5); c.lineWidth = hr * 0.09; c.beginPath(); c.moveTo(nx + hr * 0.42, ny + hr * 0.42); c.lineTo(nx + hr * 0.74, ny + hr * (pose === 'cheer' ? 0.3 : 0.4)); c.stroke(); c.fillStyle = shade(skin, -0.18); disc(c, nx - hr * 0.2, ny + hr * 0.02, hr * 0.15, hr * 0.21); c.strokeStyle = kit; c.lineWidth = hr * 0.2; c.beginPath(); c.moveTo(nx - hr * 0.95, ny - hr * 0.42); c.lineTo(nx + hr * 0.78, ny - hr * 0.68); c.stroke(); }
  // body: kit with a darker side and a light edge
  limb(c, sx, sy + 0.012 * s, hx, hy, 0.064 * s, 0.054 * s, shade(kit, -0.12)); limb(c, sx + 0.012 * s, sy + 0.012 * s, hx + 0.01 * s, hy - 0.01 * s, 0.045 * s, 0.036 * s, kit); limb(c, sx + 0.03 * s, sy + 0.02 * s, hx + 0.028 * s, hy - 0.05 * s, 0.011 * s, 0.008 * s, shade(kit, 0.35));
  drawLeg(0, 0); drawArm(0, 0); c.restore();
  return [x + hand[0] * dir, y + hand[1]];
}
const lookOf = (side, i, off) => ({ kit: off ? GREY : side.color, skin: off ? '#6d7487' : SKIN[i % SKIN.length], hair: off ? '#2b3144' : HAIR[i % HAIR.length] });
const seed = (side) => max(0, COLORS.indexOf(side.color));
// One person on their own, for the phones.
export function drawPlayer(c, x, y, s, side, { pose = '', t = 0 } = {}) {
  c.fillStyle = 'rgba(0,0,0,.35)'; disc(c, x, y, s * 0.2, s * 0.022);
  person(c, x, y, s, lookOf(side, seed(side), pose === 'out'), { pose: pose === 'out' ? 'spent' : pose, p: t * ({ run: 9, cheer: 7 }[pose] || 1.6) });
}

// ---------- machines (length L, pointing right, 0,0 = middle on the ground) ----------
function drawCar(c, L, color, spin, glow) {
  const g = c.createLinearGradient(0, -L * 0.24, 0, 0); g.addColorStop(0, shade(color, 0.35)); g.addColorStop(0.45, color); g.addColorStop(1, shade(color, -0.55));
  c.fillStyle = 'rgba(0,0,0,.45)'; disc(c, 0, 0, L * 0.52, L * 0.03);
  if (glow > 0) { const f = c.createLinearGradient(-L * 1.5, 0, -L * 0.4, 0); f.addColorStop(0, 'rgba(255,70,50,0)'); f.addColorStop(1, `rgba(255,70,50,${0.55 * glow})`); c.fillStyle = f; c.fillRect(-L * 1.5, -L * 0.15, L * 1.1, L * 0.03); }
  c.fillStyle = '#10141f'; path(c, [[-0.47, -0.05], [0.42, -0.035], [0.46, -0.055], [-0.44, -0.085]], 0, 0, L); c.fill();
  c.fillStyle = g; c.beginPath(); c.moveTo(-0.47 * L, -0.07 * L); c.lineTo(-0.45 * L, -0.13 * L); c.quadraticCurveTo(-0.24 * L, -0.17 * L, -0.12 * L, -0.255 * L); c.lineTo(-0.075 * L, -0.255 * L); c.lineTo(-0.045 * L, -0.17 * L); c.lineTo(0.08 * L, -0.165 * L); c.quadraticCurveTo(0.32 * L, -0.135 * L, 0.5 * L, -0.075 * L); c.lineTo(0.5 * L, -0.055 * L); c.lineTo(0.14 * L, -0.045 * L); c.lineTo(-0.3 * L, -0.045 * L); c.closePath(); c.fill();
  c.fillStyle = 'rgba(10,14,24,.75)'; path(c, [[-0.2, -0.06], [0.1, -0.06], [0.05, -0.115], [-0.14, -0.12]], 0, 0, L); c.fill(); c.strokeStyle = shade(color, 0.55); c.lineWidth = max(0.6, L * 0.007); c.beginPath(); c.moveTo(-0.1 * L, -0.135 * L); c.quadraticCurveTo(0.2 * L, -0.135 * L, 0.46 * L, -0.077 * L); c.stroke();
  c.fillStyle = '#f2f4f8'; disc(c, 0.0, -0.195 * L, 0.033 * L); c.fillStyle = '#121826'; c.fillRect(0.006 * L, -0.207 * L, 0.028 * L, 0.018 * L); c.strokeStyle = '#1a2030'; c.lineWidth = L * 0.012; c.beginPath(); c.moveTo(-0.06 * L, -0.225 * L); c.quadraticCurveTo(0.04 * L, -0.255 * L, 0.085 * L, -0.165 * L); c.stroke();
  c.fillStyle = shade(color, -0.35); path(c, [[-0.52, -0.27], [-0.4, -0.255], [-0.4, -0.235], [-0.52, -0.245]], 0, 0, L); c.fill(); c.fillStyle = '#1a2030'; path(c, [[-0.48, -0.25], [-0.45, -0.25], [-0.43, -0.11], [-0.47, -0.11]], 0, 0, L); c.fill(); c.fillStyle = shade(color, -0.2); path(c, [[0.4, -0.04], [0.55, -0.045], [0.55, -0.062], [0.44, -0.055]], 0, 0, L); c.fill();
  for (const [x, r] of [[-0.31, 0.09], [0.3, 0.083]]) { c.fillStyle = '#0a0d15'; disc(c, x * L, -r * L, r * L); c.strokeStyle = '#e9b52c'; c.lineWidth = L * 0.006; c.beginPath(); c.arc(x * L, -r * L, r * L * 0.8, 0, TAU); c.stroke(); c.fillStyle = '#39435a'; disc(c, x * L, -r * L, r * L * 0.55); c.strokeStyle = '#aab4c8'; c.lineWidth = L * 0.007; for (let i = 0; i < 5; i++) { const a = spin + (i * TAU) / 5; c.beginPath(); c.moveTo(x * L, -r * L); c.lineTo(x * L + cos(a) * r * L * 0.5, -r * L + sin(a) * r * L * 0.5); c.stroke(); } }
}
function drawRocket(c, L, color, thrust, t) {
  if (thrust > 0.02) { const f = L * (0.25 + 0.75 * thrust) * (0.9 + 0.1 * sin(t * 60)); const g = c.createLinearGradient(-L * 0.48, 0, -L * 0.48 - f, 0); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.18, 'rgba(150,205,255,.9)'); g.addColorStop(0.5, 'rgba(255,150,60,.55)'); g.addColorStop(1, 'rgba(255,80,30,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(-L * 0.46, -L * 0.05); c.quadraticCurveTo(-L * 0.6, -L * 0.075, -L * 0.48 - f, 0); c.quadraticCurveTo(-L * 0.6, L * 0.075, -L * 0.46, L * 0.05); c.fill(); }
  c.fillStyle = shade(color, -0.45); path(c, [[-0.2, 0.05], [-0.5, 0.2], [-0.52, 0.11], [-0.42, 0.05]], 0, 0, L); c.fill(); c.fillStyle = color; path(c, [[-0.2, -0.06], [-0.5, -0.2], [-0.52, -0.11], [-0.42, -0.05]], 0, 0, L); c.fill();
  c.fillStyle = '#2a3142'; path(c, [[-0.42, -0.045], [-0.49, -0.062], [-0.49, 0.062], [-0.42, 0.045]], 0, 0, L); c.fill();
  const g = c.createLinearGradient(0, -L * 0.09, 0, L * 0.09); g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, '#dfe5ef'); g.addColorStop(1, '#6d788f'); const hull = () => { c.beginPath(); c.moveTo(-0.43 * L, -0.07 * L); c.lineTo(0.2 * L, -0.085 * L); c.quadraticCurveTo(0.41 * L, -0.07 * L, 0.52 * L, 0); c.quadraticCurveTo(0.41 * L, 0.07 * L, 0.2 * L, 0.085 * L); c.lineTo(-0.43 * L, 0.07 * L); c.closePath(); }; c.fillStyle = g; hull(); c.fill();
  c.save(); hull(); c.clip(); const n = c.createLinearGradient(0, -L * 0.09, 0, L * 0.09); n.addColorStop(0, shade(color, 0.3)); n.addColorStop(0.5, color); n.addColorStop(1, shade(color, -0.5)); c.fillStyle = n; c.fillRect(0.29 * L, -L, L, 2 * L); c.fillRect(-0.3 * L, -L, 0.07 * L, 2 * L); c.fillRect(-0.2 * L, -L, 0.02 * L, 2 * L); c.strokeStyle = 'rgba(30,40,60,.25)'; c.lineWidth = 0.7; for (const x of [-0.05, 0.08]) { c.beginPath(); c.moveTo(x * L, -L); c.lineTo(x * L, L); c.stroke(); } c.restore();
  c.fillStyle = '#39435a'; disc(c, 0.17 * L, -0.012 * L, 0.038 * L); c.fillStyle = '#9fdcff'; disc(c, 0.17 * L, -0.012 * L, 0.027 * L); c.fillStyle = 'rgba(255,255,255,.8)'; disc(c, 0.162 * L, -0.022 * L, 0.009 * L);
}
function drawShip(c, L, color, off) {
  const g = c.createLinearGradient(0, -L * 0.2, 0, L * 0.2); g.addColorStop(0, '#dfe6f2'); g.addColorStop(1, '#4c5870'); c.fillStyle = shade(color, -0.35); path(c, [[-0.4, -0.06], [-0.55, -0.3], [-0.2, -0.24], [0.1, -0.06]], 0, 0, L); c.fill(); path(c, [[-0.4, 0.06], [-0.55, 0.3], [-0.2, 0.24], [0.1, 0.06]], 0, 0, L); c.fill(); c.fillStyle = color; c.fillRect(-0.5 * L, -0.31 * L, 0.42 * L, 0.03 * L); c.fillRect(-0.5 * L, 0.28 * L, 0.42 * L, 0.03 * L);
  c.fillStyle = g; c.beginPath(); c.moveTo(0.55 * L, 0); c.quadraticCurveTo(0.2 * L, -0.13 * L, -0.45 * L, -0.09 * L); c.lineTo(-0.45 * L, 0.09 * L); c.quadraticCurveTo(0.2 * L, 0.13 * L, 0.55 * L, 0); c.fill(); c.fillStyle = off ? '#2b3144' : '#8fd8ff'; disc(c, 0.14 * L, -0.02 * L, 0.11 * L, 0.035 * L); if (!off) { c.fillStyle = 'rgba(120,200,255,.8)'; disc(c, -0.48 * L, 0, 0.05 * L, 0.05 * L); }
}

// ---------- the scene ----------
export function createScene(canvas, start, { calm = false, still = false, demo = false } = {}) {
  const bare = still || demo;   // menu pictures: no names, no sound
  let g = start; const c = canvas.getContext('2d'); let W = 10; let H = 10; let K = 1; let alive = true; let raf = 0; let now = 0; let last = 0; let back = null; let busyTill = 0;
  const parts = []; const layers = new Map(); let dist = 0; let won = 0; const view = new Map(); let final = null; let shots = []; let rope = 0; const rock = { hp: g.game === 'boss' ? g.boss / g.goal : 1, hit: -9, gone: 0 }; const panes = new Map();
  const fit = () => { const r = canvas.getBoundingClientRect(); K = min(2, devicePixelRatio || 1); W = max(50, r.width || canvas.width); H = max(40, r.height || canvas.height); canvas.width = W * K; canvas.height = H * K; back = null; layers.clear(); if (still) frame(0); };
  const seen = () => g.sides.forEach((s, i) => { if (!view.has(s.id)) view.set(s.id, { at: s.steps, from: s.steps, to: s.steps, t0: -9, ms: 1, phase: i * 1.7, speed: 0, good: -9, bad: -9, fall: -9, off: s.out }); });
  seen(); rope = g.game === 'tug' ? (g.sides[1].steps - g.sides[0].steps) / g.goal : 0;
  const move = (v, to, sec, wait = 0) => { v.from = v.at; v.to = to; v.t0 = now + wait; v.ms = sec; };

  // ---------- places ----------
  const count = () => g.sides.length; const crowd = () => count() > 8; const rows = () => min(count(), 8); const idx = (s) => g.sides.indexOf(s); const wide = { gp: 1.9, regatta: 2.5, rocket: 1.7 };
  const topY = () => H * ({ rocket: 0.08, regatta: 0.5, climb: 0.5 }[g.game] || 0.52); const lane = () => (H * (g.game === 'rocket' ? 0.93 : 0.96) - topY()) / rows();
  const size = () => max(12, min(H * ({ gp: 0.36, regatta: 0.34, rocket: 0.4 }[g.game] || 0.52), W * (bare ? 0.24 : 0.13), lane() * 2 + H * 0.17) * (crowd() ? 0.85 : 1));
  const ends = () => { const L = size() * (wide[g.game] || 0.5) * 0.5; return [bare ? W * 0.1 + L : min(W * 0.3, max(W * 0.09, 88) + L), W * (g.game === 'rocket' ? 0.86 : 0.88) - L * 0.7]; };
  const pane = () => H * 0.8;
  const slope = (x) => lerp(H * 0.74, H * 0.44, x / W);   // the snow in Summit
  function spot(s) {
    const i = idx(s); const v = view.get(s.id); const r = i % rows(); const n = Math.ceil(count() / rows()); const k = Math.floor(i / rows()) - (n - 1) / 2; const [a, b] = ends(); const f = v.at / g.goal; const depth = 0.84 + 0.16 * ((r + 1) / rows());
    if (g.game === 'boss') { const cols = Math.ceil(count() / 5); const per = Math.ceil(count() / cols); const q = i % per; return { x: max(W * 0.13, 105) + Math.floor(i / per) * min(size() * 1.05, (W * 0.35) / cols) + (q % 2) * size() * 0.3 + sin(now * 0.8 + i) * 3, y: H * (per === 1 ? 0.55 : lerp(0.16, 0.88, q / (per - 1))) + sin(now * 1.1 + i * 2) * 2, s: min(size() * 0.95, (H * 1.5) / per), v, i }; }
    let y = topY() + lane() * (r + (g.game === 'rocket' ? 0.5 : 0.82)); if (g.game === 'climb') y = slope(lerp(a, b, f)) + lane() * (r + 0.6) * 0.42;
    const slip = calm || !shaken(v) ? 0 : -sin((clamp((now - v.bad) / 1.1)) * PI) * size() * 0.45; const drift = calm ? 0 : sin(now * 0.55 + i * 2.1) * size() * 0.07;
    return { x: lerp(a, b, f) + slip + drift + k * (crowd() ? size() * 0.22 : 0), y, s: size() * (g.game === 'rocket' ? 1 : depth), v, i };
  }
  const order = () => [...g.sides].sort((p, q) => (idx(p) % rows()) - (idx(q) % rows()));

  // ---------- small things ----------
  const spray = (x, y, n, make) => { if (still) return; const m = calm ? Math.ceil(n / 4) : n; for (let i = 0; i < m && parts.length < 420; i++) parts.push({ x, y, vx: 0, vy: 0, g: 0, age: 0, life: 1, size: 3, color: '#fff', ...make(i) }); };
  const dust = (x, y, color, n = 1) => spray(x, y, n, () => ({ vx: rnd(-50, -10), vy: rnd(-26, -4), life: rnd(0.4, 0.8), size: rnd(2, 5), color, grow: 1 }));
  const embers = (x, y, color, n, v = 160) => spray(x, y, n, () => { const a = rnd(0, TAU); const k = rnd(0.2, 1) * v; return { vx: cos(a) * k, vy: sin(a) * k, life: rnd(0.4, 1), size: rnd(1, 2.6), color, streak: 1 }; });
  function glow(x, y, r, color, a = 1) { const q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, color); q.addColorStop(1, 'rgba(0,0,0,0)'); c.save(); c.globalAlpha *= a; c.globalCompositeOperation = 'lighter'; c.fillStyle = q; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore(); }
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  function label(s, x, y, align = 'right') {
    if (bare) return; const fs = clamp(H * 0.058, 10, 14); c.font = `600 ${fs}px ${FONT}`; const str = cut(s.name, W < 520 ? 9 : 14); const w = c.measureText(str).width + fs * 1.5; const h = fs * 1.4; const x0 = align === 'right' ? max(2, x - w) : align === 'center' ? x - w / 2 : x; c.fillStyle = 'rgba(8,13,26,.78)'; c.beginPath(); c.roundRect(x0, y - h / 2, w, h, h / 2); c.fill();
    c.fillStyle = view.get(s.id).off ? GREY : s.color; disc(c, x0 + fs * 0.65, y, fs * 0.26); c.fillStyle = view.get(s.id).off ? '#9aa5bc' : '#f3f6fc'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(str, x0 + fs * 1.1, y + 0.5);
  }
  const labels = (dx, dy) => { const some = crowd() ? ranking(g).slice(0, 3) : order(); for (const s of some) { const p = spot(s); if (crowd()) label(s, p.x, p.y - p.s * 1.05, 'center'); else label(s, p.x - p.s * dx, p.y - p.s * dy); } };
  // A short ring on the ground: green for right, red for wrong.
  function pulse(p, r) { for (const [t0, col] of [[p.v.good, '74,222,150'], [p.v.bad, '248,96,96']]) { const t = (now - t0) / 0.9; if (t < 0 || t > 1) continue; c.strokeStyle = `rgba(${col},${(1 - t) * 0.9})`; c.lineWidth = 2.5; c.beginPath(); c.ellipse(p.x, p.y, r * (0.4 + t), r * (0.4 + t) * 0.2, 0, 0, TAU); c.stroke(); } }
  const moving = (v) => v.speed > 0.02; const shaken = (v) => now - v.bad >= 0 && now - v.bad < 1.1;

  // ---------- backgrounds, painted once for each size ----------
  function sky(b, stops, h = H) { const q = b.createLinearGradient(0, 0, 0, h); stops.forEach(([p, col]) => q.addColorStop(p, col)); b.fillStyle = q; b.fillRect(0, 0, W, h); }
  const stars = (b, n, h) => { for (let i = 0; i < n; i++) { b.fillStyle = `rgba(255,255,255,${0.2 + hash(i) * 0.7})`; disc(b, hash(i + 300) * W, hash(i + 700) * h, 0.4 + hash(i + 90) * 0.9); } };
  function ridge(b, y, amp, color, s, step = 26) { b.fillStyle = color; b.beginPath(); b.moveTo(0, H); for (let x = 0; x <= W + step; x += step) b.lineTo(x, y - amp * (0.5 * sin(x * 0.006 + s) + 0.3 * sin(x * 0.017 + s * 2) + 0.35 * hash(Math.round(x / step) + s * 50))); b.lineTo(W, H); b.fill(); }
  function city(b, base, color, s, tall, lit) { let x = 0; for (let i = 0; x < W; i++) { const w = 14 + hash(i + s) * 34; const h = tall * (0.3 + 0.7 * hash(i + s + 40)); b.fillStyle = color; b.fillRect(x, base - h, w, h + 2); for (let y = base - h + 5; y < base - 4; y += 7) for (let q = x + 3; q < x + w - 4; q += 6) if (hash(q * 3.1 + y * 7.7 + s) > 0.62) { b.fillStyle = hash(q + y) > 0.4 ? `rgba(255,214,140,${lit})` : `rgba(150,200,255,${lit})`; b.fillRect(q, y, 2, 3); } x += w + hash(i + s + 9) * 5; } }
  function stand(b, y0, y1) {   // seats full of people, under a roof
    const q = b.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, '#0c1426'); q.addColorStop(1, '#1c2a49'); b.fillStyle = q; b.fillRect(0, y0, W, y1 - y0); const rowsN = max(7, Math.round((y1 - y0) / 11)); const cols = ['#5a6b92', '#8896b8', '#3e4c70', '#a9553f', '#b9974e', '#4c7ba6', '#6d7a9c'];
    for (let r = 0; r < rowsN; r++) { const y = lerp(y0 + 5, y1 - 5, r / (rowsN - 1)); const z = lerp(1.1, 2.1, r / rowsN); for (let x = (r % 2) * z; x < W; x += z * 2.7) { const v = hash(x * 1.3 + r * 77); if (v < 0.16) continue; b.fillStyle = cols[Math.floor(v * 40) % cols.length]; b.globalAlpha = 0.35 + 0.5 * (r / rowsN); b.fillRect(x, y, z * 1.6, z * 1.8); b.fillStyle = '#c79b7c'; disc(b, x + z * 0.8, y - z * 0.4, z * 0.6); } } b.globalAlpha = 1;
    b.fillStyle = '#070c18'; b.fillRect(0, y0 - 4, W, 5);
  }
  // A stadium by day: sky, trees, a full stand with people you can make out, and boards.
  function daySky(b, y) {
    sky(b, [[0, '#4f9fe0'], [1, '#cfe9fb']], y); const q0 = b.createRadialGradient(W * 0.86, y * 0.08, 0, W * 0.86, y * 0.08, H * 0.5); q0.addColorStop(0, 'rgba(255,246,214,.95)'); q0.addColorStop(1, 'rgba(255,246,214,0)'); b.fillStyle = q0; b.fillRect(0, 0, W, y);
  }
  function dayStand(b, y) {
    for (let x = 0, i = 0; x < W + 30; x += H * 0.09, i++) { const r = H * (0.06 + hash(i) * 0.05); b.fillStyle = shade('#3f8a4c', -0.25 + hash(i + 5) * 0.2); disc(b, x, y * 0.24, r); b.fillStyle = 'rgba(190,230,150,.22)'; disc(b, x - r * 0.25, y * 0.24 - r * 0.3, r * 0.55); }
    const y0 = y * 0.22; const y1 = y * 0.76; const q = b.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, '#9fb0c9'); q.addColorStop(1, '#c6d2e3'); b.fillStyle = q; b.fillRect(0, y0, W, y1 - y0); const n = max(3, Math.round((y1 - y0) / (H * 0.075))); const z = ((y1 - y0) / n) * 0.62; const shirts = ['#d9534f', '#3f7fd0', '#e8b23e', '#4aa377', '#f1f4f8', '#7f6bc4', '#5fa9c9', '#e58a4e', '#33415f'];
    for (let r = 0; r < n; r++) { const base = y0 + ((r + 1) * (y1 - y0)) / n; b.fillStyle = 'rgba(50,65,95,.28)'; b.fillRect(0, base - 1.2, W, 1.2); for (let x = (r % 2) * z * 0.45, i = 0; x < W; x += z * 0.92, i++) { const v = hash(i * 2.3 + r * 91); if (v < 0.08) continue; const up = v > 0.78; const col = shirts[Math.floor(v * 97) % shirts.length]; const sk = SKIN[Math.floor(v * 61) % SKIN.length]; if (up) { b.strokeStyle = sk; b.lineWidth = z * 0.13; b.beginPath(); b.moveTo(x - z * 0.24, base - z * 0.55); b.lineTo(x - z * 0.4, base - z * 1.25); b.moveTo(x + z * 0.24, base - z * 0.55); b.lineTo(x + z * 0.38, base - z * 1.25); b.stroke(); } b.fillStyle = col; b.beginPath(); b.roundRect(x - z * 0.32, base - z * 0.72, z * 0.64, z * 0.74, z * 0.2); b.fill(); b.fillStyle = sk; disc(b, x, base - z * 0.95, z * 0.24, z * 0.27); b.fillStyle = HAIR[i % 4]; b.beginPath(); b.arc(x, base - z * 1.0, z * 0.26, PI, TAU); b.fill(); } }
    b.fillStyle = 'rgba(205,225,245,.2)'; b.fillRect(0, y0, W, y1 - y0); for (let x = W * 0.02; x < W; x += H * 1.15) { b.fillStyle = '#e9eef6'; b.fillRect(x, y0 - H * 0.03, H * 0.022, y1 - y0 + H * 0.03); }
  }
  function boards(b, y, board, wide2) { const w = H * 1.05; const y1 = y * 0.76; const bh = y * 0.17; for (let x = 0, i = 0; x < wide2; x += w, i++) { b.fillStyle = i % 2 ? '#14284f' : '#f4f7fb'; b.fillRect(x, y1, w + 1, bh); b.fillStyle = i % 2 ? '#f4f7fb' : '#14284f'; b.font = `700 ${bh * 0.52}px "Space Grotesk", ${FONT}`; b.textAlign = 'center'; b.textBaseline = 'middle'; b.fillText(i % 2 ? 'PHYSICS PORTAL' : board, x + w / 2, y1 + bh * 0.54); } b.fillStyle = '#33456b'; b.fillRect(0, y1 + bh, wide2, 1.5); }
  function lamp(b, x, y, r) { b.fillStyle = '#0a1020'; b.fillRect(x - 1.5, y, 3, H * 0.4); b.fillStyle = '#eaf3ff'; for (let i = -2; i <= 2; i++) for (let j = 0; j < 2; j++) disc(b, x + i * r * 0.07, y + j * r * 0.07, r * 0.024); const q = b.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(205,228,255,.55)'); q.addColorStop(0.25, 'rgba(150,190,255,.16)'); q.addColorStop(1, 'rgba(120,160,255,0)'); b.fillStyle = q; b.fillRect(x - r, y - r, 2 * r, 2 * r); }
  const chequer = (b, x, y0, y1, w = 5) => { for (let y = y0, i = 0; y < y1; y += w, i++) for (let k = 0; k < 2; k++) { b.fillStyle = (i + k) % 2 ? '#f4f6fa' : '#141a28'; b.fillRect(x + k * w, y, w, min(w, y1 - y)); } };
  const moonlight = (b, x, y, r) => { const q = b.createRadialGradient(x - r * 0.35, y - r * 0.3, r * 0.1, x, y, r); q.addColorStop(0, '#f1f2f5'); q.addColorStop(0.7, '#b3b8c4'); q.addColorStop(1, '#5d6476'); b.fillStyle = q; disc(b, x, y, r); b.save(); b.beginPath(); b.arc(x, y, r, 0, TAU); b.clip(); for (let i = 0; i < 26; i++) { const a = hash(i) * TAU; const d = Math.sqrt(hash(i + 50)) * r; const z = r * (0.025 + hash(i + 20) * 0.1); b.fillStyle = 'rgba(70,78,98,.28)'; disc(b, x + cos(a) * d, y + sin(a) * d, z, z * 0.9); b.fillStyle = 'rgba(255,255,255,.14)'; disc(b, x + cos(a) * d + z * 0.18, y + sin(a) * d + z * 0.18, z * 0.8, z * 0.72); } b.restore(); };
  const speck = (b, y, dark, light, w) => { for (let i = 0; i < W; i++) { b.fillStyle = i % 2 ? dark : light; b.fillRect(hash(i) * W, y + hash(i + 9) * (H - y), w, 1); } };
  // Paints that stay where they are.
  const BACK = {
    relay(b) { daySky(b, topY()); },
    gp(b) { const y = topY(); sky(b, [[0, '#080b1c'], [0.7, '#27244f'], [1, '#6a3a5c']], y); },
    regatta(b) {
      const y = topY(); sky(b, [[0, '#1b2a55'], [0.55, '#a9607a'], [1, '#f2b27a']], y); b.fillStyle = '#ffe9c4'; disc(b, W * 0.72, y * 0.6, H * 0.055); const q = b.createRadialGradient(W * 0.72, y * 0.6, 0, W * 0.72, y * 0.6, H * 0.9); q.addColorStop(0, 'rgba(255,220,160,.55)'); q.addColorStop(1, 'rgba(255,200,140,0)'); b.fillStyle = q; b.fillRect(0, 0, W, y);
      const w = b.createLinearGradient(0, y, 0, H); w.addColorStop(0, '#c08876'); w.addColorStop(0.18, '#5d6286'); w.addColorStop(1, '#13294a'); b.fillStyle = w; b.fillRect(0, y, W, H - y);
    },
    rocket(b) {
      sky(b, [[0, '#04060f'], [1, '#0a1128']]); for (const [x, y, col] of [[0.35, 0.3, 'rgba(90,70,190,.28)'], [0.62, 0.75, 'rgba(30,110,170,.25)'], [0.5, 0.45, 'rgba(170,60,120,.13)']]) { const q = b.createRadialGradient(W * x, H * y, 0, W * x, H * y, W * 0.28); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); b.fillStyle = q; b.fillRect(0, 0, W, H); } 
      const r = H * 1.5; const x = -r + max(W * 0.075, 46); const q = b.createRadialGradient(x, H * 0.5, r * 0.9, x, H * 0.5, r * 1.05); q.addColorStop(0, '#1d5fae'); q.addColorStop(0.62, '#2f86d6'); q.addColorStop(0.68, 'rgba(120,200,255,.55)'); q.addColorStop(1, 'rgba(80,160,255,0)'); b.fillStyle = q; disc(b, x, H * 0.5, r * 1.05); b.save(); b.beginPath(); b.arc(x, H * 0.5, r, 0, TAU); b.clip(); for (let i = 0; i < 14; i++) { b.fillStyle = i % 3 ? 'rgba(255,255,255,.33)' : 'rgba(60,140,90,.6)'; disc(b, hash(i) * max(W * 0.08, 46), hash(i + 5) * H, 12 + hash(i + 2) * 26, 3 + hash(i + 8) * 8); } b.restore(); moonlight(b, W + H * 0.12, H * 0.5, max(H * 0.42, W * 0.09));
    },
    climb(b) { sky(b, [[0, '#14264f'], [0.55, '#5f7fb0'], [1, '#e6c3b0']]); },
    glass(b) { sky(b, [[0, '#060a1a'], [0.6, '#152552'], [1, '#2a4a80']]); stars(b, W / 12, topY()); },
    tug(b) {
      const y = H * 0.6; daySky(b, y * 1.04); dayStand(b, y * 1.04); boards(b, y * 1.04, 'TUG OF WAR', W); const q = b.createLinearGradient(0, y, 0, H); q.addColorStop(0, '#4c9a3f'); q.addColorStop(1, '#6bbb50'); b.fillStyle = q; b.fillRect(0, y, W, H - y); for (let i = 0; i < 12; i += 2) { b.fillStyle = 'rgba(255,255,255,.09)'; b.fillRect((i * W) / 12, y, W / 12, H - y); }
      for (const [x, col] of [[0.5, '#f4f6fa'], [0.35, g.sides[0].color], [0.65, g.sides[1].color]]) { b.fillStyle = col; path(b, [[-2, y + 3], [2, y + 3], [4, H], [-4, H]], W * x, 0, 1); b.fill(); }
    },
    boss(b) { sky(b, [[0, '#05060f'], [1, '#111231']]); for (const [x, y, col] of [[0.75, 0.4, 'rgba(210,80,50,.25)'], [0.3, 0.7, 'rgba(50,90,200,.22)']]) { const q = b.createRadialGradient(W * x, H * y, 0, W * x, H * y, W * 0.33); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); b.fillStyle = q; b.fillRect(0, 0, W, H); }  },
    podium(b) { sky(b, [[0, '#070b19'], [1, '#1b2a50']]); stand(b, H * 0.3, H * 0.7); b.fillStyle = 'rgba(7,11,25,.45)'; b.fillRect(0, 0, W, H); for (const x of [0.12, 0.88]) lamp(b, W * x, H * 0.12, H * 0.6); const q = b.createLinearGradient(0, H * 0.7, 0, H); q.addColorStop(0, '#18233f'); q.addColorStop(1, '#0b1122'); b.fillStyle = q; b.fillRect(0, H * 0.7, W, H); },
  };
  const make = (w, paint) => { const cv = document.createElement('canvas'); cv.width = max(1, Math.round(w * K)); cv.height = H * K; const b = cv.getContext('2d'); b.scale(K, K); paint(b); return cv; };
  function backdrop(name) { const key = `${name}:${count()}`; if (back?.key !== key) back = { key, cv: make(W, BACK[name]) }; c.drawImage(back.cv, 0, 0, W, H); }
  // Scenery that rolls past without an end. speed 1 = as fast as the ground. Without a tile
  // width the picture is followed by its mirror image, so there is no visible join.
  function roll(name, speed, paint, tile = 0) {
    const key = `${name}:${count()}`; const w = tile || W; if (!layers.has(key)) layers.set(key, make(w, paint)); const cv = layers.get(key); const at = dist * speed;
    for (let i = Math.floor(at / w), x = i * w - at; x < W; i += 1, x += w) { if (tile || i % 2 === 0) c.drawImage(cv, x, 0, w + 0.5, H); else { c.save(); c.translate(x + w, 0); c.scale(-1, 1); c.drawImage(cv, -0.5, 0, w + 0.5, H); c.restore(); } }
  }
  // How far everybody is: a thin line with the finish at its end.
  function rail() {
    if (bare) return; const x0 = W * (W < 520 ? 0.12 : 0.3); const x1 = W - x0; const y = 11; c.fillStyle = 'rgba(8,13,26,.72)'; c.beginPath(); c.roundRect(x0 - 12, y - 8, x1 - x0 + 30, 16, 8); c.fill(); c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(x0, y - 1, x1 - x0, 2); for (let k = 1; k < g.goal; k++) c.fillRect(lerp(x0, x1, k / g.goal), y - 2.5, 1, 5);
    for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#fff' : '#10182b'; c.fillRect(x1 + 5 + (i % 3) * 3, y - 5 + Math.floor(i / 3) * 3, 3, 3); }
    for (const s of ranking(g).reverse()) { const v = view.get(s.id); const x = lerp(x0, x1, v.at / g.goal); c.fillStyle = '#fff'; disc(c, x, y, 5.6); c.fillStyle = v.off ? GREY : s.color; disc(c, x, y, 4.4); }
  }
  // The finish comes into view only when somebody gets there.
  const finishX = () => (won ? lerp(W + 80, ends()[1] + size() * 0.25, ease(clamp((now - won) / 1.9))) : null);
  const finishLine = () => { const x = finishX(); if (x !== null) chequer(c, x, topY(), H, max(5, H * 0.03)); };

  // ---------- one picture of each game ----------
  // Everybody keeps going; a right answer is a sprint. With calm effects they stand between answers.
  const feet = (p, mode, slow, fast) => { const v = p.v; const go = moving(v) || !calm; if (go) v.phase += v.dt * lerp(slow, fast, clamp(v.speed * 4)); const pose = shaken(v) ? 'stumble' : go ? mode : v.off ? 'spent' : ''; return { pose, p: go ? v.phase : now * 1.6 + p.i }; };
  const shadow = (p, r = 0.2) => { c.fillStyle = 'rgba(0,0,0,.38)'; disc(c, p.x, p.y, p.s * r, p.s * 0.022); };
  const DRAW = {
    relay() {
      const y = topY(); backdrop('relay'); roll('stand', 0.45, (b) => dayStand(b, y)); roll('boards', 0.8, (b) => boards(b, y, 'RELAY RACE', H * 2.1), H * 2.1);
      roll('track', 1, (b) => { b.fillStyle = '#5aa648'; b.fillRect(0, y * 0.94, W, y * 0.08); const q = b.createLinearGradient(0, y, 0, H); q.addColorStop(0, '#c2512f'); q.addColorStop(1, '#dd6c45'); b.fillStyle = q; b.fillRect(0, y, W, H - y); speck(b, y, 'rgba(0,0,0,.09)', 'rgba(255,255,255,.08)', 3); for (let i = 0; i <= rows(); i++) { b.fillStyle = 'rgba(255,255,255,.72)'; b.fillRect(0, y + i * lane(), W, 1.4); } }); roll('metres', 1, (b) => { b.fillStyle = 'rgba(255,255,255,.35)'; b.fillRect(0, y, 2, H - y); }, H * 1.6); finishLine();
      for (const s of order()) { const p = spot(s); pulse(p, p.s * 0.6); shadow(p); const [hx, hy] = person(c, p.x, p.y, p.s, lookOf(s, p.i, p.v.off), feet(p, 'run', 8.5, 14)); c.save(); c.translate(hx, hy); c.rotate(-0.5); c.fillStyle = '#f5d565'; c.fillRect(-p.s * 0.05, -p.s * 0.012, p.s * 0.13, p.s * 0.026); c.restore(); if (moving(p.v) && Math.random() < 0.3) dust(p.x - p.s * 0.1, p.y - 2, 'rgba(230,170,140,.2)'); } labels(0.24, 0.42); rail();
    },
    gp() {
      const y = topY(); backdrop('gp'); roll('far', 0.08, (b) => city(b, y * 0.86, '#11162c', 3, y * 0.62, 0.5)); roll('near', 0.18, (b) => { city(b, y * 0.88, '#0a0f1f', 60, y * 0.36, 0.75); for (let i = 0; i < 6; i++) lamp(b, W * (0.06 + i * 0.176), y * 0.25, H * 0.24); }); const kerb = H * 0.24;
      roll('kerb', 1, (b) => { for (let x = 0; x < kerb * 20; x += kerb) { b.fillStyle = '#c9d0dd'; b.fillRect(x, y * 0.86, kerb + 1, y * 0.08); b.fillStyle = '#8a93a8'; b.fillRect(x, y * 0.895, kerb + 1, 1.5); b.fillRect(x, y * 0.86, 2, y * 0.08); b.fillStyle = '#d43d3d'; b.fillRect(x, y * 0.94, kerb / 2, y * 0.07); b.fillStyle = '#eef1f6'; b.fillRect(x + kerb / 2, y * 0.94, kerb / 2 + 1, y * 0.07); } }, kerb * 20);
      roll('road', 1, (b) => { const q = b.createLinearGradient(0, y, 0, H); q.addColorStop(0, '#22283a'); q.addColorStop(1, '#3b4358'); b.fillStyle = q; b.fillRect(0, y, W, H - y); speck(b, y, 'rgba(0,0,0,.16)', 'rgba(255,255,255,.06)', 7); }); const dash = H * 0.55; roll('dash', 1, (b) => { b.fillStyle = 'rgba(255,255,255,.3)'; for (let i = 1; i < rows(); i++) for (let k = 0; k < 10; k++) b.fillRect(k * dash, y + i * lane(), dash * 0.5, 1.6); }, dash * 10); finishLine(); for (const s of order()) { const p = spot(s); const L = p.s * 1.9; pulse(p, L * 0.45); p.v.phase += p.v.dt * (p.v.speed * 60 + (calm ? 0 : 16)); const jit = moving(p.v) ? sin(now * 70) * 0.5 : calm ? 0 : sin(now * 23 + p.i) * 0.35; c.save(); c.translate(p.x + (shaken(p.v) ? sin(now * 45) * 2 : 0), p.y + jit); drawCar(c, L, p.v.off ? GREY : s.color, p.v.phase, max(calm ? 0 : 0.25, clamp(p.v.speed * 3))); c.restore(); if (!calm) { c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 1; for (let i = 0; i < 4; i++) { const y = p.y - L * (0.05 + i * 0.05); const x = p.x - L * (0.6 + hash(i + Math.floor(now * 20)) * 0.6); c.beginPath(); c.moveTo(x, y); c.lineTo(x - L * 0.5, y); c.stroke(); } } if (shaken(p.v) && Math.random() < 0.5) dust(p.x - L * 0.3, p.y - 3, 'rgba(210,215,225,.35)', 2); } labels(1.05, 0.2); rail(); },
    regatta() {
      backdrop('regatta'); const y0 = topY(); roll('hills', 0.05, (b) => { ridge(b, y0 * 0.72, H * 0.13, '#6a4a6c', 1); b.clearRect(0, y0, W, H); }); roll('hills2', 0.12, (b) => { ridge(b, y0 * 0.86, H * 0.09, '#3d3557', 4); b.clearRect(0, y0, W, H); }); roll('trees', 0.28, (b) => { for (let x = 0; x < W; x += 6) { b.fillStyle = '#1e2239'; disc(b, x, y0 - 1, 5 + hash(x) * 5, 4 + hash(x + 5) * 9); } b.clearRect(0, y0, W, H); }); for (let i = 0; i < 46; i++) { const y = y0 + (i / 46) ** 1.5 * (H - y0); const x = ((((hash(i) - (dist / W) * (0.4 + i / 60)) % 1) + 1) % 1) * (W + 80) - 80; c.fillStyle = `rgba(255,205,160,${0.1 + 0.12 * abs(sin(now * 0.9 + i))})`; c.fillRect(x, y, 16 + i * 1.3, 1 + i / 40); } for (let i = 0; i < 9; i++) { const y = lerp(y0 + 2, H * 0.8, i / 9); c.fillStyle = `rgba(255,232,190,${0.42 - i * 0.04})`; const w = H * (0.12 + 0.03 * sin(now * 1.7 + i * 2)); c.fillRect(W * 0.72 - w / 2, y, w, 1.6); }
      const gapB = H * 0.75; const fin = finishX(); for (let r = 0; r <= rows(); r++) { for (let x = -(dist % gapB), k = 0; x < W + 5; x += gapB, k++) { c.fillStyle = '#f1f4f8'; disc(c, x, y0 + r * lane() + sin(now * 1.4 + r) * 0.8, 1.8); } if (fin !== null) { c.fillStyle = '#ef4444'; disc(c, fin, y0 + r * lane(), 4); } }
      for (const s of order()) {
        const p = spot(s); const L = p.s * 2.5; const v = p.v; const go = moving(v) || !calm; if (go) v.phase += v.dt * lerp(3.4, 7.5, clamp(v.speed * 4)); const y = p.y + sin(now * 1.5 + p.i) * 1; const ph = go ? v.phase : PI * 0.9; const k = 0.5 + 0.5 * cos(ph); const inWater = go && sin(ph) > 0; const col = v.off ? GREY : s.color; pulse({ ...p, y }, L * 0.4); c.fillStyle = 'rgba(8,18,38,.4)'; disc(c, p.x, y + p.s * 0.05, L * 0.46, p.s * 0.05); if (go) { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.2; for (const q of [0.03, 0.09]) { c.beginPath(); c.moveTo(p.x + L * 0.42, y); c.quadraticCurveTo(p.x, y + p.s * q * 2, p.x - L * 0.7, y + p.s * q * 2.4); c.stroke(); } }
        const lock = [p.x - p.s * 0.1, y - p.s * 0.17]; const hands = [lerp(p.x + p.s * 0.02, p.x - p.s * 0.3, k), y - p.s * 0.26]; const blade = [p.x + lerp(-0.62, 0.55, k) * p.s, y + p.s * (inWater ? 0.05 : -0.1)]; const oar = (dim, off) => { c.strokeStyle = shade('#d9c7a0', dim); c.lineWidth = max(1, p.s * 0.02); c.beginPath(); c.moveTo(hands[0], hands[1] - off); c.lineTo(lock[0], lock[1] - off); c.lineTo(blade[0], blade[1] - off); c.stroke(); limb(c, blade[0] - p.s * 0.02, blade[1] - off, blade[0] + p.s * 0.05, blade[1] - off + 1, p.s * 0.026, p.s * 0.032, shade(v.off ? '#7a859c' : s.color, dim)); }; oar(-0.45, p.s * 0.12);
        const seat = lerp(p.x + p.s * 0.16, p.x - p.s * 0.05, k); person(c, seat, y - p.s * 0.1, p.s * 0.95, lookOf(s, p.i, v.off), { pose: 'row', p: ph, dir: -1, sit: true, hands }); const q = c.createLinearGradient(0, y - p.s * 0.12, 0, y + p.s * 0.05); q.addColorStop(0, shade(v.off ? '#7a859c' : s.color, 0.3)); q.addColorStop(1, shade(col[0] === '#' ? col : '#333333', -0.5)); c.fillStyle = q; c.beginPath(); c.moveTo(p.x - L * 0.5, y - p.s * 0.09); c.quadraticCurveTo(p.x, y - p.s * 0.115, p.x + L * 0.52, y - p.s * 0.1); c.quadraticCurveTo(p.x + L * 0.25, y + p.s * 0.055, p.x, y + p.s * 0.05); c.quadraticCurveTo(p.x - L * 0.3, y + p.s * 0.05, p.x - L * 0.5, y - p.s * 0.09); c.fill(); oar(0, 0); if (inWater && Math.random() < 0.3) spray(blade[0], blade[1], 2, () => ({ vx: rnd(-40, 10), vy: rnd(-50, -15), g: 190, life: 0.5, size: rnd(0.8, 1.8), color: 'rgba(235,245,255,.8)' }));
      } labels(1.3, 0.12); rail();
    },
    rocket() { backdrop('rocket'); roll('stars', 0.16, (b) => { stars(b, W / 6, H); }); roll('stars2', 0.5, (b) => stars(b, W / 26, H)); c.save(); c.drawImage(back.cv, 0, 0, W * 0.14 * K, H * K, 0, 0, W * 0.14, H); c.drawImage(back.cv, W * 0.84 * K, 0, W * 0.16 * K, H * K, W * 0.84, 0, W * 0.16, H); c.restore(); const [a, e] = ends(); for (const s of order()) { const p = spot(s); const L = p.s * 1.7; const v = p.v; if (!crowd()) { c.strokeStyle = 'rgba(160,190,240,.16)'; c.setLineDash([2, 8]); c.lineWidth = 1.2; c.beginPath(); c.moveTo(a - L * 0.4, p.y); c.lineTo(e + L * 0.6, p.y); c.stroke(); c.setLineDash([]); } const w = shaken(v) ? sin(now * 22) * 0.09 * (1.1 - (now - v.bad)) : sin(now * 0.9 + p.i) * 0.012; pulse(p, L * 0.4); if (moving(v)) glow(p.x - L * 0.55, p.y, L * 0.5, 'rgba(255,150,80,.55)', clamp(v.speed * 3)); c.save(); c.translate(p.x, p.y + sin(now * 0.9 + p.i) * 1.5); c.rotate(w); drawRocket(c, L, v.off ? GREY : s.color, v.off ? 0 : max(calm ? 0.08 : 0.26, clamp(v.speed * 2.4)), now + p.i); c.restore(); if (shaken(v) && Math.random() < 0.5) spray(p.x - L * 0.4, p.y, 1, () => ({ vx: rnd(-60, -20), vy: rnd(-14, 14), life: rnd(0.5, 1), size: rnd(3, 6), color: 'rgba(150,160,180,.3)', grow: 1 })); } labels(0.1, -0.3); },
    climb() {
      backdrop('climb'); roll('peaks', 0.06, (b) => ridge(b, H * 0.45, H * 0.3, '#7c92b8', 2, 34)); roll('peaks2', 0.16, (b) => ridge(b, H * 0.6, H * 0.28, '#53698f', 5, 30));
      const q0 = c.createLinearGradient(0, H * 0.4, 0, H); q0.addColorStop(0, '#f4f8ff'); q0.addColorStop(0.5, '#b9cbe6'); q0.addColorStop(1, '#6f88b3'); c.fillStyle = q0; path(c, [[0, H], [0, slope(0)], [W, slope(W)], [W, H]]); c.fill(); const span = W + 60;
      for (let i = 0; i < W / 14; i++) { const x = ((((hash(i) * span - dist) % span) + span) % span) - 30; const z = 4 + hash(i + 8) * 15; const y = slope(x) + (i % 5 ? 10 + hash(i + 40) * H * 0.42 : 1); c.fillStyle = `rgba(60,82,122,${0.18 + hash(i + 3) * 0.3})`; path(c, [[-1, 0.2], [-0.2, -0.45], [0.5, -0.15], [1.1, 0.3]], x, y, z); c.fill(); }
      const fx = finishX(); if (fx !== null) { const fy = slope(min(W, fx)) + 4; c.strokeStyle = '#26324d'; c.lineWidth = 2; c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - H * 0.36); c.stroke(); c.fillStyle = '#e5484d'; c.beginPath(); c.moveTo(fx, fy - H * 0.36); for (let i = 0; i <= 8; i++) c.lineTo(fx - i * H * 0.022, fy - H * 0.36 + sin(now * 4 - i * 0.8) * i * 0.4); for (let i = 8; i >= 0; i--) c.lineTo(fx - i * H * 0.022, fy - H * 0.25 + sin(now * 4 - i * 0.8) * i * 0.4); c.fill(); }
      if (!calm) for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(255,255,255,${0.25 + hash(i) * 0.5})`; disc(c, ((hash(i) + 1 - ((now * (0.02 + hash(i + 4) * 0.03)) % 1)) % 1) * W, ((hash(i + 60) + now * 0.05) % 1) * H, 0.6 + hash(i + 2) * 1.1); }
      for (const s of order()) { const p = spot(s); pulse(p, p.s * 0.5); shadow(p); const f = feet(p, 'hike', 4.2, 9); const look = lookOf(s, p.i, p.v.off); c.fillStyle = shade(p.v.off ? '#4b556d' : '#24304d', 0); const l = { hike: 0.42, stumble: 0.75, spent: 0.95 }[f.pose] || 0.04; c.save(); c.translate(p.x + sin(l) * p.s * 0.22, p.y - p.s * (0.42 + 0.26 * cos(l))); c.rotate(l); c.beginPath(); c.roundRect(-p.s * 0.155, -p.s * 0.12, p.s * 0.13, p.s * 0.25, p.s * 0.04); c.fill(); c.restore(); const [hx, hy] = person(c, p.x, p.y, p.s, look, f); c.strokeStyle = '#d6deea'; c.lineWidth = max(1, p.s * 0.016); c.beginPath(); c.moveTo(hx - p.s * 0.03, hy - p.s * 0.04); c.lineTo(hx + p.s * 0.08, max(hy + p.s * 0.1, p.y - p.s * 0.02)); c.stroke(); } labels(0.26, 0.4); rail();
    },
    glass() {
      const gap = pane(); const y0 = topY(); const lh = lane(); backdrop('glass'); roll('city', 0.06, (b) => city(b, H, '#0d1630', 7, H * 0.62, 0.35)); roll('city2', 0.15, (b) => city(b, H, '#091022', 33, H * 0.36, 0.8)); const first = Math.floor(dist / gap) - 1; const fin = finishX(); const stop = fin === null ? W + gap : fin;
      for (let r = 0; r < rows(); r++) {
        const s = g.sides[r]; const p = spot(s); const y = y0 + lh * r; c.fillStyle = 'rgba(190,215,250,.6)'; c.fillRect(0, y + lh * 0.12, stop, 1.4); c.fillRect(0, y + lh * 0.96, stop, 2);
        for (let k = first; k * gap - dist < W + gap; k++) { const x = k * gap - dist; if (x + gap > stop + gap * 0.4 || panes.has(`${r}:${k}`)) continue; const on = !crowd() && p.x >= x && p.x < x + gap; const w = gap * 0.93; c.fillStyle = on ? s.color : 'rgba(165,205,250,.24)'; c.globalAlpha = on ? 0.6 : 1; path(c, [[x + 6, y + lh * 0.14], [x + w + 6, y + lh * 0.14], [x + w, y + lh * 0.94], [x, y + lh * 0.94]]); c.fill(); c.globalAlpha = 1; c.strokeStyle = 'rgba(225,240,255,.5)'; c.lineWidth = 0.9; c.stroke(); c.strokeStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.moveTo(x + w * 0.38, y + lh * 0.8); c.lineTo(x + w * 0.6, y + lh * 0.28); c.stroke(); }
      }
      if (fin !== null) { c.fillStyle = '#33415f'; c.fillRect(fin, y0, W, H); c.fillStyle = '#7e8daa'; c.fillRect(fin, y0, W, 2); chequer(c, fin, y0, H, max(5, H * 0.03)); }
      for (const s of order()) { const p = spot(s); const ft = now - p.v.fall; if (ft >= 0 && ft < 1.3) { c.save(); c.beginPath(); c.rect(0, 0, W, H); c.globalAlpha = clamp(1.3 - ft); person(c, p.x, p.y + ft * ft * H * 0.6, p.s, lookOf(s, p.i, false), { pose: 'fall', p: now * 12, rot: ft * 0.9 }); c.restore(); continue; } pulse(p, p.s * 0.5); shadow(p); person(c, p.x, p.y, p.s, lookOf(s, p.i, p.v.off), feet(p, 'run', 8.5, 13)); } labels(0.24, 0.45); rail();
    },
    tug() {
      backdrop('tug'); const [A, B] = g.sides; const s0 = min(H * 0.6, W * 0.16); const strain = max(0, 1 - (now - max(view.get(A.id).good, view.get(B.id).good)) / 2.2); const s = s0; const gy = H * 0.93; const heave = calm ? 0 : sin(now * 2.1) * 0.7 + sin(now * 5.3) * 0.3; const jig = heave * s0 * 0.07 + (strain > 0 && strain <= 1 ? sin(now * 26) * 1.6 * strain : 0); const cx = W / 2 + rope * W * 0.15 + jig; const ry = gy - s * 0.5; const size3 = (t) => clamp(t.players.length || 4, 3, W < 520 ? 3 : 5); const step = s * 0.46; const far = [size3(A), size3(B)].map((n) => s * 0.62 + n * step);
      c.lineCap = 'round'; for (const [w, col] of [[s * 0.05, '#6f5230'], [s * 0.034, '#d0a970']]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(cx - far[0], ry + s * 0.06); c.quadraticCurveTo(cx, ry - s * 0.01, cx + far[1], ry + s * 0.06); c.stroke(); } c.strokeStyle = 'rgba(80,55,25,.55)'; c.lineWidth = 1; for (let x = cx - far[0]; x < cx + far[1]; x += 6) { c.beginPath(); c.moveTo(x, ry + s * 0.02); c.lineTo(x + 4, ry - s * 0.005); c.stroke(); }
      [[A, 1], [B, -1]].forEach(([t, dir], ti) => { const v = view.get(t.id); const losing = shaken(v); for (let i = size3(t) - 1; i >= 0; i--) { const x = cx - dir * (s * 0.72 + i * step); c.fillStyle = 'rgba(0,0,0,.35)'; disc(c, x + dir * s * 0.1, gy, s * 0.24, s * 0.02); person(c, x, gy, s * (0.96 + hash(i + ti * 7) * 0.08), { ...lookOf(t, i * 2 + ti, false) }, { pose: losing ? 'stumble' : 'pull', p: calm ? 0 : now * 2.1 * 1.6 + i * 0.5 + ti * PI, dir, hands: [x + dir * s * 0.12, ry + s * 0.03] }); if (!calm && Math.random() < (strain > 0.2 ? 0.1 : 0.012)) dust(x + dir * s * 0.25, gy, 'rgba(190,200,160,.4)'); } });
      c.fillStyle = '#e5484d'; path(c, [[-0.05, 0], [0.05, 0], [0.035, 0.2], [0, 0.16], [-0.035, 0.2]], cx, ry, s); c.fill();
      if (!bare) { const bw = W * 0.3; const by = 10; c.fillStyle = 'rgba(8,13,26,.7)'; c.beginPath(); c.roundRect(W / 2 - bw / 2 - 4, by - 4, bw + 8, 14, 7); c.fill(); const m = W / 2 + rope * bw * 0.5; c.fillStyle = B.color; c.fillRect(W / 2 - bw / 2, by, max(0, m - (W / 2 - bw / 2)), 6); c.fillStyle = A.color; c.fillRect(m, by, max(0, W / 2 + bw / 2 - m), 6); c.fillStyle = '#fff'; c.fillRect(m - 1.5, by - 3, 3, 12); label(A, 10, 14, 'left'); label(B, W - 10, 14); }
    },
    boss() {
      backdrop('boss'); roll('stars', 0.2, (b) => stars(b, W / 6, H)); roll('stars2', 0.7, (b) => stars(b, W / 24, H)); const R = min(H * 0.4, W * 0.16) * (0.72 + 0.28 * rock.hp); const x = W * 0.83; const y = H * 0.52 + sin(now * 0.5) * 3; const hot = clamp(1 - (now - rock.hit) / 0.5);
      if (rock.gone < 1) { glow(x, y, R * 2, 'rgba(255,110,50,.5)', 0.55 + hot * 0.45); c.save(); c.translate(x, y); c.rotate(now * 0.06); c.globalAlpha = 1 - rock.gone; c.scale(1 + rock.gone * 0.7, 1 + rock.gone * 0.7); const pts = Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * TAU; const r = 0.84 + hash(i + 3) * 0.24; return [cos(a) * r, sin(a) * r]; }); const q = c.createRadialGradient(-R * 0.45, -R * 0.4, R * 0.1, 0, 0, R * 1.1); q.addColorStop(0, '#b39a8a'); q.addColorStop(0.5, '#6a5650'); q.addColorStop(1, '#221a20'); c.fillStyle = q; path(c, pts, 0, 0, R); c.fill(); c.save(); c.clip(); for (let i = 0; i < 12; i++) { const a = hash(i + 1) * TAU; const d = hash(i + 30) * R * 0.85; const z = R * (0.06 + hash(i + 9) * 0.13); c.fillStyle = 'rgba(20,14,18,.42)'; disc(c, cos(a) * d, sin(a) * d, z, z * 0.85); c.fillStyle = 'rgba(255,225,200,.09)'; disc(c, cos(a) * d + z * 0.2, sin(a) * d + z * 0.2, z * 0.75, z * 0.6); } c.strokeStyle = `rgba(255,140,60,${0.25 + 0.7 * (1 - rock.hp)})`; c.lineWidth = 1.5 + 2 * (1 - rock.hp); for (let i = 0; i < 6; i++) { let px = cos(i * 1.05) * R * 0.1; let py = sin(i * 1.05) * R * 0.1; c.beginPath(); c.moveTo(px, py); for (let k = 0; k < 4; k++) { px += cos(i * 1.05 + (hash(i * 5 + k) - 0.5) * 1.6) * R * 0.25; py += sin(i * 1.05 + (hash(i * 5 + k) - 0.5) * 1.6) * R * 0.25; c.lineTo(px, py); } c.stroke(); } if (hot) { c.fillStyle = `rgba(255,240,220,${hot * 0.5})`; c.fillRect(-R * 2, -R * 2, R * 4, R * 4); } c.restore(); c.restore(); }
      for (const s of g.sides) { const p = spot(s); const v = p.v; c.save(); c.translate(p.x, p.y); if (!v.off && !calm) { const f = p.s * (0.35 + 0.12 * sin(now * 38 + p.i)); const q = c.createLinearGradient(-p.s * 0.45, 0, -p.s * 0.45 - f, 0); q.addColorStop(0, 'rgba(190,230,255,.95)'); q.addColorStop(1, 'rgba(70,130,255,0)'); c.fillStyle = q; path(c, [[-p.s * 0.45, -p.s * 0.05], [-p.s * 0.45 - f, 0], [-p.s * 0.45, p.s * 0.05]]); c.fill(); } drawShip(c, p.s, v.off ? GREY : s.color, v.off); const sh = (now - v.bad) / 0.9; if (sh >= 0 && sh < 1) { c.strokeStyle = `rgba(120,200,255,${1 - sh})`; c.fillStyle = `rgba(120,200,255,${(1 - sh) * 0.18})`; c.lineWidth = 2; c.beginPath(); c.ellipse(0, 0, p.s * 0.75, p.s * 0.5, 0, 0, TAU); c.fill(); c.stroke(); } c.restore(); }
      if (!calm && rock.gone <= 0) for (const s of g.sides) { const p = spot(s); if (p.v.off) continue; const t = (now * 0.75 + hash(p.i + 4)) % 1; if (t > 0.45) continue; const k = t / 0.45; const x0 = p.x + p.s * 0.6; const x1 = x - R * 0.85; const y1 = y + (hash(p.i + Math.floor(now * 0.75 + hash(p.i + 4)) * 7) - 0.5) * R; c.strokeStyle = s.color; c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath(); c.moveTo(lerp(x0, x1, k), lerp(p.y, y1, k)); c.lineTo(lerp(x0, x1, min(1, k + 0.05)), lerp(p.y, y1, min(1, k + 0.05))); c.stroke(); if (k > 0.94) embers(x1, y1, '#ffcf9a', 2, 60); }
      shots = shots.filter((q) => { const t = (now - q.t0) / q.d; if (t < 0) return true; const s = g.sides.find((z) => z.id === q.id); if (!s) return false; const p = spot(s); if (q.beam) { if (t >= 1) return false; if (!q.done) { q.done = 1; rock.hit = now; embers(x - R * 0.8, y, '#ffb070', 26, 220); } c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; for (const [w, a] of [[9, 0.25], [4, 0.6], [1.6, 1]]) { c.strokeStyle = w < 2 ? '#fff' : s.color; c.globalAlpha = a * (1 - t); c.lineWidth = w * (q.big ? 1.7 : 1); c.beginPath(); c.moveTo(p.x + p.s * 0.55, p.y); c.lineTo(x - R * 0.7, y + (hash(p.i) - 0.5) * R); c.stroke(); } c.restore(); return true; } if (t >= 1) { view.get(q.id).bad = now; embers(p.x + p.s * 0.6, p.y, '#8fd0ff', 14, 130); return false; } const mx = lerp(x - R, p.x + p.s * 0.6, t); const my = lerp(y, p.y, t); c.fillStyle = '#8a7267'; drawShape(c, 'hexagon', mx, my, 6); c.fill(); if (Math.random() < 0.7) spray(mx, my, 1, () => ({ vx: rnd(10, 60), vy: rnd(-10, 10), life: 0.4, size: 2, color: 'rgba(255,150,80,.6)' })); return true; });
      if (!bare && rock.gone < 1) { const w = R * 1.7; c.fillStyle = 'rgba(8,13,26,.7)'; c.beginPath(); c.roundRect(x - w / 2 - 3, 7, w + 6, 12, 6); c.fill(); c.fillStyle = rock.hp > 0.35 ? '#f0883e' : '#e5484d'; c.beginPath(); c.roundRect(x - w / 2, 10, max(0, w * rock.hp), 6, 3); c.fill(); }
      if (crowd()) labels(0, 0); else for (const s of g.sides) { const p = spot(s); label(s, p.x - p.s * 0.62, p.y); }
    },
  };
  function podium() {
    backdrop('podium'); const t = now - final.t0; const n = final.top.length; const s = min(H * 0.42, W * 0.17); const bw = min(W * 0.24, s * 1.25); const slots = [[0, 0.3], [-1, 0.2], [1, 0.13]]; const cx = W / 2; for (const x of [-1, 1]) { const q = c.createLinearGradient(cx, 0, cx, H); q.addColorStop(0, 'rgba(190,215,255,.22)'); q.addColorStop(1, 'rgba(190,215,255,0)'); c.fillStyle = q; path(c, [[cx + x * W * 0.25, 0], [cx + x * W * 0.25 + 12, 0], [cx - x * bw * 0.2 + bw, H], [cx - x * bw * 0.2 - bw, H]]); c.fill(); }
    [2, 1, 0].filter((i) => i < n).forEach((i) => { const side = final.top[i]; const win = final.win.has(side.id); const h = H * (win ? 0.3 : slots[i][1]) * ease(clamp(t * 1.4 - i * 0.12)); const x = cx + slots[i][0] * bw * 1.06; const y = H * 0.95 - h; const q = c.createLinearGradient(0, y, 0, H); q.addColorStop(0, win ? '#d9b65a' : '#53617f'); q.addColorStop(1, win ? '#6b5220' : '#202a42'); c.fillStyle = q; c.fillRect(x - bw / 2, y, bw, h); c.fillStyle = win ? '#f7dd94' : '#8493b3'; c.fillRect(x - bw / 2, y, bw, 3); if (h > 24) { c.font = `700 ${min(h * 0.55, 40)}px "Space Grotesk", ${FONT}`; c.fillStyle = 'rgba(255,255,255,.9)'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(win ? '1' : String(i + 1), x, y + h * 0.55); } c.fillStyle = 'rgba(0,0,0,.4)'; disc(c, x, y + 1, s * 0.2, s * 0.02); person(c, x, y, s, lookOf(side, g.sides.indexOf(side), false), { pose: win ? 'cheer' : '', p: now * (win ? 5 : 1.6) + i }); label(side, x, H * 0.95 + 1, 'center'); });
    if (!calm && t < 7 && Math.random() < 0.55) spray(rnd(0, W), -6, 2, () => ({ vx: rnd(-14, 14), vy: rnd(40, 90), g: 12, life: rnd(2.5, 4), size: rnd(2, 4), flake: rnd(0, 6), color: ['#e8c76a', '#f5e7bd', '#ffffff', final.top[0].color][Math.floor(rnd(0, 4))] }));
  }

  // ---------- drawing ----------
  function frame(t) {
    const dt = min(0.06, max(0, t - last)); last = t; now = t; if (!calm && !still) { dist += dt * H * ({ relay: 0.8, gp: 1.7, regatta: 0.42, climb: 0.26, glass: 0.8, rocket: 0.7, boss: 0.45 }[g.game] || 0); for (const k of panes.keys()) if ((Number(k.split(':')[1]) + 2) * pane() < dist) panes.delete(k); } c.setTransform(K, 0, 0, K, 0, 0); c.globalAlpha = 1;
    for (const v of view.values()) { const q = clamp((t - v.t0) / v.ms); const at = still || (t < v.t0 && v.at !== v.to) ? v.at : lerp(v.from, v.to, ease(q)); v.speed = still ? (v.at > 0 ? 0.3 : 0) : dt ? lerp(v.speed, abs(at - v.at) / dt / 2, 0.35) : 0; v.dt = dt; v.at = at; }
    if (g.game === 'tug') rope += ((view.get(g.sides[1].id).to - view.get(g.sides[0].id).to) / g.goal - rope) * (still ? 1 : 1 - Math.exp(-dt * 2.2));
    if (g.game === 'boss') { rock.hp += (g.boss / g.goal - rock.hp) * (1 - Math.exp(-dt * 4)); if (g.boss <= 0 && !shots.length) { if (!rock.gone) { embers(W * 0.83, H * 0.5, '#ffb070', 120, 420); if (!bare) snd.boom(); } rock.gone = min(1, rock.gone + dt * 1.1); } }
    if (final && t >= final.t0) podium(); else (DRAW[g.game] || DRAW.relay)();
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.age += dt; if (p.age >= p.life) { parts.splice(i, 1); continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; const k = 1 - p.age / p.life; c.globalAlpha = p.flake !== undefined ? min(1, k * 3) : k; c.fillStyle = p.color; if (p.flake !== undefined) { c.save(); c.translate(p.x, p.y); c.rotate(p.flake + p.age * 2); c.scale(1, abs(cos(p.age * 4 + p.flake)) + 0.15); c.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2); c.restore(); } else if (p.streak) { c.strokeStyle = p.color; c.lineWidth = p.size; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05); c.stroke(); } else disc(c, p.x, p.y, p.size * (p.grow ? 1 + (1 - k) * 2 : 1)); } c.globalAlpha = 1;
  }
  const t0 = performance.now(); let skipOne = false;
  // Small menu pictures, and calm scenes between rounds, need only every second frame.
  const loop = (ms) => { if (!alive) return; raf = requestAnimationFrame(loop); const t = (ms - t0) / 1000; skipOne = !skipOne; if ((demo || (calm && t > busyTill)) && skipOne) return; frame(max(0, t)); };
  const ro = new ResizeObserver(fit); ro.observe(canvas); fit(); if (!still) raf = requestAnimationFrame(loop);

  return {
    // events come from rules.js. Returns at once.
    play(events) {
      now = max(now, (performance.now() - t0) / 1000); seen(); busyTill = now + 3.2; let sound = ''; if (!won && g.type !== 'knockout' && g.sides.some((z) => z.steps >= g.goal)) won = now;
      events.forEach((e, i) => {
        const v = view.get(e.id); if (!v || e.type === 'still') return; const late = g.sides.length > 1 ? hash(i + g.asked) * 0.25 : 0;
        if (e.type === 'back') { v.off = false; v.good = now; return; }
        if (e.type === 'right') {
          v.good = now + late; move(v, e.to, e.to - e.from > 1 ? 2.3 : 1.9, late); sound ||= { rocket: 'blast', tug: 'pull', boss: 'zap' }[g.game] || 'whoosh';
          if (g.game === 'boss') shots.push({ id: e.id, beam: true, big: e.big, t0: now + 0.15 + hash(i * 3) * 0.8, d: 0.55 });
          return;
        }
        if (g.game === 'boss') shots.push({ id: e.id, t0: now + hash(i * 3) * 0.5, d: 0.8 }); else v.bad = now + late;
        if (e.to !== e.from) move(v, e.to, 1.2, 0.3); if (e.type === 'out') v.off = true;
        if (g.game === 'glass' && !e.none) { const s = g.sides.find((z) => z.id === e.id); const p = spot(s); const k = Math.floor((p.x + dist) / pane()) + 1; if (!crowd()) panes.set(`${p.i}:${k}`, now); const x = (k + 0.5) * pane() - dist; if (!crowd() || i < 6) spray(x, p.y - lane() * 0.3, 26, () => ({ vx: rnd(-60, 60), vy: rnd(-60, 30), g: 420, life: rnd(0.6, 1.2), size: rnd(1.5, 4), flake: rnd(0, 6), color: 'rgba(205,232,255,.75)' })); if (e.type === 'out') { v.fall = now; v.bad = -9; } sound = 'glass'; }
      });
      if (sound && !bare) snd[sound]?.();
    },
    // The same scene with newer scores (phones get them over the network).
    sync(next) { g = next; seen(); },
    finale() {
      now = max(now, (performance.now() - t0) / 1000); if (!g.winners.length) return; const wait = g.game === 'boss' ? 1.8 : 0; const top = ranking(g).slice(0, 3); final = { t0: now + wait, top, win: new Set(g.winners.map((s) => s.id)) }; busyTill = now + 12; snd.win();
    },
    stop() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); },
  };
}

// A live picture of a game for the menus: the real scene playing a made-up match
// with the real rules. It runs only while it can be seen; a still with reduced motion.
export function preview(canvas, game) {
  const match = () => { const g = newGame({ game, style: 'all', total: 9, sides: [0, 1, 3].slice(0, game === 'tug' ? 2 : 3).map((i, k) => makeSide(`p${k}`, '', i, ['', '', ''])) }); const lead = game === 'boss' ? 0 : 1; g.sides.forEach((s, i) => { s.steps = game === 'tug' ? 0 : lead + (i === 1 ? 1 : 0); }); return g; };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off' || !window.IntersectionObserver) { const g = match(); g.sides.forEach((s, i) => { s.steps += game === 'tug' ? 0 : i + 1; }); requestAnimationFrame(() => createScene(canvas, g, { still: true }).stop()); return () => {}; }
  let scene = null; let timer = 0; let g = null;
  const halt = () => { clearTimeout(timer); scene?.stop(); scene = null; };
  const begin = () => { halt(); g = match(); scene = createScene(canvas, g, { demo: true }); timer = setTimeout(round, 300 + Math.random() * 900); };
  const round = () => {
    if (!canvas.isConnected) { io.disconnect(); halt(); return; } if (g.over) { begin(); return; }
    const ok = g.sides.map(() => Math.random() < 0.66); if (!ok.some(Boolean)) ok[0] = true; if (game === 'tug') ok[1] = !ok[0];
    scene.play(playRound(g, new Map(g.sides.map((s, i) => [s.id, { ok: ok[i] }])))); timer = setTimeout(round, g.over ? 4200 : 2500 + Math.random() * 500);
  };
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !document.hidden) { if (!scene) begin(); } else halt(); }, { threshold: 0.15 }); io.observe(canvas);
  return () => { io.disconnect(); halt(); };
}
