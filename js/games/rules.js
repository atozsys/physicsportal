// Rules of the class games. No screen and no network here, so they are easy to test.
// A side is a team, or one player when everyone plays for themselves.
//   steps:  how far they are (the goal wins)   hearts: lives   out: no lives left
// Except in a knockout, a side that is out comes back with one heart after its next right answer.
export const GAMES = [
  { id: 'relay', icon: '🏃', name: 'Relay Race', line: 'A full stadium and one baton. Every right answer is a sprint.' },
  { id: 'tug', icon: '🪢', name: 'Tug of War', line: 'Two teams, one rope. Pull the marker over your line.' },
  { id: 'gp', icon: '🏎️', name: 'Grand Prix', line: 'Night race. Right answers are full throttle to the flag.' },
  { id: 'rocket', icon: '🚀', name: 'Moon Mission', line: 'Right answers are engine burns. First to reach the Moon wins.' },
  { id: 'regatta', icon: '🚣', name: 'Regatta', line: 'Single sculls at sunset. Each right answer is a power stroke.' },
  { id: 'climb', icon: '🏔️', name: 'Summit', line: 'Climb the ridge in the wind. Reach the flag first.' },
  { id: 'glass', icon: '🌉', name: 'Glass Bridge', line: 'High above the city. A wrong answer breaks the next pane.' },
  { id: 'boss', icon: '☄️', name: 'Asteroid Defence', line: 'Everybody together against one asteroid. Good for 1 player too.' },
];
export const gameById = (id) => GAMES.find((g) => g.id === id) || GAMES[0];

export const TYPES = [
  { id: 'classic', icon: '🎯', name: 'Classic', line: 'Right: move on. Wrong: lose a life. Players who are out can come back.' },
  { id: 'pass', icon: '↪️', name: 'Pass it on', line: 'Wrong or no idea? The question passes to the next side for fewer points.' },
  { id: 'buzzer', icon: '🔔', name: 'Buzzer round', line: 'The first to buzz answers. If it is wrong, the others can buzz for fewer points.' },
  { id: 'knockout', icon: '💀', name: 'Knockout', line: 'No comeback. Lose your lives and you are out. The last one standing wins.' },
  { id: 'double', icon: '🔥', name: 'Double or nothing', line: 'Feeling sure? Risk it: two steps if right, one step back if wrong.' },
];
export const typeById = (id) => TYPES.find((t) => t.id === id) || TYPES[0];
// One side after another tries the same question.
export const inTries = (type) => type === 'pass' || type === 'buzzer';

export const COLORS = ['#e5484d', '#2f80ed', '#f0a92b', '#1fa97a', '#8b5cf6', '#f0743a', '#17b3cc', '#d9579b'];
export const SHAPES = ['circle', 'triangle', 'square', 'star', 'hexagon', 'diamond', 'cross', 'drop'];
export const HEARTS = 3;

export const makeSide = (id, name, i, players = [], lives = HEARTS) => ({ id, name, color: COLORS[i % COLORS.length], shape: SHAPES[i % SHAPES.length], players, steps: 0, hearts: lives, out: false, outAt: 0, points: 0, right: 0, asked: 0, streak: 0 });

// style: 'turns' = one side answers each question; 'all' = every side answers every question
// (in a buzzer round: whoever buzzes).
export function newGame({ game, type = 'classic', style, sides, total, lives = HEARTS }) {
  const n = sides.length; const turns = style === 'turns';
  const rounds = turns ? Math.max(1, Math.floor(total / n)) : total;   // equal turns for all
  const all = turns && type !== 'knockout' ? rounds * n : total;
  // In pass and buzzer games a first try is worth 2 steps and a later try 1.
  const mine = type === 'buzzer' ? Math.min(total, Math.ceil((total / n) * 1.3)) : rounds; const unit = inTries(type) ? 2 : 1;
  let goal = Math.max(2, Math.ceil(mine * 0.7)) * unit;
  if (game === 'tug') goal = Math.max(2, Math.round((type === 'buzzer' ? total : rounds) * 0.5)) * unit;
  if (game === 'boss') goal = Math.max(2, Math.ceil((turns || type === 'buzzer' ? all : all * n) * 0.55)) * unit;
  return { game, type, style, sides, total: all, goal, lives, boss: game === 'boss' ? goal : 0, asked: 0, at: 0, over: false, winners: [] };
}
const alive = (g) => g.sides.filter((s) => !s.out);
export function sideOnTurn(g) {
  if (g.style !== 'turns') return null;
  for (let k = 0; k < g.sides.length; k++) { const s = g.sides[(g.at + k) % g.sides.length]; if (g.type !== 'knockout' || !s.out) return s; }
  return g.sides[0];
}
// Who may answer now.
export const playing = (g) => (g.type === 'knockout' ? alive(g) : g.sides);

function gain(g, s, steps, points) {
  const from = s.steps; s.right += 1; s.streak += 1; s.points += points + Math.min(s.streak - 1, 5) * 10;
  if (s.out) { s.out = false; s.hearts = 1; return { id: s.id, type: 'back', from, to: from }; }
  s.steps = g.game === 'tug' || g.game === 'boss' ? s.steps + steps : Math.min(g.goal, s.steps + steps);
  if (g.game === 'boss') g.boss = Math.max(0, g.boss - steps);
  return { id: s.id, type: 'right', from, to: s.steps, streak: s.streak, big: steps > 1 && !inTries(g.type) };
}
function lose(g, s, { none = false, back = 0, spare = false } = {}) {
  const from = s.steps; s.streak = 0; if (g.game !== 'boss') s.steps = Math.max(0, s.steps - back);
  if (g.game === 'tug') return { id: s.id, type: 'wrong', from, to: s.steps, none };
  if (s.out) return { id: s.id, type: 'still', from, to: from };
  if (!(spare && s.hearts === 1)) s.hearts -= 1;
  let type = 'wrong';
  if (s.hearts <= 0) {
    s.out = true; s.outAt = g.asked + 1; type = 'out';
  }
  return { id: s.id, type, from, to: s.steps, none };
}

// results: Map side id -> { ok, quick, risk } (quick 0..1 = how early the answer came; risk = double or
// nothing). A side that is missing gave no answer: that counts as wrong. Returns what happened, for the animation.
export function playRound(g, results) {
  const only = sideOnTurn(g); const who = only ? [only] : playing(g);
  // Knockout: if the last ones standing would all fall together, they stay in.
  const spare = g.type === 'knockout' && g.game !== 'boss' && g.sides.length > 1 && who.length === alive(g).length && who.every((s) => !results.get(s.id)?.ok && s.hearts === 1);
  const events = who.map((s) => {
    const r = results.get(s.id) || { ok: false, none: true }; s.asked += 1;
    return r.ok ? gain(g, s, r.risk ? 2 : 1, (100 + Math.round(50 * (r.quick || 0))) * (r.risk ? 2 : 1)) : lose(g, s, { none: r.none, back: r.risk ? 1 : 0, spare });
  });
  return next(g, only, events);
}
// Pass and buzzer games. tries: [{ id, ok, passed }] in the order they happened.
export function playTries(g, tries) {
  const events = tries.map((t, i) => {
    const s = g.sides.find((x) => x.id === t.id); s.asked += 1;
    if (t.ok) return gain(g, s, i ? 1 : 2, i ? 50 : 100);
    // A question passed on to you is a free try.
    if (t.passed || (g.type === 'pass' && i > 0)) { s.streak = 0; return { id: s.id, type: 'still', from: s.steps, to: s.steps }; }
    return lose(g, s, { none: t.none });
  });
  return next(g, sideOnTurn(g), events);
}
// How many sides may try one question: at least two choices must be left.
export const maxTries = (g, choices) => Math.min(g.sides.length, Math.max(1, choices - 1));

function next(g, only, events) {
  g.asked += 1; if (only) g.at = (g.sides.indexOf(only) + 1) % g.sides.length;
  const left = alive(g).length; let done = false;
  if (g.game === 'boss') done = g.boss <= 0 || (g.type === 'knockout' && !left);
  else if (g.type === 'knockout') done = g.sides.length > 1 ? left <= 1 : !left;
  else {
    const fair = g.style !== 'turns' || g.asked % g.sides.length === 0;   // finish the round first
    done = fair && (g.game === 'tug' ? g.sides.length === 2 && Math.abs(g.sides[0].steps - g.sides[1].steps) >= g.goal : g.sides.some((s) => s.steps >= g.goal));
  }
  if (done || g.asked >= g.total) finish(g);
  return events;
}

export function ranking(g) {
  const ko = g.type === 'knockout' && g.game !== 'boss';
  return [...g.sides].sort((a, b) => (ko ? Number(a.out) - Number(b.out) || b.outAt - a.outAt || b.hearts - a.hearts : 0)
    || b.steps - a.steps || Number(a.out) - Number(b.out) || (g.game === 'tug' ? 0 : b.hearts - a.hearts) || b.points - a.points);
}
const same = (a, b, g) => a.steps === b.steps && a.out === b.out && a.outAt === b.outAt && (g.game === 'tug' || a.hearts === b.hearts) && a.points === b.points;
export function finish(g) {
  g.over = true; const r = ranking(g); const one = r.length === 1 ? r[0] : null;
  if (g.game === 'boss') g.winners = g.boss <= 0 ? r : [];                       // all win or lose together
  else if (one) g.winners = (g.type === 'knockout' ? !one.out && one.right : one.steps >= g.goal) ? [one] : [];
  else g.winners = r.some((s) => s.right) || (g.type === 'knockout' && alive(g).length === 1) ? r.filter((s) => same(s, r[0], g)) : [];   // nobody got one right
  return g.winners;
}

// Phones in teams: the letter most members chose; a tie goes to the letter chosen first.
export function teamChoice(answers) {
  const n = {}; answers.forEach((a) => { n[a.choice] ||= { n: 0, at: Infinity }; n[a.choice].n += 1; n[a.choice].at = Math.min(n[a.choice].at, a.ms); });
  return Object.entries(n).sort((a, b) => b[1].n - a[1].n || a[1].at - b[1].at)[0]?.[0] || null;
}

export function shuffle(list) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
