// The big screen of a class game: questions, timer, scores and the animated scene.
// The host (a teacher or a student) runs it from here. Everything is kept in memory and is gone when it closes.
import { h, clear, confirmBox, toast } from '../ui.js';
import { renderQuestion } from '../render.js';
import { gameById, typeById, inTries, newGame, makeSide, sideOnTurn, playing, playRound, playTries, maxTries, ranking, teamChoice, finish } from './rules.js';
import { createScene, drawShape } from './scene.js';
import { play as snd, wake, music, setSound, soundOn } from './sound.js';
import { hostLink, joinLink, rid } from './net.js';

// Full screen works only straight after a click, so callers ask for it before they load anything.
export const goFull = () => { try { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {}); } catch { /* not possible here (iPhone): the game still fills the page */ } };
export const endFull = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
// How long the right answer stays before the next question comes by itself.
const SHOW_RIGHT = 1500; const SHOW_WRONG = 3000; const SHOW_PHONES = 3200;
export function loadCss() {
  if (document.querySelector('link[data-games]')) return null;
  return new Promise((done) => { const l = h('link', { rel: 'stylesheet', href: 'css/games.css', 'data-games': '1' }); l.onload = l.onerror = () => done(); document.head.append(l); });
}
// Choices already tried and wrong.
export function strike(card, q, struck = []) { const b = card.querySelectorAll('.option'); q.options.forEach((o, i) => { if (struck.includes(o.label) && b[i]) { b[i].disabled = true; b[i].classList.add('struck'); } }); }
export function badge(side, size = 26) {
  const cv = h('canvas', { width: size * 2, height: size * 2, class: 'gm-badge', 'aria-hidden': 'true' }); cv.style.width = cv.style.height = `${size}px`;
  const c = cv.getContext('2d'); c.fillStyle = side.color; drawShape(c, side.shape, size, size * 1.05, size * 0.85); c.fill(); return cv;
}

// setup: { game, type, lives, mode: 'turns' | 'all' | 'phones' | 'solo', teams: [{name, players}], questions, seconds, calm,
//          key(q): fetches the right answer when the question came without it (visitors),
//          me: name of the host when they play too (phones), show: animations on the phones too }
export function runGame(setup, { onClose, onAgain }) {
  const phones = setup.mode === 'phones' || setup.mode === 'solo'; const solo = setup.mode === 'solo';
  const game = gameById(setup.game); const type = typeById(setup.type); const lives = setup.lives || 3; const tryGame = inTries(type.id); const qs = setup.questions;
  let teams = setup.teams.map((t, i) => makeSide(`t${i}`, t.name, i, [...t.players], lives));
  let g = null; let scene = null; let link = null; let closed = false; let busy = false; let tick = 0; let endAt = 0; let started = 0;
  let phase = 'lobby'; let picks = {}; let answers = new Map(); let seq = 0; let result = null; let next = null; let verdict = null; let auto = 0; let held = false; let font = 1; let online = false;
  // Pass and buzzer games: one question can have several tries.
  let tries = []; let struck = []; let cur = null; let by = null; let note = ''; let risks = {}; let before = null; let lastEvents = [];
  const players = new Map(); const banned = new Set(); const code = phones ? rid(5) : '';
  const me = phones && setup.me ? { id: rid(8), k: rid(16) } : null;

  // ---------- frame ----------
  const canvas = h('canvas', { class: 'gm-canvas' });
  const sceneBox = h('div', { class: 'gm-scene' }, canvas);
  const left = h('div', { class: 'gm-left' }); const foot = h('div', { class: 'gm-foot' }); const turnBox = h('div', { class: 'gm-turnbox' });
  // During play everything sits in the one bar at the top. The lobby, the results and games where
  // several teams tap on this screen need a row of their own at the bottom.
  const placeFoot = (low) => { const at = low ? stage : stage.querySelector('.gm-top'); stage.classList.toggle('low', low); if (foot.parentNode !== at) { if (low) stage.append(foot); else turnBox.after(foot); } };
  const info = h('div', { class: 'gm-info' }); const clock = h('div', { class: 'gm-clock', hidden: true });
  const soundBtn = h('button', { type: 'button', class: 'gm-icon', title: 'Sound', onclick: () => { wake(); setSound(!soundOn()); soundBtn.textContent = soundOn() ? '🔊' : '🔇'; } }, soundOn() ? '🔊' : '🔇');
  const zoom = (d) => { font = Math.max(0.7, Math.min(1.9, font + d)); stage.style.setProperty('--gm-font', font); };
  const stage = h('div', { class: 'gm-stage', role: 'dialog', 'aria-label': game.name },
    h('header', { class: 'gm-top' }, h('strong', { class: 'gm-title', title: `${game.name} · ${type.name}` }, `${game.icon} `, h('span', game.name), type.id === 'classic' ? null : h('small', ` ${type.icon}`)), info, clock, turnBox, foot,
      h('span', { class: 'gm-tools' }, h('details', { class: 'gm-menu' }, h('summary', { class: 'gm-icon', title: 'Text size, sound, full screen' }, '⋯'), h('div', h('button', { type: 'button', class: 'gm-icon', title: 'Smaller text', onclick: () => zoom(-0.1) }, 'A−'), h('button', { type: 'button', class: 'gm-icon', title: 'Bigger text', onclick: () => zoom(0.1) }, 'A+'), soundBtn,
        h('button', { type: 'button', class: 'gm-icon', title: 'Full screen', onclick: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}) }, '⛶'))),
        h('button', { type: 'button', class: 'gm-icon', title: 'End the game', onclick: () => leave() }, '✕'))),
    h('div', { class: 'gm-body' }, left, sceneBox));
  document.body.append(stage); document.body.classList.add('gm-open'); goFull();

  async function leave() {
    if (phase !== 'end' && !(await confirmBox('End this game? Scores are not saved.', { okText: 'End game' }))) return;
    close(); onClose?.();
  }
  function close(again) {
    if (closed) return; if (link) { phase = 'closed'; push(); const l = link; setTimeout(() => l.close(), 400); link = null; }
    closed = true; clearInterval(tick); clearTimeout(auto); music(null); scene?.stop();
    window.removeEventListener('hashchange', close); window.removeEventListener('keydown', keys, true); window.removeEventListener('beforeunload', warn);
    if (again !== true) endFull();
    stage.remove(); document.body.classList.remove('gm-open');
  }
  const warn = (e) => { if (phase !== 'end') e.preventDefault(); };
  function keys(e) {
    if (closed || document.querySelector('.modal-back') || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,textarea')) return;
    if ([' ', 'Enter', 'ArrowRight', 'PageDown'].includes(e.key)) { if (e.target.matches?.('button,summary') && e.key !== 'ArrowRight' && e.key !== 'PageDown') return; e.preventDefault(); foot.querySelector('.gm-next:not([disabled])')?.click(); } else if (phase === 'question' && /^[a-e]$/i.test(e.key)) pick(e.key.toUpperCase()); else if (phase === 'question' && type.id === 'buzzer' && !phones && /^[1-8]$/.test(e.key)) buzz(g.sides[Number(e.key) - 1]);
  }
  window.addEventListener('hashchange', close); window.addEventListener('keydown', keys, true); window.addEventListener('beforeunload', warn);

  const drawScene = () => { scene?.stop(); scene = createScene(canvas, g, { calm: setup.calm }); };
  const nextBtn = (label, fn, cls = '') => h('button', { type: 'button', class: `gm-btn gm-next ${cls}`, onclick: () => { wake(); fn(); } }, label);
  const hearts = (s) => (g.game === 'tug' ? `${s.steps}` : `${s.out ? 'out' : g.sides.length > 4 ? `${s.hearts}♥` : '♥'.repeat(s.hearts)} ${g.game === 'boss' ? `${s.steps} hits` : `${s.steps}/${g.goal}`}`);
  const current = () => qs[g.asked - (phase === 'reveal' ? 1 : 0)];

  // ---------- phones ----------
  const roster = () => [...players.values()].map((p) => ({ id: p.id, name: p.name, side: p.side }));
  function push() {
    if (!link) return; const q = phase === 'question' || phase === 'reveal' ? current() : null;
    link.send({ t: 'state', phase, game: game.id, seq, n: g ? g.asked + (phase === 'question' ? 1 : 0) : 0, total: g?.total || qs.length, solo,
      teams: solo ? [] : teams.map(({ id, name, color, shape }) => ({ id, name, color, shape })), players: roster(), done: [...answers.keys()],
      type: type.id, cur: cur?.id || null, by, struck, tried: tries.map((x) => x.id), note, out: g && g.type === 'knockout' ? g.sides.filter((x) => x.out).map((x) => x.id) : [],
      ms: span(), left: span() ? Math.max(0, endAt - Date.now()) : null,
      // Never the answer itself, until it is on the big screen.
      q: q && phase === 'question' ? { id: q.id, type: 'mcq', marks: 1, stem: q.stem, options: q.options, images: q.images } : null,
      key: phase === 'reveal' ? q.answer : null, res: phase === 'reveal' || phase === 'end' ? result : null,
      anim: setup.show && phase === 'reveal' && lastEvents.length ? { g: { ...before, sides: g.sides.map(({ id, name, color, shape, steps, hearts: hp, out, outAt, points }) => ({ id, name, color, shape, steps, hearts: hp, out, outAt, points, players: [], right: 0, asked: 0 })) }, events: lastEvents } : null,
      win: phase === 'end' ? g.winners.map((s) => s.name) : null });
  }
  let pushTimer = 0; const pushSoon = () => { clearTimeout(pushTimer); pushTimer = setTimeout(push, 350); };
  const cleanName = (s) => String(s || '').replace(/[^\p{L}\p{N} .'’_-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  function onMessage(m) {
    const id = String(m.id || '').slice(0, 12); const k = String(m.k || '').slice(0, 20); if (!id || !k || banned.has(id)) return;
    let p = players.get(id); if (p && p.k !== k) return;
    if (m.t === 'join') {
      let name = cleanName(m.name); if (!name || players.size >= 60 && !p || phase === 'end') return;
      for (let i = 2; [...players.values()].some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()); i++) name = `${cleanName(m.name).slice(0, 13)} ${i}`;
      if (!p) { p = { id, k, name, points: 0, right: 0, side: null }; players.set(id, p); snd.pop(); }
      if (!solo) { const t = teams.find((x) => x.id === m.side) || [...teams].sort((a, b) => members(a).length - members(b).length)[0]; if (phase === 'lobby' || !p.side) p.side = t.id; if (phase === 'lobby') p.name = name; } else p.side = p.id;
      if (phase === 'lobby') lobby(); else foot.querySelector('.gm-count')?.replaceWith(countChip());
    } else if ((m.t === 'buzz' || m.t === 'pass' || m.t === 'ans') && p && phase === 'question' && m.seq === seq && !busy) {
      const side = g.sides.find((s) => s.id === p.side); if (!side) return;
      if (m.t === 'buzz') { buzz(side, p); return; }
      if (tryGame) { if (cur !== side || (by && by !== id)) return; if (m.t === 'pass') { if (type.id === 'pass') settleTry(null); } else if (canPick(m.choice)) { answers.set(id, { choice: m.choice, ms: 0 }); settleTry(m.choice, p); } return; }
      if (m.t !== 'ans' || answers.has(id) || !canPick(m.choice) || !may(side)) return;
      answers.set(id, { choice: m.choice, ms: Date.now() - started, risk: type.id === 'double' && !!m.risk }); snd.click(); foot.querySelector('.gm-count')?.replaceWith(countChip()); if (id === me?.id) draw();
      if (active().every((x) => answers.has(x.id))) reveal();
      return;
    }
    pushSoon();
  }
  const members = (t) => [...players.values()].filter((p) => p.side === t.id);
  const may = (s) => playing(g).includes(s);
  const active = () => [...players.values()].filter((x) => g.sides.some((s) => s.id === x.side && may(s)));
  const countChip = () => h('span', { class: 'gm-count' }, tryGame ? `📱 ${players.size} playing` : `📱 ${answers.size} of ${active().length} answered`);
  const canPick = (l) => (current().options || []).some((o) => o.label === l) && !struck.includes(l);
  const mine = () => (me ? g.sides.find((s) => s.id === players.get(me.id)?.side) : null);
  const act = (t, o = {}) => onMessage({ t, ...me, seq, ...o });   // the host plays too
  let qrMod = null;
  async function qr() {
    qrMod ||= (await import('../../vendor/qrcode-generator-2.0.4.js')).default; const x = qrMod(0, 'M'); x.addData(joinLink(code)); x.make(); const n = x.getModuleCount(); const cv = h('canvas', { width: (n + 8) * 8, height: (n + 8) * 8, class: 'gm-qr', role: 'img', 'aria-label': 'QR code to join' });
    const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#0a1020'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (x.isDark(i, j)) c.fillRect((j + 4) * 8, (i + 4) * 8, 8, 8); return cv;
  }
  const qrBox = h('div', { class: 'gm-qrbox' });
  function lobby() {
    stage.classList.add('lobby'); placeFoot(true); const chip = (p) => h('button', { type: 'button', class: 'gm-player', title: p.id === me?.id ? 'This is you' : 'Remove this player', onclick: async () => { if (p.id === me?.id) return; if (await confirmBox(`Remove ${p.name} from the game?`, { okText: 'Remove', danger: true })) { banned.add(p.id); players.delete(p.id); lobby(); push(); } } }, p.name);
    clear(info).append(online ? '' : 'Connecting…');
    clear(left).append(h('div', { class: 'gm-lobby' }, h('div', { class: 'gm-join' }, h('h2', 'Join on your phone or laptop'), qrBox, h('p', 'Scan, or open'), h('p', { class: 'gm-url' }, joinLink('').replace(/^https?:\/\//, '').replace(/\/$/, '')), h('p', 'and type the code'), h('div', { class: 'gm-code' }, code),
      h('button', { type: 'button', class: 'gm-btn ghost', onclick: () => navigator.clipboard.writeText(joinLink(code)).then(() => toast('Link copied'), () => toast(joinLink(code), 'warn')) }, '🔗 Copy link')),
    h('div', { class: 'gm-teams' }, me && !solo ? h('div', { class: 'gm-mine' }, h('span', 'You play in'), teams.map((t) => h('button', { type: 'button', class: `gm-pick ${players.get(me.id)?.side === t.id ? 'on' : ''}`, style: `--c:${t.color}`, onclick: () => { players.get(me.id).side = t.id; lobby(); pushSoon(); } }, badge(t, 24), t.name))) : null, h('h2', players.size ? `${players.size} player${players.size === 1 ? '' : 's'} in` : 'Waiting for players…'),
      solo ? h('div', { class: 'gm-players' }, [...players.values()].map(chip)) : teams.map((t) => h('div', { class: 'gm-team', style: `--c:${t.color}` }, h('strong', badge(t), t.name, h('span', { class: 'gm-n' }, String(members(t).length))), h('div', { class: 'gm-players' }, members(t).map(chip)))))));
    const least = (tryGame || (type.id === 'knockout' && game.id !== 'boss') || game.id === 'tug') ? 2 : 1;
    const enough = (solo ? players.size : teams.filter((t) => members(t).length).length) >= least;
    clear(foot).append(h('span', { class: 'gm-hint' }, enough ? 'Players can still join after the start.' : solo ? `You need at least ${least} player${least > 1 ? 's' : ''}.` : `You need players in at least ${least} team${least > 1 ? 's' : ''}.`), nextBtn('▶ Start the game', start));
    foot.querySelector('.gm-next').disabled = !enough;
  }

  // ---------- the game ----------
  function start() {
    stage.classList.remove('lobby');
    if (solo) teams = [...players.values()].map((p, i) => makeSide(p.id, p.name, i, [p.name], lives));
    else if (phones) { if (game.id !== 'tug') teams = teams.filter((t) => members(t).length); teams.forEach((t) => { t.players = members(t).map((p) => p.name); }); }
    g = newGame({ game: game.id, type: type.id, lives, style: type.id === 'pass' || (setup.mode === 'turns' && type.id !== 'buzzer') ? 'turns' : 'all', sides: teams, total: qs.length }); drawScene(); ask();
  }
  // Visitors get questions without the answer. It is fetched while they read, so the check is instant.
  const keys1 = new Map();
  function getKey(q) {
    if (!q || q.answer || !setup.key) return Promise.resolve();
    if (!keys1.has(q)) keys1.set(q, setup.key(q).then((r) => { q.answer = r.answer; if (r.explanation) q.explanation = r.explanation; }).catch((e) => { keys1.delete(q); throw e; }));
    return keys1.get(q);
  }
  // Makes sure the answer is here before it is checked. false = no connection, the players can try again.
  async function ready() {
    if (current().answer) return true; busy = true; draw();
    try { await getKey(current()); return !closed; } catch (e) { if (!closed) toast(e.message || 'No connection. Try again.', 'error'); return false; } finally { busy = false; }
  }
  function lateJoiners() {
    if (!phones) return; let more = false;
    if (solo) for (const p of players.values()) if (!g.sides.some((s) => s.id === p.id)) { const s = makeSide(p.id, p.name, g.sides.length, [p.name], lives); if (g.type === 'knockout') { s.out = true; s.hearts = 0; } else if (g.game !== 'boss') s.steps = Math.min(...g.sides.map((x) => x.steps)); g.sides.push(s); more = true; }
    if (!solo) g.sides.forEach((t) => { t.players = members(t).map((p) => p.name); }); if (more) drawScene();
  }
  // Time for this step: a buzzer answer gets 10 seconds, a passed question half the time.
  const span = () => (type.id === 'buzzer' && cur ? 10000 : tryGame && tries.length && setup.seconds ? Math.max(10, setup.seconds / 2) * 1000 : setup.seconds * 1000);
  function ask() {
    clearTimeout(auto); held = false; verdict = null; lateJoiners(); getKey(qs[g.asked]).catch(() => {}); phase = 'question'; picks = {}; risks = {}; answers = new Map(); result = null; tries = []; struck = []; note = ''; by = null; lastEvents = []; started = Date.now();
    cur = type.id === 'pass' ? sideOnTurn(g) : null; snd.question(); step();
  }
  // A new question, or the next try at the same one.
  function step() {
    seq += 1; const at = seq; const ms = span(); endAt = Date.now() + ms; draw(); music('calm'); push();
    clearInterval(tick); let lastSec = null; clock.hidden = !ms;
    if (ms) tick = setInterval(() => {
      const left = endAt - Date.now(); const s = Math.max(0, Math.ceil(left / 1000)); if (s === lastSec) return; lastSec = s; clock.textContent = s; clock.style.setProperty('--p', Math.max(0, left / ms)); clock.classList.toggle('hurry', s <= 5);
      if (s === 5) music('tense'); if (s <= 5 && s > 0) snd.hurry(); else if (s <= 10 && s > 0) snd.tick();
      if (s === 0) { clearInterval(tick); music(null); snd.timeup(); clock.textContent = '⏰'; setTimeout(() => { if (phase === 'question' && seq === at && !busy) { if (tryGame && cur) settleTry(null, null, true); else reveal(); } }, phones ? 900 : 3000); }
    }, 100);
  }
  function buzz(s, p) {
    if (type.id !== 'buzzer' || cur || busy || phase !== 'question' || !s || tries.some((x) => x.id === s.id)) return;
    cur = s; by = p?.id || null; note = ''; picks = {}; snd.buzz(); step();
  }
  // One try in a pass or buzzer game. letter null = passed on (or out of time).
  async function settleTry(letter, p, late) {
    if (!cur || busy || phase !== 'question') return; if (!current().answer) { const at = seq; if (!(await ready())) { if (!closed) { picks = {}; draw(); } return; } if (seq !== at || !cur) return; } const s = cur; const ok = letter === current().answer;
    tries.push({ id: s.id, ok, passed: !letter && !late, none: !letter }); if (p && ok) { p.right += 1; p.points += tries.length > 1 ? 50 : 100; }
    if (letter && !ok) struck.push(letter);
    const more = !ok && tries.length < maxTries(g, current().options.length); picks = {}; by = null;
    if (!more) { reveal(); return; }
    if (type.id === 'pass') { cur = g.sides[(g.sides.indexOf(s) + 1) % g.sides.length]; note = `${letter ? `${letter} is wrong!` : late ? 'Out of time!' : `${s.name} passed.`} Now ${cur.name} can try for fewer points.`; } else { cur = null; note = `${letter ? `${letter} is wrong!` : 'Too slow!'} The others can buzz for fewer points.`; }
    if (letter) snd.wrong(); else snd.pass(); step();
  }
  function pick(letter, side) {
    if (phase !== 'question' || busy || !canPick(letter)) return;
    if (phones) { if (me) { act('ans', { choice: letter, risk: risks.me }); } return; }
    const s = tryGame ? cur : side || sideOnTurn(g); if (!s) return;
    // The first click counts. With one side answering, that is the end of the question; else when all have answered.
    if (picks[s.id] || !tryGame && !may(s)) return; picks[s.id] = letter; snd.click();
    if (tryGame) settleTry(letter); else if (g.style === 'turns' || playing(g).every((x) => picks[x.id])) reveal(); else draw();
  }
  const riskBtn = (id, name) => h('button', { type: 'button', class: `gm-risk ${risks[id] ? 'on' : ''}`, 'aria-pressed': String(!!risks[id]), title: 'Two steps if right, one step back if wrong', onclick: () => { risks[id] = !risks[id]; snd.click(); draw(); } }, name || '2×');
  function draw() {
    const q = current(); const open = phase === 'question'; const turn = open ? (tryGame ? cur : sideOnTurn(g)) : null; const top = left.querySelector('.gm-card')?.scrollTop || 0; const double = type.id === 'double';
    clear(info).append(`${g.asked + (open ? 1 : 0)} / ${g.total}`);
    const who = turn && turn.players.length > 1 ? turn.players[Math.floor(g.asked / g.sides.length) % turn.players.length] : '';
    const my = open && me ? mine() : null; const myAns = me ? answers.get(me.id)?.choice : null; const myGo = my && !myAns && may(my) && (tryGame ? cur === my && (!by || by === me.id) : true);
    const canClick = open && (phones ? myGo : turn && (tryGame || g.style === 'turns'));
    const mark = !open ? (g.style === 'turns' || me ? next?.letter : undefined) : phones ? myAns : turn ? picks[turn.id] : undefined;
    const card = h('div', { class: 'gm-card' }, renderQuestion({ ...q, marks: 1 }, { number: g.asked + (open ? 1 : 0), answer: mark, showKey: !open, onPick: canClick ? (l) => pick(l) : undefined }));
    if (!open) { const d = card.querySelector('details.scheme'); if (d) { d.open = held; d.addEventListener('toggle', () => { if (d.open && !held) hold(); }); } } else strike(card, q, struck);
    const bar = !open && verdict ? h('div', { class: `gm-turn gm-verdict ${verdict.good ? 'good' : 'bad'}`, role: 'status' }, h('strong', `${verdict.good ? '✓' : '✗'} ${verdict.text}`), h('span', `Answer: ${q.answer}`), held ? h('em', 'On hold') : h('i', { class: 'gm-wait', style: `animation-duration:${verdict.ms}ms` })) : turn ? h('div', { class: 'gm-turn', style: `--c:${turn.color}` }, badge(turn, 34), h('strong', by ? `${players.get(by)?.name || ''}${solo ? '' : ` · ${turn.name}`}` : turn.name), h('span', type.id === 'buzzer' ? 'You buzzed first. Answer now!' : who ? `${who}, answer for your team!` : phones ? 'is answering…' : 'Your turn!'), turn.out && g.type !== 'knockout' ? h('em', 'A right answer brings you back') : null, double && !phones ? riskBtn(turn.id, 'Double or nothing') : null)
      : open && type.id === 'buzzer' ? h('div', { class: 'gm-turn', style: '--c:#f0a92b' }, h('strong', '🔔 Who is first?'), h('span', phones ? 'Hit the buzzer on your phone or laptop!' : 'Press your number key, or tap your buzzer.')) : null;
    const mineBar = my ? h('div', { class: 'gm-mine' }, type.id === 'buzzer' && !cur ? h('button', { type: 'button', class: 'gm-btn', disabled: tries.some((x) => x.id === my.id) || null, onclick: () => act('buzz') }, '🔔 BUZZ!') : myGo ? [h('b', 'Your answer: click a choice'), double ? riskBtn('me', 'Double or nothing') : null, type.id === 'pass' ? h('button', { type: 'button', class: 'gm-btn ghost', onclick: () => act('pass') }, '↪️ Pass') : null] : h('b', !may(my) ? 'You are out of this game' : myAns ? `Locked in: ${myAns}` : 'Wait for your turn…')) : null;
    placeFoot(!phones && g.style === 'all'); stage.classList.toggle('many', g.sides.length > 2); stage.classList.toggle('lots', g.sides.length > 4); clear(turnBox).append(...[bar].filter(Boolean));
    clear(left).append(...[open && note ? h('div', { class: 'gm-note', role: 'status' }, note) : null, mineBar, card].filter(Boolean));
    card.scrollTop = top;
    const letters = (s) => h('span', { class: 'gm-letters' }, q.options.map((o) => h('button', { type: 'button', class: picks[s.id] === o.label ? 'on' : '', disabled: picks[s.id] ? true : null, 'aria-label': `${s.name}: ${o.label}`, onclick: () => pick(o.label, s) }, o.label)), double ? riskBtn(s.id) : null);
    const bell = (s, i) => h('button', { type: 'button', class: 'gm-bell', disabled: tries.some((x) => x.id === s.id) || null, 'aria-label': `${s.name} buzzes`, onclick: () => buzz(s) }, `🔔 ${i + 1}`);
    const list = g.sides.length > 10 ? ranking(g).slice(0, 6) : g.sides; const each = open && !phones && g.style === 'all' && !tryGame;
    clear(foot).append(h('div', { class: 'gm-sides' }, list.map((s, i) => h('div', { class: `gm-side ${turn === s ? 'now' : ''} ${g.type === 'knockout' && s.out ? 'gone' : ''}`, style: `--c:${s.color}`, title: `${s.name}: ${hearts(s)}` }, badge(s, 22), h('b', s.name), h('span', { class: 'gm-h' }, hearts(s)), each && may(s) ? letters(s) : null, open && !phones && type.id === 'buzzer' && !cur ? bell(s, i) : null))),
      open && phones ? countChip() : null, ...buttons(turn, open).filter(Boolean));
    if (busy) foot.querySelectorAll('.gm-btn').forEach((b) => { b.disabled = true; });
  }
  function buttons(turn, open) {
    if (!open) return [nextBtn(g.over ? '🏆 Results' : 'Next ▶', () => (g.over ? end() : ask())), held ? null : h('button', { type: 'button', class: 'gm-btn ghost', title: 'Stay on this question to talk about it', onclick: hold }, '⏸ Hold'), g.over || !held ? null : h('button', { type: 'button', class: 'gm-btn ghost', onclick: () => { finish(g); end(); } }, 'Finish now')];
    if (tryGame && cur && !phones) { const pass = h('button', { type: 'button', class: 'gm-btn ghost gm-next', onclick: () => settleTry(null, null, type.id === 'buzzer') }, type.id === 'pass' ? '↪️ Pass it on' : 'No answer'); return [pass]; }
    if (g.style === 'turns' && !tryGame) return [nextBtn('No answer', reveal, 'ghost')];
    return [nextBtn('Show the answer', reveal, 'ghost')];
  }
  async function reveal() {
    if (phase !== 'question' || busy) return; const at = seq; if (!(await ready())) { if (!closed) { picks = {}; draw(); } return; } if (seq !== at || phase !== 'question') return; busy = true; clearInterval(tick); clock.hidden = true; music(null); const q = current(); const turn = tryGame ? null : sideOnTurn(g); const res = new Map(); const time = setup.seconds * 1000 || 60000; const inGame = active(); const askedSides = turn ? 1 : playing(g).length;
    if (!tryGame && phones) {
      const got = (s) => (solo ? [answers.get(s.id)] : members(s).map((p) => answers.get(p.id))).filter(Boolean);
      for (const s of playing(g)) { const a = got(s); const c = teamChoice(a); if (c) { const same = a.filter((x) => x.choice === c); const ms = same.reduce((t, x) => t + x.ms, 0) / same.length; res.set(s.id, { ok: c === q.answer, quick: Math.max(0, 1 - ms / time), risk: same.filter((x) => x.risk).length * 2 >= same.length && same.some((x) => x.risk) }); } }
      for (const p of players.values()) { const a = answers.get(p.id); if (a?.choice === q.answer) { p.right += 1; p.points += (100 + Math.round(50 * Math.max(0, 1 - a.ms / time))) * (a.risk ? 2 : 1); } }
    } else if (!tryGame) for (const s of turn ? [turn] : playing(g)) if (picks[s.id]) res.set(s.id, { ok: picks[s.id] === q.answer, risk: type.id === 'double' && !!risks[s.id] });
    const lastWrong = struck[struck.length - 1];
    next = { letter: me ? answers.get(me.id)?.choice : turn ? picks[turn.id] : tryGame && !phones && lastWrong && !tries.some((t) => t.ok) ? lastWrong : null };
    const { sides: _, ...frame } = g; const events = tryGame ? playTries(g, tries) : playRound(g, res); before = { ...frame, boss: g.boss }; lastEvents = events; phase = 'reveal'; cur = null; by = null; note = '';
    const rights = tryGame ? tries.filter((t) => t.ok).length : [...res.values()].filter((r) => r.ok).length; const silent = tryGame ? tries.every((t) => t.none) : !res.size;
    if (phones) { const order = [...players.values()].sort((a, b) => b.points - a.points); result = Object.fromEntries(order.map((p, i) => { const a = answers.get(p.id); const idle = !a && (tryGame || !inGame.includes(p)); return [p.id, [a?.choice || null, a?.choice === q.answer ? 1 : 0, p.points, i + 1, idle ? 1 : 0]]; })); }
    const good = rights > 0; const hero = tryGame && good ? g.sides.find((s) => s.id === tries.find((t) => t.ok).id) : null;
    const text = hero ? `${hero.name.slice(0, 18)} got it` : tryGame ? 'Nobody got it' : askedSides === 1 ? (good ? 'Correct' : res.size ? 'Not this time' : 'No answer') : good ? `${rights} of ${askedSides} got it` : 'Nobody got it';
    const lost = askedSides === 1 || tryGame ? !good : rights < askedSides;
    verdict = { good, text, ms: phones ? SHOW_PHONES : lost ? SHOW_WRONG : SHOW_RIGHT }; if (g.over) verdict.ms = Math.max(verdict.ms, 2800); busy = false; draw(); push();
    if (silent) snd.pass(); else if (good) snd.right(); else snd.wrong();
    // The picture moves while the game goes on: nobody waits for it.
    scene.play(events); auto = setTimeout(() => (g.over ? end() : ask()), verdict.ms);
  }
  // Stop on this question, to talk about it.
  function hold() { if (phase !== 'reveal' || held) return; clearTimeout(auto); held = true; draw(); }
  function end() {
    clearTimeout(auto); phase = 'end'; stage.classList.add('end'); clear(info); clock.hidden = true; clear(turnBox); placeFoot(true); push(); const w = g.winners; const rank = ranking(g);
    const star = phones && !solo ? [...players.values()].sort((a, b) => b.points - a.points).slice(0, 3).filter((p) => p.points) : [];
    clear(left).append(h('div', { class: 'gm-end' }, h('h2', g.game === 'boss' ? (w.length ? 'Earth is safe!' : 'The asteroid got through') : !w.length ? 'No winner this time' : w.length > 1 ? "It's a tie!" : `${w[0].name} wins!`), h('p', g.game === 'boss' ? (w.length ? 'Great teamwork.' : `${g.boss} of ${g.goal} hits were still needed.`) : w.length ? 'Well played.' : 'Time for a rematch.'),
      h('ol', rank.slice(0, 10).map((s) => h('li', { style: `--c:${s.color}` }, badge(s, 22), h('b', s.name), h('span', `${s.right} of ${s.asked} right`), phones ? h('span', `${s.points} pts`) : null))),
      star.length ? h('p', { class: 'gm-star' }, '⭐ Star players: ', star.map((p) => `${p.name} (${p.points})`).join(', ')) : null, h('p', { class: 'gm-hint' }, 'Nothing from this game is saved.')));
    clear(foot).append(h('button', { type: 'button', class: 'gm-btn ghost', onclick: () => { close(); onClose?.(); } }, 'Close'), nextBtn('🔁 New game, same teams', () => { close(true); onAgain?.(); }));
    scene.finale();
  }

  if (phones) {
    if (me) players.set(me.id, { ...me, name: cleanName(setup.me) || 'Host', points: 0, right: 0, side: solo ? me.id : teams[0].id });
    link = hostLink(code, { onMessage, onStatus: (ok) => { online = ok; if (phase === 'lobby') lobby(); if (ok) push(); } });
    const beat = setInterval(() => { if (closed) clearInterval(beat); else push(); }, 9000);   // phones that lost the signal catch up
    qr().then((cv) => qrBox.append(cv)).catch(() => {}); lobby();
  } else start();
  return { close, code, state: () => ({ g, phase }) };
}
