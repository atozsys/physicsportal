// Games: set up a quiz game, then play it on one screen or with phones. Staff, learners and
// visitors without an account (session is null: questions come from the guest_* functions).
// Nothing is written to the database. Names stay in this browser tab only.
import { h, clear, add, card, pageHead, field, select, toast, errorToast } from '../ui.js';
import { sb, q, rpc } from '../supa.js';
import { LEVELS } from '../config.js';
import { GAMES, TYPES, inTries, COLORS, SHAPES, shuffle } from '../games/rules.js';
import { runGame, loadCss, badge, goFull, endFull } from '../games/host.js';
import { preview } from '../games/scene.js';
import { wake } from '../games/sound.js';
import { rid } from '../games/net.js';
import { withOld, oldArg, oldTick, oldCount } from '../kinds.js';

const KEY = 'gm-setup'; const USED = 'gm-used';
const load = (k, d) => { try { return JSON.parse(sessionStorage.getItem(k)) || d; } catch { return d; } };
const save = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
// How to play: wording for a class (staff) and for friends (learners).
const modes = (staff, type) => [
  type === 'buzzer' ? null : { id: 'turns', icon: '🖥️', name: staff ? 'Board: take turns' : 'One screen: take turns', line: staff ? 'One team answers aloud, you click their answer.' : 'Share one computer or tablet and pass it round.' },
  type === 'pass' ? null : { id: 'all', icon: type === 'buzzer' ? '🔔' : '🙋', name: type === 'buzzer' ? (staff ? 'Board: number keys' : 'One screen: number keys') : staff ? 'Board: everyone answers' : 'One screen: everyone answers', line: type === 'buzzer' ? 'Each side has a number key (1 to 8), or its button on the screen.' : staff ? 'Teams hold up A, B, C or D, you enter each one.' : 'Show A, B, C or D with your fingers, then enter them all.' },
  { id: 'phones', icon: '📱', name: 'Own devices: teams', line: inTries(type) ? 'Join on a phone, tablet or laptop (Windows or Mac). The first answer from a team counts.' : 'Join on a phone, tablet or laptop (Windows or Mac). The team’s most chosen answer counts.' },
  { id: 'solo', icon: '⚡', name: 'Own devices: everyone for themselves', line: staff ? 'Each student plays alone on a phone or laptop, up to 60.' : 'Each friend on their own phone or laptop, even from home.' },
].filter(Boolean);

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

export default async function view(root, { session, query }) {
  const guest = !session?.profile; const staff = !guest && session.profile.role !== 'student'; const myName = (session?.profile?.full_name || '').trim().split(/\s+/)[0].slice(0, 16);
  const s = { type: 'classic', lives: 0, unit: staff ? 'teams' : 'players', me: !staff, show: !staff, game: 'relay', mode: 'turns', teams: [{ name: 'Team Red', players: [] }, { name: 'Team Blue', players: [] }], levels: ['igcse1', 'igcse2'], chapters: [], count: 12, difficulty: '', seconds: 45, noPics: false, skipTests: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, own: '', onlyOwn: false, ...load(KEY, {}) };
  if (GAMES.some((x) => x.id === query?.get('game'))) s.game = query.get('game'); if (!GAMES.some((x) => x.id === s.game)) s.game = 'relay';
  await loadCss(); const body = h('div', { class: 'gm-setup' }); let cat = { chapters: [] }; let catFor = ''; let classes = null;
  add(root, pageHead(staff ? 'Class games' : 'Games', `Quiz games ${staff ? 'for the board, or for phones and laptops' : 'with your friends, on one screen or on your own phones and laptops'}. ${guest ? 'No account needed. ' : ''}No names, answers or scores are saved.`, h('a', { class: 'btn ghost', href: '#/play' }, '🔑 Join with a code'), h('button', { type: 'button', class: 'btn', onclick: () => surprise() }, '🎲 Surprise me')), body);
  const NAMES = ['Team Red', 'Team Blue', 'Team Gold', 'Team Green', 'Team Violet', 'Team Orange', 'Team Cyan', 'Team Rose'];
  const set = (o) => { Object.assign(s, o); save(KEY, s); draw(); };
  const chip = (label, on, fn) => h('button', { type: 'button', class: `px-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), onclick: fn }, label);
  const lives = () => s.lives || (s.type === 'knockout' ? 2 : 3);
  const phones = () => s.mode === 'phones' || s.mode === 'solo';

  async function catalog() {
    const key = s.levels.join(); if (key === catFor) return; catFor = key;
    try { cat = withOld(await rpc(guest ? 'guest_catalog' : 'paper_catalog', { p_levels: s.levels })); if (key === catFor) draw(); } catch (e) { errorToast(e); }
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

  const any = (l) => l[Math.floor(Math.random() * l.length)];
  function surprise() { const game = any(GAMES.filter((g) => g.id !== s.game)).id; set({ game, type: any(TYPES.filter((t) => !clash(game, t.id))).id }); toast(`${GAMES.find((g) => g.id === s.game).name} + ${TYPES.find((t) => t.id === s.type).name}`); }
  const clash = (game, type) => game === 'tug' && type === 'knockout';
  // Two sides at least, when they play against each other or pass questions on.
  const least = () => (s.game === 'tug' || inTries(s.type) || (s.type === 'knockout' && s.game !== 'boss') || phones() ? 2 : 1);
  const plain = (n) => /^(Team|Player) \S+$/.test(n); const nameFor = (i) => (s.unit === 'players' && !phones() ? `Player ${i + 1}` : NAMES[i]);
  const sized = (n) => Array.from({ length: n }, (_, i) => { const t = s.teams[i]; return t ? { ...t, name: plain(t.name) && t.name !== nameFor(i) ? nameFor(i) : t.name } : { name: nameFor(i), players: [] }; });

  // Live pictures of the games. They are made once, so a click on another setting does not restart them.
  const pics = new Map(GAMES.map((g) => { const cv = h('canvas', { class: 'gm-pic', 'aria-hidden': 'true' }); return [g.id, cv]; })); const stops = GAMES.map((g) => preview(pics.get(g.id), g.id));
  function draw() {
    if (clash(s.game, s.type)) s.type = 'classic'; if (s.game === 'tug' && s.mode === 'solo') s.mode = 'phones'; if (!modes(staff, s.type).some((m) => m.id === s.mode)) s.mode = s.type === 'buzzer' ? 'all' : 'turns';
    s.teams = sized(s.game === 'tug' ? 2 : Math.max(least(), s.teams.length)); const people = s.unit === 'players' && !phones();
    const tile = (o, on, fn, off, pic) => h('button', { type: 'button', class: `gm-tile ${pic ? 'live' : ''} ${on ? 'on' : ''}`, 'aria-pressed': String(on), disabled: off || null, onclick: fn }, pic || h('span', { class: 'gm-tile-i' }, o.icon), h('b', o.name), h('small', o.line));
    const pool = h('textarea', { rows: 3, placeholder: 'Asha, Ravi, Meera…' });
    const teamCard = s.mode === 'solo' ? null : card(people ? '4. Players' : '4. Teams',
      phones() ? null : h('div', { class: 'ws-row' }, h('span', { class: 'muted small' }, 'Play as'), h('div', { class: 'px-chips' }, chip('👤 Single players', people, () => set({ unit: 'players' })), chip('👥 Teams', !people, () => set({ unit: 'teams' })))),
      h('div', { class: 'ws-row' }, h('span', { class: 'muted small' }, 'How many'), h('div', { class: 'px-chips' }, (s.game === 'tug' ? [2] : [1, 2, 3, 4, 5, 6, 7, 8].filter((n) => n >= least())).map((n) => chip(`${n} ${people ? 'player' : 'team'}${n > 1 ? 's' : ''}`, s.teams.length === n, () => set({ teams: sized(n) }))))),
      people ? h('div', { class: 'gm-players1' }, s.teams.map((t, i) => h('label', badge({ color: COLORS[i], shape: SHAPES[i] }, 28), h('input', { value: t.name, maxlength: 16, 'aria-label': `Name of player ${i + 1}`, onfocus: (e) => e.target.select(), onchange: (e) => { t.name = e.target.value.trim() || nameFor(i); save(KEY, s); } })))) : h('div', { class: 'gm-teamgrid' }, s.teams.map((t, i) => h('div', { class: 'gm-teambox', style: `--c:${COLORS[i]}` }, h('div', { class: 'gm-teamname' }, badge({ color: COLORS[i], shape: SHAPES[i] }, 28), h('input', { value: t.name, maxlength: 20, 'aria-label': `Name of team ${i + 1}`, onchange: (e) => { t.name = e.target.value.trim() || nameFor(i); save(KEY, s); } })),
        phones() ? null : h('textarea', { rows: 3, 'aria-label': `Players of ${t.name}`, placeholder: 'Players (optional), one per line', onchange: (e) => { t.players = names(e.target.value); save(KEY, s); } }, t.players.join('\n'))))),
      phones() ? h('p', { class: 'muted small' }, 'Everyone chooses a team when they join.') : people ? null : h('details', { class: 'gm-more' }, h('summary', '🎲 Mix players into teams'), field('Paste all the names', pool), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn small', onclick: () => { const l = names(pool.value); if (l.length) deal(l); else toast('Type some names first', 'warn'); } }, 'Mix into teams'),
        classes?.length ? select([{ value: '', label: 'or take a class…' }, ...classes.map((c) => ({ value: c.id, label: c.name }))], '', { onchange: (e) => e.target.value && addClass(e.target.value) }) : null)));
    const left = cat.chapters.filter((c) => c.mcq); const blocks = [...new Set(left.map((c) => c.block))];
    const own = h('textarea', { rows: 3, placeholder: 'What is the unit of force? | newton | joule | watt | pascal', onchange: (e) => { s.own = e.target.value; save(KEY, s); } }, s.own);
    const qCard = card(`${s.mode === 'solo' ? 4 : 5}. Questions`,
      h('div', { class: 'ws-row' }, h('span', { class: 'muted small' }, 'Level'), h('div', { class: 'px-chips' }, LEVELS.map((l) => chip(l.label, s.levels.includes(l.value), () => { const levels = s.levels.includes(l.value) ? s.levels.filter((x) => x !== l.value) : [...s.levels, l.value]; set({ levels, chapters: [] }); catalog(); })))),
      h('details', { class: 'gm-more', open: s.topicsOpen || null, ontoggle: (e) => { s.topicsOpen = e.target.open; } }, h('summary', s.chapters.length ? `Topics: ${s.chapters.length} chosen` : 'Topics: all'), s.chapters.length ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => set({ chapters: [] }) }, 'All topics') : null,
        blocks.map((b) => h('div', { class: 'gm-block' }, h('div', { class: 'muted small' }, b), h('div', { class: 'px-chips' }, left.filter((c) => c.block === b).map((c) => chip(`${c.name} (${c.mcq})`, s.chapters.includes(c.code), () => set({ chapters: s.chapters.includes(c.code) ? s.chapters.filter((x) => x !== c.code) : [...s.chapters, c.code] }))))))),
      h('div', { class: 'gm-fields' },
        field('Number of questions', select([6, 8, 10, 12, 15, 20, 25, 30].map((n) => ({ value: n, label: n })), s.count, { onchange: (e) => set({ count: Number(e.target.value) }) })),
        field('Time for each', select([[0, 'No timer'], [20, '20 seconds'], [30, '30 seconds'], [45, '45 seconds'], [60, '1 minute'], [90, '1½ minutes'], [120, '2 minutes']].map(([value, label]) => ({ value, label })), s.seconds, { onchange: (e) => set({ seconds: Number(e.target.value) }) })),
        field('Difficulty', select([{ value: '', label: 'Any' }, { value: 1, label: 'Easy' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Hard' }], s.difficulty, { onchange: (e) => set({ difficulty: e.target.value }) }))),
      [['noPics', 'Only questions without pictures or tables (quicker to read)'], staff ? ['skipTests', 'Leave out questions that are in open or unused tests'] : null, ['calm', 'Calm effects: fewer moving details']].filter(Boolean).map(([k, label]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s[k] || null, onchange: (e) => { s[k] = e.target.checked; save(KEY, s); } }), label)),
      oldTick(oldCount(cat, 'mcq'), () => { withOld(cat); draw(); }),
      h('details', { class: 'gm-more' }, h('summary', '✍️ Add your own questions'), field('One on each line: question | right answer | wrong | wrong | wrong', own, 'The choices are mixed for you.'), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.onlyOwn || null, onchange: (e) => { s.onlyOwn = e.target.checked; save(KEY, s); } }), 'Use only my questions')));
    const go = h('button', { type: 'button', class: 'btn big gm-start', onclick: () => begin(go) }, phones() ? '📱 Open the game for joining' : '▶ Start the game');
    clear(body).append(card('1. Choose a game', h('div', { class: 'gm-tiles games' }, GAMES.map((g) => tile(g, s.game === g.id, () => set({ game: g.id }), false, pics.get(g.id))))),
      card('2. Choose the rules', h('div', { class: 'gm-tiles' }, TYPES.map((t) => tile(t, s.type === t.id, () => set({ type: t.id }), clash(s.game, t.id)))),
        s.game === 'tug' ? null : h('div', { class: 'ws-row' }, h('span', { class: 'muted small' }, 'Lives'), h('div', { class: 'px-chips' }, [1, 2, 3, 5].map((n) => chip('♥'.repeat(n), lives() === n, () => set({ lives: n })))))),
      card('3. How will you play?', h('div', { class: 'gm-tiles' }, modes(staff, s.type).map((m) => tile(m, s.mode === m.id, () => set({ mode: m.id }), s.game === 'tug' && m.id === 'solo'))),
        phones() ? [['me', `I am playing too${myName ? `, as ${myName}` : ''} (on this screen)`], ['show', 'Show the animations on every device too (for friends who cannot see this screen)']].map(([k, label]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s[k] || null, onchange: (e) => { s[k] = e.target.checked; save(KEY, s); } }), label)) : null), ...[teamCard, qCard].filter(Boolean),
      h('div', { class: 'gm-go' }, go, h('span', { class: 'muted small' }, `One click locks the answer and the next question follows by itself. Keys: Space = next, A–D = choose an answer${s.type === 'buzzer' && !phones() ? ', 1–8 = buzz' : ''}.`)));
  }

  async function questions() {
    const own = ownQuestions(s.own); if (s.onlyOwn) { if (!own.length) throw new Error('Add at least one question of your own, or untick "Use only my questions".'); return shuffle(own); }
    const need = Math.max(0, s.count - own.length); if (!need) return shuffle(own).slice(0, s.count);
    const base = staff && s.skipTests ? await inTests() : []; const used = load(USED, []);
    const ask = async (skip) => (await rpc('paper_questions', { p_kind: 'mcq', ...oldArg(cat), p_levels: s.levels, p_chapters: s.chapters, p_years: [], p_difficulty: Number(s.difficulty) || null, p_search: null, p_order: 'random', p_seed: rid(10), p_limit: staff ? (s.noPics ? 100 : Math.min(100, need + 10)) : Math.min(60, s.noPics ? need * 2 + 6 : need + 3), p_exclude: skip.slice(0, 1000) }))
      .filter((x) => x.answer && (x.options || []).length >= 2 && x.options.some((o) => o.label === x.answer) && !(s.noPics && (x.images?.length || /\{\{/.test(x.stem))));
    if (guest) {   // at most 20 in one call, and without the answers: runGame fetches those one at a time
      const seen = new Set(); let got = [];
      const more = async (skip) => (await rpc('guest_questions', { p_kind: 'mcq', ...oldArg(cat), p_levels: s.levels, p_chapters: s.chapters, p_papers: [], p_years: [], p_difficulty: Number(s.difficulty) || null, p_order: 'random', p_seed: rid(10), p_limit: 20, p_exclude: skip.slice(0, 600) })).filter((x) => !seen.has(x.id) && seen.add(x.id));
      let skip = used.slice(-500);
      for (let i = 0; i < 4 && got.length < need; i++) { const list = await more([...seen, ...skip]); if (!list.length) { if (!skip.length) break; skip = []; save(USED, []); continue; } got.push(...list.filter((x) => (x.options || []).length >= 2 && !(s.noPics && (x.images?.length || /\{\{/.test(x.stem))))); }
      got = got.slice(0, need); save(USED, [...load(USED, []), ...got.map((x) => x.id)].slice(-400)); return shuffle([...own, ...got]);
    }
    let got = await ask([...base, ...used]); if (got.length < need && used.length) { save(USED, []); got = await ask(base); }   // all played already: start again
    got = got.slice(0, need); save(USED, [...load(USED, []), ...got.map((x) => x.id)].slice(-400)); return shuffle([...own, ...got]);
  }
  async function begin(btn) {
    wake(); goFull(); btn.disabled = true; const old = btn.textContent; btn.textContent = 'Getting questions…';
    try {
      const list = await questions(); const min = s.mode === 'turns' && s.type !== 'pass' ? s.teams.length : 1;
      if (list.length < min) throw new Error('Not enough questions for this choice. Pick more topics or another level.');
      if (list.length < s.count && !s.onlyOwn) toast(`Only ${list.length} questions fit this choice`, 'warn');
      const people = s.unit === 'players' && !phones(); const seen = new Set();
      const teams = s.mode === 'solo' ? [] : s.teams.map((t) => { let name = t.name; for (let i = 2; seen.has(name); i++) name = `${t.name} ${i}`; seen.add(name); return { name, players: people || phones() ? [] : t.players }; });
      runGame({ game: s.game, type: s.type, lives: lives(), mode: s.mode, me: phones() && s.me ? myName || 'Host' : '', show: phones() && s.show, teams, questions: list, seconds: s.seconds, calm: s.calm, key: guest ? (x) => rpc('guest_check', { p_question: x.id, p_choice: x.options[0].label }) : null }, { onAgain: () => begin(body.querySelector('.gm-start')) });
    } catch (e) { endFull(); errorToast(e); }
    btn.disabled = false; btn.textContent = old;
  }
  draw(); catalog();
  if (staff) q(sb.from('batches').select('id, name').order('name')).then((r) => { classes = r; draw(); }, () => {});
  return () => stops.forEach((stop) => stop());
}
