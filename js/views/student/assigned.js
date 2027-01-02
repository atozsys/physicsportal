// Pop-up for learners: "New work from your teacher". Shown each time the portal is
// opened while a test or paper is waiting, and within a minute when a teacher gives
// one while the learner is here. Never over a test, a quiz or another window.
import { sb, q } from '../../supa.js';
import { h, modal, fmtDate } from '../../ui.js';
import { myAssignments } from './common.js';
import { startTest, handInOnPaper } from './home.js';

let timer = 0; let uid = null; let busy = false; let box = null; let shown = new Set(); let left = 0;
const AWAY = 30 * 60000;   // back after half an hour counts as opening the portal again

const BUSY = /^#\/(me\/(take|quiz|games)|play|games)\b/;
const free = () => !document.hidden && !BUSY.test(location.hash) && !document.querySelector('.modal-back');

export function start(id) { if (uid === id) return; stop(); uid = id; timer = setInterval(look, 60000); document.addEventListener('visibilitychange', back); window.addEventListener('hashchange', later); setTimeout(look, 1200); }
export function stop() { clearInterval(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('hashchange', later); uid = null; shown = new Set(); box?.close(); box = null; }
function back() { if (document.hidden) { left = Date.now(); return; } if (left && Date.now() - left > AWAY && !box) shown = new Set(); later(); }
function later() { setTimeout(look, 800); }   // after a test is finished, say, or a page is left

let last = 0;
async function look() {
  if (!uid || busy || !free() || Date.now() - last < 5000) return;
  busy = true; last = Date.now(); const me = uid;
  try {
    // A small question first; the attempts are only read when something is new.
    const now = new Date();
    const open = (await q(sb.from('assignments').select('id, due_at').lte('open_at', now.toISOString()))).filter((a) => !shown.has(a.id) && !(a.due_at && new Date(a.due_at) < now));
    if (!open.length || me !== uid) return;
    const ids = new Set(open.map((a) => a.id)); const all = (await myAssignments(me)).filter((a) => ids.has(a.id));
    const todo = all.filter((a) => a.canStart && !a.done.length);
    all.filter((a) => !todo.includes(a)).forEach((a) => shown.add(a.id));
    if (todo.length && me === uid && free()) show(todo);
  } catch (e) { console.warn('Assigned work:', e.message); } finally { busy = false; }
}

function show(list) {
  list.forEach((a) => shown.add(a.id));
  const go = (fn) => () => { box?.close(); fn(); };
  const row = (a) => h('div', { class: 'task' },
    h('div', { class: 'task-main' }, h('div', { class: 'task-title' }, a.test?.title || 'Test'),
      h('div', { class: 'muted small' }, a.due_at ? `Due ${fmtDate(a.due_at)}` : 'No deadline', a.test?.time_limit_minutes ? ` · ${a.test.time_limit_minutes} min` : '',
        a.answer_mode === 'paper' ? ' · on paper' : a.answer_mode === 'either' ? ' · online or on paper' : ''),
      a.note ? h('div', { class: 'small' }, a.note) : null),
    h('div', { class: 'task-side' },
      a.answer_mode === 'paper' ? h('button', { class: 'btn ghost', onclick: go(() => handInOnPaper(a.id, a.test?.title || 'Test')) }, '✍️ I handed it in')
        : h('button', { class: 'btn', onclick: go(() => { if (a.open) location.hash = `#/me/take/${a.open.id}`; else startTest(a.id); }) }, a.open ? 'Continue' : 'Start now')));
  box = modal(list.length === 1 ? '📝 Work from your teacher' : `📝 ${list.length} pieces of work from your teacher`,
    h('div', h('div', { class: 'tasks' }, list.map(row)),
      h('p', { class: 'muted small' }, 'You can also find this on your dashboard, under “To do”.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: () => box?.close() }, 'Later'))), { onClose: () => { box = null; } });
}
