// The phone side of a class game: #/play or #/play/CODE. No account needed, nothing is saved.
import { h, clear } from '../ui.js';
import { renderQuestion } from '../render.js';
import { playerLink, cleanCode, rid } from './net.js';
import { drawPlayer, createScene } from './scene.js';
import { gameById, COLORS, SHAPES, joke } from './rules.js';
import { play as snd, wake } from './sound.js';
import { loadCss, badge, strike } from './host.js';

let stopOld = null;
export async function renderPlay(app, codeIn) {
  stopOld?.(); await loadCss(); const code = cleanCode(codeIn); const box = h('div', { class: 'gm-phone' }); clear(app).append(box);
  if (code.length !== 5) {
    const inp = h('input', { class: 'gm-codein', maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', placeholder: 'CODE', 'aria-label': 'Game code' });
    box.append(h('form', { class: 'gm-form', onsubmit: (e) => { e.preventDefault(); const c = cleanCode(inp.value); if (c.length === 5) location.hash = `#/play/${c}`; } }, h('div', { class: 'gm-bigicon' }, '🦉'), h('h1', 'Join a game'), h('p', 'Type the code from the big screen or from your friend.'), inp, h('button', { class: 'gm-btn' }, 'Next'), h('a', { class: 'gm-link', href: '#/me/games' }, 'or start your own game')));
    return;
  }
  const KEY = `gm-${code}`; let me; try { me = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* private mode */ }
  me ||= { id: rid(8), k: rid(16), name: '', side: '' }; const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(me)); } catch { /* private mode */ } };
  let st = null; let shown = ''; let mine = null; let timer = 0; let lost = 0; let joining = false; let wasIn = false; let seenAt = 0; let film = null; let filmTimer = 0;
  const look = () => { const t = st?.teams?.find((x) => x.id === (st.players.find((p) => p.id === me.id)?.side || me.side)); if (t) return t; const i = Math.max(0, (st?.players || []).findIndex((p) => p.id === me.id)); return { color: COLORS[i % 8], shape: SHAPES[i % 8] }; };
  const net = playerLink(code, { onMessage, onStatus: (ok) => { if (ok) net.send({ t: 'hello', id: me.id, k: me.k }); } });
  const hello = setInterval(() => { if (!st) { lost += 1; if (lost === 3) message('🔎', 'Looking for the game…', `No answer from game ${code}. Check the code on the big screen.`); net.send({ t: 'hello', id: me.id, k: me.k }); } else if (Date.now() - seenAt > 25000 && st.phase !== 'end') { seenAt = Date.now(); net.send({ t: 'hello', id: me.id, k: me.k }); } }, 2500);
  // On a laptop: A to E answers, Space buzzes, P passes, R risks it.
  const keys = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || st?.phase !== 'question' || e.target.matches?.('input,textarea')) return; const k = e.key.toLowerCase();
    if (e.key === ' ') { const b = box.querySelector('.gm-buzz'); if (b) { e.preventDefault(); b.click(); } return; }
    if (k === 'p') box.querySelector('.gm-pass')?.click(); else if (k === 'r') box.querySelector('.gm-risk')?.click(); else { const i = (st.q?.options || []).findIndex((o) => o.label.toLowerCase() === k); if (i >= 0) box.querySelectorAll('.gm-card .option')[i]?.click(); }
  };
  window.addEventListener('keydown', keys);
  const stop = () => { window.removeEventListener('keydown', keys); clearInterval(hello); clearInterval(timer); clearTimeout(filmTimer); film?.stop(); net.close(); window.removeEventListener('hashchange', gone); stopOld = null; };
  const gone = () => { if (location.hash.slice(1).split('?')[0] !== `/play/${codeIn}`) stop(); }; window.addEventListener('hashchange', gone); stopOld = stop;

  const mySide = () => st.players.find((p) => p.id === me.id)?.side;
  const screen = (cls, ...kids) => { clearInterval(timer); clearTimeout(filmTimer); film?.stop(); film = null; box.className = `gm-phone ${cls}`; clear(box).append(...kids.filter(Boolean)); window.scrollTo(0, 0); };
  const message = (icon, title, text) => { shown = ''; screen('', h('div', { class: 'gm-form' }, h('div', { class: 'gm-bigicon' }, icon), h('h1', title), h('p', text))); };
  function avatar(pose, size = 170) {
    const cv = h('canvas', { width: size * 2, height: size * 2, class: 'gm-avatar', 'aria-hidden': 'true' }); cv.style.width = cv.style.height = `${size}px`; const c = cv.getContext('2d'); const t0 = performance.now(); const side = look();
    const loop = (t) => { if (t - t0 > 500 && !cv.isConnected) return; c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, size, size); drawPlayer(c, size / 2, size * 0.93, size * 0.68, side, { pose, t: (t - t0) / 1000 }); requestAnimationFrame(loop); }; requestAnimationFrame(loop); return cv;
  }
  const rain = (chars) => h('div', { class: 'gm-rain', 'aria-hidden': 'true' }, Array.from({ length: 26 }, (_, i) => h('i', { style: { left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.12}s`, fontSize: `${18 + (i % 4) * 8}px` } }, chars[i % chars.length])));

  function onMessage(m) {
    if (m.t !== 'state') return; seenAt = Date.now(); st = { ...m, teams: m.teams || [], players: m.players || [], got: Date.now() }; const here = st.players.some((p) => p.id === me.id);
    if (st.phase === 'closed') { message('👋', 'Game over', 'The host closed the game. Thanks for playing!'); stop(); return; }
    if (here) { joining = false; wasIn = true; } else if (wasIn) { message('🚪', 'You left the game', 'The host removed this player.'); stop(); return; }
    if (!here) { if (st.phase === 'end') message('🏁', 'This game is over', 'Ask the host to start a new one.'); else if (!joining && shown !== 'join') join(); return; }
    const key = `${st.phase}:${st.seq}`; if (key === shown) return; shown = key;
    if (st.phase === 'lobby') lobby(); else if (st.phase === 'question') question(); else if (st.phase === 'reveal') reveal(); else if (st.phase === 'end') end();
  }
  function join() {
    shown = 'join'; const name = h('input', { value: me.name, maxlength: 16, placeholder: 'Your name', autocomplete: 'off', required: true, 'aria-label': 'Your name' }); let side = st.teams.some((t) => t.id === me.side) ? me.side : '';
    const pickers = st.teams.map((t) => h('button', { type: 'button', class: 'gm-pick', style: `--c:${t.color}`, onclick: (e) => { wake(); side = t.id; pickers.forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } }, badge(t, 30), t.name));
    const err = h('p', { class: 'gm-err', role: 'alert' });
    screen('', h('form', { class: 'gm-form', onsubmit: async (e) => {
      e.preventDefault(); wake(); if (!name.value.trim()) return; if (st.teams.length && !side) { err.textContent = 'Choose a team first.'; return; }
      me.name = name.value.trim(); me.side = side; keep(); joining = true; if (!(await net.send({ t: 'join', ...me }))) { joining = false; err.textContent = 'No connection. Try again.'; }
      setTimeout(() => { if (joining) { joining = false; err.textContent = 'That did not work. Try another name.'; } }, 6000);
    } }, h('div', { class: 'gm-bigicon' }, gameById(st.game).icon), h('h1', gameById(st.game).name), h('p', gameById(st.game).line), name, st.teams.length ? h('div', { class: 'gm-picks' }, pickers) : null, err, h('button', { class: 'gm-btn' }, 'Join the game'), h('p', { class: 'gm-hint' }, 'Use a first name or a nickname. Nothing is saved.')));
  }
  function lobby() { const p = st.players.find((x) => x.id === me.id); const t = look(); screen('', h('div', { class: 'gm-form' }, avatar('cheer'), h('h1', `You're in, ${p.name}!`), t.name ? h('p', { class: 'gm-tag', style: `--c:${t.color}` }, badge(t, 22), t.name) : null, h('p', 'Look at the big screen. The game starts soon…'))); }
  // cur: whose try it is (pass and buzzer games), by: the player who buzzed.
  function question() {
    const mySd = mySide(); const tryGame = st.type === 'pass' || st.type === 'buzzer'; const out = st.out?.includes(mySd); const curName = st.solo ? st.players.find((p) => p.side === st.cur)?.name : st.teams.find((t) => t.id === st.cur)?.name;
    const myTurn = !out && (!tryGame || (st.cur === mySd && (!st.by || st.by === me.id))); const canBuzz = st.type === 'buzzer' && !st.cur && !st.tried.includes(mySd);
    if (myTurn && !tryGame && st.done?.includes(me.id)) { locked(mine?.seq === st.seq ? mine.choice : ''); return; }
    const end = st.left === null ? 0 : st.got + st.left; const bar = h('div', { class: 'gm-bar' }, h('i')); let sent = false; let risk = false;
    const post = async (o) => { if (sent) return; sent = true; wake(); snd.click(); navigator.vibrate?.(30); const n = st.seq; if (o.t === 'ans') { mine = { seq: n, choice: o.choice }; locked(o.choice); } if (!(await net.send({ id: me.id, k: me.k, seq: n, ...o })) && st.seq === n && st.phase === 'question') { shown = ''; question(); } };
    const card = h('div', { class: 'gm-card' }, renderQuestion(st.q, { number: st.n, onPick: myTurn ? (l) => post({ t: 'ans', choice: l, risk }) : undefined })); strike(card, st.q, st.struck);
    const head = out ? '💀 You are out. Watch the others!' : !tryGame ? '' : myTurn ? (st.type === 'pass' ? 'Your turn! The first answer from your side counts.' : 'You were first. Answer now!') : st.cur ? `${curName} is answering…` : canBuzz ? '' : 'You had your try. Wait…';
    const bell = canBuzz ? h('button', { type: 'button', class: 'gm-buzz', onclick: () => { bell.classList.add('down'); snd.buzz(); post({ t: 'buzz' }); } }, '🔔 BUZZ!') : null;
    const fire = myTurn && st.type === 'double' ? h('button', { type: 'button', class: 'gm-risk', 'aria-pressed': 'false', onclick: () => { risk = !risk; fire.classList.toggle('on', risk); fire.setAttribute('aria-pressed', String(risk)); } }, '🔥 Double or nothing') : null;
    const pass = myTurn && st.type === 'pass' ? h('button', { type: 'button', class: 'gm-btn ghost gm-pass', onclick: () => post({ t: 'pass' }) }, '↪️ Pass it on') : null;
    screen('quiz', end ? bar : null, st.note ? h('div', { class: 'gm-note' }, st.note) : null, head ? h('div', { class: 'gm-note strong' }, head) : null, bell, fire, card, pass, bell || myTurn ? h('p', { class: 'gm-keys' }, bell ? 'Keyboard: Space = buzz' : `Keyboard: A–D = answer${pass ? ', P = pass' : ''}${fire ? ', R = double or nothing' : ''}`) : null);
    if (end) timer = setInterval(() => { const p = Math.max(0, (end - Date.now()) / st.ms); bar.firstChild.style.width = `${p * 100}%`; bar.classList.toggle('hurry', p * st.ms < 5000); if (p <= 0 && !sent) { sent = true; clearInterval(timer); message('⏰', "Time's up!", 'Wait for the answer.'); shown = `question:${st.seq}`; } }, 100);
  }
  // Friends without a big screen: the animation plays on each phone.
  function showFilm() {
    if (!st.anim || st.phase !== 'reveal') return; const { g, events } = st.anim; if (!events.some((e) => e.type !== 'still')) return; const cv = h('canvas', { class: 'gm-canvas' });
    screen('film', cv); film = createScene(cv, g, { calm: matchMedia('(prefers-reduced-motion: reduce)').matches }); film.play(events);
  }
  function locked(l) { screen('', h('div', { class: 'gm-form' }, avatar('run'), h('h1', l ? `Locked in: ${l}` : 'Locked in'), h('p', 'Fingers crossed…'))); }
  function reveal() {
    const [choice, ok, points, rank, idle] = st.res?.[me.id] || [null, 0, 0, '–']; const film2 = () => { filmTimer = setTimeout(showFilm, 2500); };
    if (idle) { screen('', h('div', { class: 'gm-form' }, avatar(st.out?.includes(mySide()) ? 'ghost' : ''), h('h1', `Answer: ${st.key}`), h('p', { class: 'gm-tag' }, `${points} points · place ${rank}`))); film2(); return; }
    navigator.vibrate?.(ok ? [60, 40, 60] : 300); if (ok) snd.right(); else snd.wrong();
    screen(ok ? 'good' : 'bad', rain(ok ? ['⭐', '🎉', '⚡', '✨'] : ['💀', '🍎', '💥', '🥴']), h('div', { class: 'gm-form' }, avatar(ok ? 'cheer' : choice ? 'zap' : 'ghost'), h('h1', ok ? 'Correct!' : choice ? 'Oh no!' : 'No answer'), h('p', joke(ok, !choice)), h('p', { class: 'gm-pts' }, `Answer: ${st.key}`), h('p', { class: 'gm-tag' }, `${points} points · place ${rank}`))); film2();
  }
  function end() {
    const [, , points, rank] = st.res?.[me.id] || [0, 0, 0, '–']; const myName = st.solo ? st.players.find((p) => p.id === me.id).name : look().name; const won = st.win?.includes(myName); if (won) snd.win();
    screen(won ? 'good' : '', won ? rain(['🏆', '🪙', '🎉', '👑']) : null, h('div', { class: 'gm-form' }, avatar(won ? 'cheer' : ''), h('h1', won ? 'YOU WIN!' : 'Good game!'), h('p', st.win?.length ? st.win.length > 3 || st.game === 'boss' ? 'Everybody wins together!' : `Winner: ${st.win.join(', ')}` : st.game === 'boss' ? 'The monster wins this time.' : 'The owl wins this time.'), h('p', { class: 'gm-tag' }, `${points} points · place ${rank}`)));
  }
  message('📡', 'Connecting…', `Game ${code}`);
}
