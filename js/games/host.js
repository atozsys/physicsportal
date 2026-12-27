// The big screen of a class game: questions, timer, scores and the animated scene.
// The teacher runs it from here. Everything is kept in memory and is gone when it closes.
import { h, clear, confirmBox, toast } from '../ui.js';
import { renderQuestion } from '../render.js';
import { gameById, newGame, makeSide, sideOnTurn, playRound, ranking, teamChoice, joke, finish } from './rules.js';
import { createScene, drawShape } from './scene.js';
import { play as snd, wake, music, setSound, soundOn } from './sound.js';
import { hostLink, joinLink, rid } from './net.js';

const wait = (ms) => new Promise((d) => { setTimeout(d, ms); });
export function loadCss() {
  if (document.querySelector('link[data-games]')) return null;
  return new Promise((done) => { const l = h('link', { rel: 'stylesheet', href: 'css/games.css', 'data-games': '1' }); l.onload = l.onerror = () => done(); document.head.append(l); });
}
export function badge(side, size = 26) {
  const cv = h('canvas', { width: size * 2, height: size * 2, class: 'gm-badge', 'aria-hidden': 'true' }); cv.style.width = cv.style.height = `${size}px`;
  const c = cv.getContext('2d'); c.fillStyle = side.color; drawShape(c, side.shape, size, size * 1.05, size * 0.85); c.fill(); return cv;
}

// setup: { game, mode: 'turns' | 'all' | 'phones' | 'solo', teams: [{name, players}], questions, seconds, calm }
export function runGame(setup, { onClose, onAgain }) {
  const phones = setup.mode === 'phones' || setup.mode === 'solo'; const solo = setup.mode === 'solo';
  const game = gameById(setup.game); const qs = setup.questions;
  let teams = setup.teams.map((t, i) => makeSide(`t${i}`, t.name, i, [...t.players]));
  let g = null; let scene = null; let link = null; let closed = false; let busy = false; let tick = 0; let endAt = 0; let started = 0;
  let phase = 'lobby'; let picks = {}; let answers = new Map(); let seq = 0; let result = null; let next = null; let font = 1; let online = false;
  const players = new Map(); const banned = new Set(); const code = phones ? rid(5) : '';

  // ---------- frame ----------
  const canvas = h('canvas', { class: 'gm-canvas' });
  const skip = h('button', { type: 'button', class: 'gm-btn ghost gm-skip', onclick: () => scene?.skip() }, 'Skip ⏭');
  const sceneBox = h('div', { class: 'gm-scene' }, canvas, skip);
  const left = h('div', { class: 'gm-left' }); const foot = h('div', { class: 'gm-foot' }); const verdict = h('div', { class: 'gm-verdict', hidden: true, role: 'status' });
  const info = h('div', { class: 'gm-info' }); const clock = h('div', { class: 'gm-clock', hidden: true });
  const soundBtn = h('button', { type: 'button', class: 'gm-icon', title: 'Sound', onclick: () => { wake(); setSound(!soundOn()); soundBtn.textContent = soundOn() ? '🔊' : '🔇'; } }, soundOn() ? '🔊' : '🔇');
  const zoom = (d) => { font = Math.max(0.7, Math.min(1.9, font + d)); stage.style.setProperty('--gm-font', font); };
  const stage = h('div', { class: 'gm-stage', role: 'dialog', 'aria-label': game.name },
    h('header', { class: 'gm-top' }, h('strong', { class: 'gm-title' }, `${game.icon} ${game.name}`), info, clock,
      h('span', { class: 'gm-tools' }, h('button', { type: 'button', class: 'gm-icon', title: 'Smaller text', onclick: () => zoom(-0.1) }, 'A−'), h('button', { type: 'button', class: 'gm-icon', title: 'Bigger text', onclick: () => zoom(0.1) }, 'A+'), soundBtn,
        h('button', { type: 'button', class: 'gm-icon', title: 'Full screen', onclick: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}) }, '⛶'),
        h('button', { type: 'button', class: 'gm-icon', title: 'End the game', onclick: () => leave() }, '✕'))),
    h('div', { class: 'gm-body' }, left, sceneBox), foot, verdict);
  document.body.append(stage); document.body.classList.add('gm-open');

  async function leave() {
    if (phase !== 'end' && !(await confirmBox('End this game? Scores are not saved.', { okText: 'End game' }))) return;
    close(); onClose?.();
  }
  function close() {
    if (closed) return; if (link) { phase = 'closed'; push(); const l = link; setTimeout(() => l.close(), 400); link = null; }
    closed = true; clearInterval(tick); music(null); scene?.stop();
    window.removeEventListener('hashchange', close); window.removeEventListener('keydown', keys, true); window.removeEventListener('beforeunload', warn);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    stage.remove(); document.body.classList.remove('gm-open');
  }
  const warn = (e) => { if (phase !== 'end') e.preventDefault(); };
  function keys(e) {
    if (closed || document.querySelector('.modal-back') || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,textarea')) return;
    if ([' ', 'Enter', 'ArrowRight', 'PageDown'].includes(e.key)) { if (e.target.matches?.('button') && e.key !== 'ArrowRight' && e.key !== 'PageDown') return; e.preventDefault(); if (stage.classList.contains('big') && phase === 'reveal') scene?.skip(); else foot.querySelector('.gm-next:not([disabled])')?.click(); } else if (phase === 'question' && setup.mode === 'turns' && /^[a-d]$/i.test(e.key)) pick(e.key.toUpperCase());
  }
  window.addEventListener('hashchange', close); window.addEventListener('keydown', keys, true); window.addEventListener('beforeunload', warn);

  const drawScene = () => { scene?.stop(); scene = createScene(canvas, g, { calm: setup.calm }); };
  const nextBtn = (label, fn, cls = '') => h('button', { type: 'button', class: `gm-btn gm-next ${cls}`, onclick: () => { wake(); fn(); } }, label);
  const hearts = (s) => (g.game === 'tug' ? `${s.steps}` : `${'♥'.repeat(s.out ? 0 : s.hearts) || '👻'} ${s.steps}/${g.goal}`);
  const current = () => qs[g.asked - (phase === 'reveal' ? 1 : 0)];

  // ---------- phones ----------
  const roster = () => [...players.values()].map((p) => ({ id: p.id, name: p.name, side: p.side }));
  function push() {
    if (!link) return; const q = phase === 'question' || phase === 'reveal' ? current() : null;
    link.send({ t: 'state', phase, game: game.id, seq, n: g ? g.asked + (phase === 'question' ? 1 : 0) : 0, total: g?.total || qs.length, solo,
      teams: solo ? [] : teams.map(({ id, name, color, shape }) => ({ id, name, color, shape })), players: roster(), done: [...answers.keys()],
      ms: setup.seconds * 1000, left: setup.seconds ? Math.max(0, endAt - Date.now()) : null,
      // Never the answer itself, until it is on the big screen.
      q: q && phase === 'question' ? { id: q.id, type: 'mcq', marks: 1, stem: q.stem, options: q.options, images: q.images } : null,
      key: phase === 'reveal' ? q.answer : null, res: phase === 'reveal' || phase === 'end' ? result : null,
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
    } else if (m.t === 'ans' && p && phase === 'question' && m.seq === seq && !answers.has(id) && (current().options || []).some((o) => o.label === m.choice)) {
      if (g.sides.some((s) => s.id === p.side)) { answers.set(id, { choice: m.choice, ms: Date.now() - started }); snd.click(); foot.querySelector('.gm-count')?.replaceWith(countChip()); if ([...players.values()].filter((x) => g.sides.some((s) => s.id === x.side)).every((x) => answers.has(x.id))) reveal(); }
      return;
    }
    pushSoon();
  }
  const members = (t) => [...players.values()].filter((p) => p.side === t.id);
  const countChip = () => h('span', { class: 'gm-count' }, `📱 ${answers.size} of ${players.size} answered`);
  let qrMod = null;
  async function qr() {
    qrMod ||= (await import('../../vendor/qrcode-generator-2.0.4.js')).default; const x = qrMod(0, 'M'); x.addData(joinLink(code)); x.make(); const n = x.getModuleCount(); const cv = h('canvas', { width: (n + 8) * 8, height: (n + 8) * 8, class: 'gm-qr', role: 'img', 'aria-label': 'QR code to join' });
    const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = '#150a30'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (x.isDark(i, j)) c.fillRect((j + 4) * 8, (i + 4) * 8, 8, 8); return cv;
  }
  const qrBox = h('div', { class: 'gm-qrbox' });
  function lobby() {
    stage.classList.add('lobby'); const chip = (p) => h('button', { type: 'button', class: 'gm-player', title: 'Remove this player', onclick: async () => { if (await confirmBox(`Remove ${p.name} from the game?`, { okText: 'Remove', danger: true })) { banned.add(p.id); players.delete(p.id); lobby(); push(); } } }, p.name);
    clear(info).append(online ? '' : 'Connecting…');
    clear(left).append(h('div', { class: 'gm-lobby' }, h('div', { class: 'gm-join' }, h('h2', 'Join on your phone'), qrBox, h('p', 'Scan, or open'), h('p', { class: 'gm-url' }, joinLink('').replace(/^https?:\/\//, '').replace(/\/$/, '')), h('p', 'and type the code'), h('div', { class: 'gm-code' }, code),
      h('button', { type: 'button', class: 'gm-btn ghost', onclick: () => navigator.clipboard.writeText(joinLink(code)).then(() => toast('Link copied'), () => toast(joinLink(code), 'warn')) }, '🔗 Copy link')),
    h('div', { class: 'gm-teams' }, h('h2', players.size ? `${players.size} player${players.size === 1 ? '' : 's'} in` : 'Waiting for players…'),
      solo ? h('div', { class: 'gm-players' }, [...players.values()].map(chip)) : teams.map((t) => h('div', { class: 'gm-team', style: `--c:${t.color}` }, h('strong', badge(t), t.name, h('span', { class: 'gm-n' }, String(members(t).length))), h('div', { class: 'gm-players' }, members(t).map(chip)))))));
    const enough = solo ? players.size >= 1 : teams.filter((t) => members(t).length).length >= Math.min(2, teams.length);
    clear(foot).append(h('span', { class: 'gm-hint' }, enough ? 'Players can still join after the start.' : solo ? 'You need at least 1 player.' : 'You need players in at least 2 teams.'), nextBtn('▶ Start the game', start));
    foot.querySelector('.gm-next').disabled = !enough;
  }

  // ---------- the game ----------
  function start() {
    stage.classList.remove('lobby');
    if (solo) teams = [...players.values()].map((p, i) => makeSide(p.id, p.name, i, [p.name]));
    else if (phones) { if (game.id !== 'tug') teams = teams.filter((t) => members(t).length); teams.forEach((t) => { t.players = members(t).map((p) => p.name); }); }
    g = newGame({ game: game.id, style: setup.mode === 'turns' ? 'turns' : 'all', sides: teams, total: qs.length }); drawScene(); ask();
  }
  function lateJoiners() {
    if (!phones) return; let more = false;
    if (solo) for (const p of players.values()) if (!g.sides.some((s) => s.id === p.id)) { const s = makeSide(p.id, p.name, g.sides.length, [p.name]); s.steps = Math.min(...g.sides.map((x) => x.steps)); g.sides.push(s); more = true; }
    if (!solo) g.sides.forEach((t) => { t.players = members(t).map((p) => p.name); }); if (more) drawScene();
  }
  function ask() {
    lateJoiners(); phase = 'question'; picks = {}; answers = new Map(); result = null; seq += 1; stage.classList.remove('big'); started = Date.now();
    endAt = started + setup.seconds * 1000; draw(); snd.question(); music('calm'); push();
    clearInterval(tick); let lastSec = null; clock.hidden = !setup.seconds;
    if (setup.seconds) tick = setInterval(() => {
      const ms = endAt - Date.now(); const s = Math.max(0, Math.ceil(ms / 1000)); if (s === lastSec) return; lastSec = s; clock.textContent = s; clock.style.setProperty('--p', Math.max(0, ms / (setup.seconds * 1000))); clock.classList.toggle('hurry', s <= 5);
      if (s === 5) music('tense'); if (s <= 5 && s > 0) snd.hurry(); else if (s <= 10 && s > 0) snd.tick();
      if (s === 0) { clearInterval(tick); music(null); snd.timeup(); if (phones) setTimeout(() => { if (phase === 'question') reveal(); }, 900); else if (phase === 'question') { clock.textContent = '⏰'; } }
    }, 100);
  }
  function pick(letter, side) {
    if (phase !== 'question' || phones || busy) return; const s = side || sideOnTurn(g); if (!s || !current().options.some((o) => o.label === letter)) return;
    if (picks[s.id] === letter) delete picks[s.id]; else picks[s.id] = letter; snd.click(); draw();
  }
  function draw() {
    const q = current(); const turn = phase === 'question' ? sideOnTurn(g) : null; const open = phase === 'question'; const top = left.querySelector('.gm-card')?.scrollTop || 0;
    clear(info).append(`Question ${g.asked + (open ? 1 : 0)} of ${g.total}`);
    const who = turn && turn.players.length ? turn.players[Math.floor(g.asked / g.sides.length) % turn.players.length] : '';
    const mark = !open && g.style === 'turns' ? next?.letter : open && turn ? picks[turn.id] : undefined;
    const card = h('div', { class: 'gm-card' }, renderQuestion({ ...q, marks: 1 }, { number: g.asked + (open ? 1 : 0), answer: mark, showKey: !open, onPick: open && turn ? (l) => pick(l) : undefined }));
    if (!open) { const d = card.querySelector('details.scheme'); if (d) d.open = true; }
    clear(left).append(turn ? h('div', { class: 'gm-turn', style: `--c:${turn.color}` }, badge(turn, 34), h('strong', turn.name), who ? h('span', `${who}, answer for your team!`) : h('span', 'Your turn!'), turn.out ? h('em', '👻 A right answer brings you back') : null) : null, card);
    if (open) card.scrollTop = top;
    const letters = (s) => h('span', { class: 'gm-letters' }, q.options.map((o) => h('button', { type: 'button', class: picks[s.id] === o.label ? 'on' : '', 'aria-label': `${s.name}: ${o.label}`, onclick: () => pick(o.label, s) }, o.label)));
    const list = g.sides.length > 10 ? ranking(g).slice(0, 6) : g.sides;
    clear(foot).append(h('div', { class: 'gm-sides' }, list.map((s) => h('div', { class: `gm-side ${turn === s ? 'now' : ''}`, style: `--c:${s.color}` }, badge(s, 22), h('b', s.name), h('span', { class: 'gm-h' }, hearts(s)), open && setup.mode === 'all' ? letters(s) : null))),
      open && phones ? countChip() : null,
      open ? nextBtn(setup.mode === 'turns' ? (picks[turn.id] ? `🔒 Final answer: ${picks[turn.id]}` : 'No answer') : '👀 Show the answer', reveal, setup.mode === 'turns' && !picks[turn.id] ? 'ghost' : '')
        : nextBtn(g.over ? '🏆 See the winners' : 'Next question ▶', () => (g.over ? end() : ask())),
      !open && !g.over ? h('button', { type: 'button', class: 'gm-btn ghost', onclick: () => { finish(g); end(); } }, 'Finish now') : null);
    foot.querySelector('.gm-next').disabled = busy;
  }
  async function reveal() {
    if (phase !== 'question' || busy) return; busy = true; clearInterval(tick); clock.hidden = true; music(null); const q = current(); const turn = sideOnTurn(g); const res = new Map(); const span = setup.seconds * 1000 || 60000;
    if (phones) {
      const got = (s) => (solo ? [answers.get(s.id)] : members(s).map((p) => answers.get(p.id))).filter(Boolean);
      for (const s of g.sides) { const a = got(s); const c = teamChoice(a); if (c) { const ms = a.filter((x) => x.choice === c).reduce((t, x) => t + x.ms, 0) / a.filter((x) => x.choice === c).length; res.set(s.id, { ok: c === q.answer, quick: Math.max(0, 1 - ms / span) }); } }
      for (const p of players.values()) { const a = answers.get(p.id); if (a?.choice === q.answer) { p.right += 1; p.points += 100 + Math.round(50 * Math.max(0, 1 - a.ms / span)); } }
    } else for (const s of turn ? [turn] : g.sides) if (picks[s.id]) res.set(s.id, { ok: picks[s.id] === q.answer });
    next = { letter: turn ? picks[turn.id] : null }; snd.drum(); foot.querySelector('.gm-next').disabled = true; await wait(850); if (closed) return;
    const events = playRound(g, res); phase = 'reveal'; const rights = [...res.values()].filter((r) => r.ok).length; const all = turn ? 1 : g.sides.length;
    if (phones) { const order = [...players.values()].sort((a, b) => b.points - a.points); result = Object.fromEntries(order.map((p, i) => [p.id, [answers.get(p.id)?.choice || null, answers.get(p.id)?.choice === q.answer ? 1 : 0, p.points, i + 1]])); }
    draw(); push(); const good = rights > 0;
    clear(verdict).append(h('b', all === 1 ? (good ? 'CORRECT!' : res.size ? 'WRONG!' : 'NO ANSWER!') : good ? `${rights} of ${all} got it!` : 'NOBODY GOT IT!'), h('span', `Answer: ${q.answer}`), h('i', joke(good, !res.size)));
    verdict.className = `gm-verdict ${good ? 'good' : 'bad'}`; verdict.hidden = false; if (good) snd.right(); else { snd.wrong(); if (!setup.calm) stage.classList.add('jolt'); }
    await wait(2000); if (closed) return; verdict.hidden = true; stage.classList.remove('jolt'); stage.classList.add('big'); await wait(450); if (closed) return;
    await scene.play(events); if (closed) return; stage.classList.remove('big'); busy = false; draw();
  }
  async function end() {
    phase = 'end'; stage.classList.remove('big'); stage.classList.add('end'); clear(info); clock.hidden = true; push(); const w = g.winners; const rank = ranking(g);
    const star = phones && !solo ? [...players.values()].sort((a, b) => b.points - a.points).slice(0, 3).filter((p) => p.points) : [];
    clear(left).append(h('div', { class: 'gm-end' }, h('h2', !w.length ? 'The owl wins this time!' : w.length > 1 ? "It's a tie!" : `${w[0].name} wins!`), h('p', w.length ? 'What a game. Physics has a new champion.' : 'Nobody got one right. Time for a rematch!'),
      h('ol', rank.slice(0, 10).map((s) => h('li', { style: `--c:${s.color}` }, badge(s, 22), h('b', s.name), h('span', `${s.right} of ${s.asked} right`), phones ? h('span', `${s.points} pts`) : null))),
      star.length ? h('p', { class: 'gm-star' }, '⭐ Star players: ', star.map((p) => `${p.name} (${p.points})`).join(', ')) : null, h('p', { class: 'gm-hint' }, 'Nothing from this game is saved.')));
    clear(foot).append(h('button', { type: 'button', class: 'gm-btn ghost', onclick: () => { close(); onClose?.(); } }, 'Close'), nextBtn('🔁 New game, same teams', () => { close(); onAgain?.(); }));
    await scene.finale();
  }

  if (phones) {
    link = hostLink(code, { onMessage, onStatus: (ok) => { online = ok; if (phase === 'lobby') lobby(); if (ok) push(); } });
    const beat = setInterval(() => { if (closed) clearInterval(beat); else push(); }, 9000);   // phones that lost the signal catch up
    qr().then((cv) => qrBox.append(cv)).catch(() => {}); lobby();
  } else start();
  return { close, code, state: () => ({ g, phase }) };
}
