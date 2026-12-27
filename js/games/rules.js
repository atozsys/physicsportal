// Rules of the class games. No screen and no network here, so they are easy to test.
// A side is a team, or one player when everyone plays for themselves.
//   steps:  how far they are (the goal wins)   hearts: lives   out: no lives left
// Nobody ever sits out: a side that is out comes back with one heart after its next right answer.
export const GAMES = [
  { id: 'owl', icon: '🦉', name: 'Red Light, Green Light', line: 'Run while the giant owl looks away. A wrong answer gets you zapped!', sides: [1, 60] },
  { id: 'glass', icon: '🌉', name: 'Glass Bridge', line: 'A right answer finds the strong glass. A wrong one… crack!', sides: [1, 60] },
  { id: 'tug', icon: '🪢', name: 'Tug of War', line: 'Two teams, one rope, one pool of green slime.', sides: [2, 2] },
  { id: 'cookie', icon: '🍪', name: 'Cookie Carver', line: 'Carve your shape out of the sugar cookie before it breaks.', sides: [1, 60] },
];
export const gameById = (id) => GAMES.find((g) => g.id === id) || GAMES[0];

export const COLORS = ['#ff2d78', '#12c8b0', '#ffb627', '#7c5cff', '#38a3ff', '#ff6b35', '#6bd425', '#e05cff'];
export const SHAPES = ['circle', 'triangle', 'square', 'star', 'hexagon', 'diamond', 'heart', 'drop'];
export const HEARTS = 3;

export const makeSide = (id, name, i, players = []) => ({ id, name, color: COLORS[i % COLORS.length], shape: SHAPES[i % SHAPES.length], players, steps: 0, hearts: HEARTS, out: false, points: 0, right: 0, asked: 0, streak: 0 });

// style: 'turns' = one side answers each question; 'all' = every side answers every question.
export function newGame({ game, style, sides, total }) {
  const n = sides.length;
  const rounds = style === 'turns' ? Math.max(1, Math.floor(total / n)) : total;   // equal turns for all
  const goal = game === 'tug' ? Math.max(2, Math.round((style === 'turns' ? rounds : total) * 0.5)) : Math.max(2, Math.ceil(rounds * 0.7));
  return { game, style, sides, total: style === 'turns' ? rounds * n : total, goal, asked: 0, over: false, winners: [] };
}
export const sideOnTurn = (g) => (g.style === 'turns' ? g.sides[g.asked % g.sides.length] : null);

// results: Map side id -> { ok, quick } (quick 0..1 = how early the answer came). A side that is
// missing gave no answer: that counts as wrong. Returns what happened, for the animation.
export function playRound(g, results) {
  const only = sideOnTurn(g); const events = [];
  for (const s of only ? [only] : g.sides) {
    const r = results.get(s.id) || { ok: false, none: true }; const from = s.steps;
    s.asked += 1;
    if (r.ok) {
      s.right += 1; s.streak += 1; s.points += 100 + Math.round(50 * (r.quick || 0)) + Math.min(s.streak - 1, 5) * 10;
      if (s.out) { s.out = false; s.hearts = 1; events.push({ id: s.id, type: 'back', from, to: from }); continue; }
      s.steps = g.game === 'tug' ? s.steps + 1 : Math.min(g.goal, s.steps + 1);
      events.push({ id: s.id, type: 'right', from, to: s.steps, streak: s.streak });
    } else {
      s.streak = 0;
      if (g.game === 'tug') { events.push({ id: s.id, type: 'wrong', from, to: from, none: r.none }); continue; }
      if (s.out) { events.push({ id: s.id, type: 'still', from, to: from }); continue; }
      s.hearts -= 1;
      let type = 'wrong';
      if (s.hearts <= 0) {
        if (g.game === 'cookie') { s.steps = Math.floor(s.steps / 2); s.hearts = HEARTS; type = 'broken'; } else { s.out = true; type = 'out'; }
      }
      events.push({ id: s.id, type, from, to: s.steps, none: r.none });
    }
  }
  g.asked += 1;
  const fair = g.style !== 'turns' || g.asked % g.sides.length === 0;   // finish the round first
  const there = g.game === 'tug' ? g.sides.length === 2 && Math.abs(g.sides[0].steps - g.sides[1].steps) >= g.goal : g.sides.some((s) => s.steps >= g.goal);
  if (g.asked >= g.total || (fair && there)) finish(g);
  return events;
}

export function ranking(g) {
  return [...g.sides].sort((a, b) => b.steps - a.steps || Number(a.out) - Number(b.out) || (g.game === 'tug' ? 0 : b.hearts - a.hearts) || b.points - a.points);
}
const same = (a, b, g) => a.steps === b.steps && a.out === b.out && (g.game === 'tug' || a.hearts === b.hearts) && a.points === b.points;
export function finish(g) {
  g.over = true; const r = ranking(g);
  g.winners = r.filter((s) => same(s, r[0], g));
  if (!r.length || (g.sides.length > 1 && r.every((s) => !s.right))) g.winners = [];   // nobody got one right
  return g.winners;
}

// Phones in teams: the letter most members chose; a tie goes to the letter chosen first.
export function teamChoice(answers) {
  const n = {}; answers.forEach((a) => { n[a.choice] ||= { n: 0, at: Infinity }; n[a.choice].n += 1; n[a.choice].at = Math.min(n[a.choice].at, a.ms); });
  return Object.entries(n).sort((a, b) => b[1].n - a[1].n || a[1].at - b[1].at)[0]?.[0] || null;
}

export function shuffle(list) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const RIGHT = ['Newton is clapping!', 'Einstein wants your autograph.', '100% efficient. Zero energy wasted.', 'That answer had serious momentum.', 'Resistance was futile!', 'You have potential… and now it is kinetic!', 'Brain at terminal velocity!', 'Schrödinger’s cat says: definitely alive.', 'Faster than light. Almost.', 'The force is strong with this one.', 'Physics teacher does a happy dance.', 'Big brain, tiny uncertainty.'];
const WRONG = ['Newton dropped his apple.', 'That answer is still accelerating… away from the truth.', 'Error bars: enormous.', 'Your answer is in another universe.', 'Gravity: 1, You: 0.', 'Even the electron is being negative now.', 'Schrödinger’s cat has left the chat.', 'Lost due to friction.', 'Absolute zero. Literally.', 'That was a systematic error.', 'The owl saw that.', 'Great confidence. Wrong planet.'];
const SILENT = ['Hello? Is this thing on?', 'Your answer is travelling at the speed of… snail.', 'Maximum inertia detected.'];
const pick = (l) => l[Math.floor(Math.random() * l.length)];
export const joke = (ok, none) => pick(ok ? RIGHT : none ? SILENT : WRONG);
