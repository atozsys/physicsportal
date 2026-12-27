// Class games: set up a quiz game, then play it on the board or with phones.
// Nothing is written to the database. Names stay in this browser tab only.
import { h, clear, add, card, pageHead, field, select, toast, errorToast } from '../../ui.js';
import { sb, q, rpc } from '../../supa.js';
import { LEVELS } from '../../config.js';
import { GAMES, COLORS, SHAPES, shuffle } from '../../games/rules.js';
import { runGame, loadCss, badge } from '../../games/host.js';
import { wake } from '../../games/sound.js';
import { rid } from '../../games/net.js';

const KEY = 'gm-setup'; const USED = 'gm-used';
const load = (k, d) => { try { return JSON.parse(sessionStorage.getItem(k)) || d; } catch { return d; } };
const save = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const MODES = [
  { id: 'turns', icon: '🖥️', name: 'Board: teams take turns', line: 'One team answers aloud, you click their answer.' },
  { id: 'all', icon: '🙋', name: 'Board: all teams answer', line: 'Teams hold up A, B, C or D, you enter each one.' },
  { id: 'phones', icon: '📱', name: 'Phones: teams', line: 'Students join with a QR code. The team’s most chosen answer counts.' },
  { id: 'solo', icon: '⚡', name: 'Phones: everyone for themselves', line: 'Each student plays alone, up to 60.' },
];

// Questions in tests that are open or not yet given: playing them here would spoil the test.
async function inTests() {
  const [tests, given] = await Promise.all([q(sb.from('tests').select('id, created_at')), q(sb.from('assignments').select('test_id, due_at'))]);
  const dayAgo = Date.now() - 864e5; const used = new Set(given.map((a) => a.test_id)); const ids = new Set(given.filter((a) => !a.due_at || new Date(a.due_at) > dayAgo).map((a) => a.test_id));
  tests.forEach((t) => { if (!used.has(t.id) && new Date(t.created_at) > Date.now() - 60 * 864e5) ids.add(t.id); });
  if (!ids.size) return [];
  return [...new Set((await q(sb.from('test_questions').select('question_id').in('test_id', [...ids].slice(0, 100)))).map((r) => r.question_id))];
}
// "Question | right answer | wrong | wrong" on each line.
export function ownQuestions(text) {
  return String(text || '').split('\n').map((l) => l.split('|').map((x) => x.trim()).filter(Boolean)).filter((p) => p.length >= 3).map((p, i) => {
    const opts = shuffle(p.slice(1, 6).map((t, j) => ({ t, ok: !j }))).map((o, j) => ({ label: 'ABCDE'[j], text: o.t, ok: o.ok }));
    return { id: `own-${i}`, type: 'mcq', stem: p[0], images: [], options: opts.map(({ label, text: t }) => ({ label, text: t })), answer: opts.find((o) => o.ok).label };
  });
}

export default async function view(root) {
  const s = { game: 'owl', mode: 'turns', teams: [{ name: 'Team Pink', players: [] }, { name: 'Team Mint', players: [] }], levels: ['igcse1', 'igcse2'], chapters: [], count: 12, difficulty: '', seconds: 45, noPics: false, skipTests: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, own: '', onlyOwn: false, ...load(KEY, {}) };
  await loadCss(); const body = h('div', { class: 'gm-setup' }); let cat = { chapters: [] }; let catFor = ''; let classes = null;
  add(root, pageHead('Class games', 'Quiz games for the board or for phones. Just for fun: no names, answers or scores are saved.'), body);
  const NAMES = ['Team Pink', 'Team Mint', 'Team Gold', 'Team Violet', 'Team Blue', 'Team Orange', 'Team Lime', 'Team Purple'];
  const set = (o) => { Object.assign(s, o); save(KEY, s); draw(); };
  const chip = (label, on, fn) => h('button', { type: 'button', class: `px-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), onclick: fn }, label);
  const phones = () => s.mode === 'phones' || s.mode === 'solo';

  async function catalog() {
    const key = s.levels.join(); if (key === catFor) return; catFor = key;
    try { cat = await rpc('paper_catalog', { p_levels: s.levels }); if (key === catFor) draw(); } catch (e) { errorToast(e); }
  }
  async function addClass(id) {
    try {
      const links = await q(sb.from('batch_students').select('student_id').eq('batch_id', id)); if (!links.length) { toast('No students in this class', 'warn'); return; }
      const people = await q(sb.from('profiles').select('id, full_name').in('id', links.map((l) => l.student_id))); deal(people.map((p) => p.full_name || 'Student'));
    } catch (e) { errorToast(e); }
  }
  // Mixes the names and shares them out equally.
  function deal(names) { const list = shuffle(names); set({ teams: s.teams.map((t, i) => ({ ...t, players: list.filter((_, j) => j % s.teams.length === i) })) }); toast(`${names.length} players mixed into ${s.teams.length} teams`); }
  const names = (txt) => txt.split(/[\n,;]+/).map((x) => x.trim().slice(0, 24)).filter(Boolean);

  function draw() {
    if (s.game === 'tug' && s.mode === 'solo') s.mode = 'phones';
    if (s.game === 'tug' && s.teams.length !== 2) s.teams = [...s.teams, { name: NAMES[1], players: [] }].slice(0, 2);
    const tile = (o, on, fn, off) => h('button', { type: 'button', class: `gm-tile ${on ? 'on' : ''}`, 'aria-pressed': String(on), disabled: off || null, onclick: fn }, h('span', { class: 'gm-tile-i' }, o.icon), h('b', o.name), h('small', o.line));
    const pool = h('textarea', { rows: 3, placeholder: 'Asha, Ravi, Meera…' });
    const teamCard = s.mode === 'solo' ? null : card('3. Teams',
      h('div', { class: 'ws-row' }, h('span', { class: 'muted small' }, 'Number of teams'), h('div', { class: 'px-chips' }, (s.game === 'tug' ? [2] : [2, 3, 4, 5, 6, 8]).map((n) => chip(String(n), s.teams.length === n, () => set({ teams: Array.from({ length: n }, (_, i) => s.teams[i] || { name: NAMES[i], players: [] }) }))))),
      h('div', { class: 'gm-teamgrid' }, s.teams.map((t, i) => h('div', { class: 'gm-teambox', style: `--c:${COLORS[i]}` }, h('div', { class: 'gm-teamname' }, badge({ color: COLORS[i], shape: SHAPES[i] }, 28), h('input', { value: t.name, maxlength: 20, 'aria-label': `Name of team ${i + 1}`, onchange: (e) => { t.name = e.target.value.trim() || NAMES[i]; save(KEY, s); } })),
        phones() ? null : h('textarea', { rows: 3, 'aria-label': `Players of ${t.name}`, placeholder: 'Players (optional), one per line', onchange: (e) => { t.players = names(e.target.value); save(KEY, s); } }, t.players.join('\n'))))),
      phones() ? h('p', { class: 'muted small' }, 'Students choose their team when they join.') : h('details', { class: 'gm-more' }, h('summary', '🎲 Mix players into teams'), field('Paste all the names', pool), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn small', onclick: () => { const l = names(pool.value); if (l.length) deal(l); else toast('Type some names first', 'warn'); } }, 'Mix into teams'),
        classes?.length ? select([{ value: '', label: 'or take a class…' }, ...classes.map((c) => ({ value: c.id, label: c.name }))], '', { onchange: (e) => e.target.value && addClass(e.target.value) }) : null)));
    const left = cat.chapters.filter((c) => c.mcq); const blocks = [...new Set(left.map((c) => c.block))];
    const own = h('textarea', { rows: 3, placeholder: 'What is the unit of force? | newton | joule | watt | pascal', onchange: (e) => { s.own = e.target.value; save(KEY, s); } }, s.own);
    const qCard = card(`${s.mode === 'solo' ? 3 : 4}. Questions`,
      h('div', { class: 'ws-row' }, h('span', { class: 'muted small' }, 'Level'), h('div', { class: 'px-chips' }, LEVELS.map((l) => chip(l.label, s.levels.includes(l.value), () => { const levels = s.levels.includes(l.value) ? s.levels.filter((x) => x !== l.value) : [...s.levels, l.value]; set({ levels, chapters: [] }); catalog(); })))),
      h('details', { class: 'gm-more', open: s.topicsOpen || null, ontoggle: (e) => { s.topicsOpen = e.target.open; } }, h('summary', s.chapters.length ? `Topics: ${s.chapters.length} chosen` : 'Topics: all'), s.chapters.length ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => set({ chapters: [] }) }, 'All topics') : null,
        blocks.map((b) => h('div', { class: 'gm-block' }, h('div', { class: 'muted small' }, b), h('div', { class: 'px-chips' }, left.filter((c) => c.block === b).map((c) => chip(`${c.name} (${c.mcq})`, s.chapters.includes(c.code), () => set({ chapters: s.chapters.includes(c.code) ? s.chapters.filter((x) => x !== c.code) : [...s.chapters, c.code] }))))))),
      h('div', { class: 'gm-fields' },
        field('Number of questions', select([6, 8, 10, 12, 15, 20, 25, 30].map((n) => ({ value: n, label: n })), s.count, { onchange: (e) => set({ count: Number(e.target.value) }) })),
        field('Time for each', select([[0, 'No timer'], [20, '20 seconds'], [30, '30 seconds'], [45, '45 seconds'], [60, '1 minute'], [90, '1½ minutes'], [120, '2 minutes']].map(([value, label]) => ({ value, label })), s.seconds, { onchange: (e) => set({ seconds: Number(e.target.value) }) })),
        field('Difficulty', select([{ value: '', label: 'Any' }, { value: 1, label: 'Easy' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Hard' }], s.difficulty, { onchange: (e) => set({ difficulty: e.target.value }) }))),
      [['noPics', 'Only questions without pictures or tables (quicker to read)'], ['skipTests', 'Leave out questions that are in open or unused tests'], ['calm', 'Calm effects: less shaking and confetti']].map(([k, label]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s[k] || null, onchange: (e) => { s[k] = e.target.checked; save(KEY, s); } }), label)),
      h('details', { class: 'gm-more' }, h('summary', '✍️ Add your own questions'), field('One on each line: question | right answer | wrong | wrong | wrong', own, 'The choices are mixed for you.'), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.onlyOwn || null, onchange: (e) => { s.onlyOwn = e.target.checked; save(KEY, s); } }), 'Use only my questions')));
    const go = h('button', { type: 'button', class: 'btn big gm-start', onclick: () => begin(go) }, phones() ? '📱 Open the game for joining' : '▶ Start the game');
    clear(body).append(card('1. Choose a game', h('div', { class: 'gm-tiles' }, GAMES.map((g) => tile(g, s.game === g.id, () => set({ game: g.id }))))),
      card('2. How will you play?', h('div', { class: 'gm-tiles' }, MODES.map((m) => tile(m, s.mode === m.id, () => set({ mode: m.id }), s.game === 'tug' && m.id === 'solo')))), ...[teamCard, qCard].filter(Boolean),
      h('div', { class: 'gm-go' }, go, h('span', { class: 'muted small' }, 'Keys: Space = next, A–D = choose an answer.')));
  }

  async function questions() {
    const own = ownQuestions(s.own); if (s.onlyOwn) { if (!own.length) throw new Error('Add at least one question of your own, or untick "Use only my questions".'); return shuffle(own); }
    const need = Math.max(0, s.count - own.length); if (!need) return shuffle(own).slice(0, s.count);
    const base = s.skipTests ? await inTests() : []; const used = load(USED, []);
    const ask = async (skip) => (await rpc('paper_questions', { p_kind: 'mcq', p_levels: s.levels, p_chapters: s.chapters, p_years: [], p_difficulty: Number(s.difficulty) || null, p_search: null, p_order: 'random', p_seed: rid(10), p_limit: s.noPics ? 100 : Math.min(100, need + 10), p_exclude: skip.slice(0, 1000) }))
      .filter((x) => x.answer && (x.options || []).length >= 2 && x.options.some((o) => o.label === x.answer) && !(s.noPics && (x.images?.length || /\{\{/.test(x.stem))));
    let got = await ask([...base, ...used]); if (got.length < need && used.length) { save(USED, []); got = await ask(base); }   // all played already: start again
    got = got.slice(0, need); save(USED, [...load(USED, []), ...got.map((x) => x.id)].slice(-400)); return shuffle([...own, ...got]);
  }
  async function begin(btn) {
    wake(); btn.disabled = true; const old = btn.textContent; btn.textContent = 'Getting questions…';
    try {
      const list = await questions(); const min = s.mode === 'turns' ? s.teams.length : 1;
      if (list.length < min) throw new Error('Not enough questions for this choice. Pick more topics or another level.');
      if (list.length < s.count && !s.onlyOwn) toast(`Only ${list.length} questions fit this choice`, 'warn');
      runGame({ game: s.game, mode: s.mode, teams: s.mode === 'solo' ? [] : s.teams, questions: list, seconds: s.seconds, calm: s.calm }, { onAgain: () => begin(body.querySelector('.gm-start')) });
    } catch (e) { errorToast(e); }
    btn.disabled = false; btn.textContent = old;
  }
  draw(); catalog();
  q(sb.from('batches').select('id, name').order('name')).then((r) => { classes = r; draw(); }, () => {});
}
