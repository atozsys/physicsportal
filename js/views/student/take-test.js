import { rpc } from '../../supa.js';
import { h, clear, toast, errorToast, confirmBox, add } from '../../ui.js';
import { renderQuestion } from '../../render.js';
import { flagButton } from '../../flags.js';
import { splitParts, asParts, hasAnswer } from '../../parts.js';
import { handInOnPaper } from './home.js';

export default async function takeTest(root, { params }) {
  const id = params.id;
  const paper = await rpc('get_attempt_paper', { p_attempt: id });
  if (paper.attempt.status !== 'in_progress') { location.replace(`#/me/attempts/${id}`); return; }

  const key = `attempt-${id}`;
  let local = {};
  try { local = JSON.parse(localStorage.getItem(key) || '{}'); } catch (_) { /* ignore */ }
  const answers = { ...(paper.attempt.answers || {}), ...local };
  const qs = paper.questions;
  const written = (qq) => qq.type !== 'mcq';
  qs.filter(written).forEach((qq) => { if (answers[qq.id]) answers[qq.id] = asParts(answers[qq.id], splitParts(qq)); });
  // Empty answers: a multiple choice question, or one part of a written one.
  const empties = (qq) => (written(qq) ? splitParts(qq).filter((p) => !hasAnswer(answers[qq.id]?.[p.key])).length : Number(!answers[qq.id]));
  let current = 0;
  let dirty = false;
  let submitting = false;

  const saveState = h('span', { class: 'muted small' }, 'Saved');
  const timer = h('span', { class: 'timer' });
  const nav = h('div', { class: 'q-nav' });
  const stage = h('div', { class: 'stage' });

  function drawNav() {
    clear(nav).append(qs.map((qq, i) => h('button', {
      class: `q-dot ${!empties(qq) ? 'done' : hasAnswer(answers[qq.id]) ? 'part' : ''} ${i === current ? 'current' : ''}`,
      onclick: () => { current = i; draw(); }, 'aria-label': `Question ${i + 1}`,
    }, String(i + 1))));
  }
  function draw() {
    const qq = qs[current];
    clear(stage).append(
      renderQuestion(qq, {
        number: current + 1, answer: answers[qq.id] || (written(qq) ? {} : ''), seed: paper.test.shuffle_choices === false ? null : id,
        flag: flagButton(qq, { place: 'test', label: `${paper.test.title} · Q${current + 1}`, attemptId: id }),
        onPick: (label) => { answers[qq.id] = label; changed(); draw(); },
        onPart: written(qq) ? (part, text) => {
          const mine = { ...answers[qq.id], [part]: text }; if (!text.trim()) delete mine[part];
          if (Object.keys(mine).length) answers[qq.id] = mine; else delete answers[qq.id];
          changed(); drawNav();
        } : null,
      }),
      h('div', { class: 'actions split' },
        h('button', { class: 'btn ghost', disabled: current === 0 || null, onclick: () => { current--; draw(); } }, '‹ Previous'),
        current < qs.length - 1
          ? h('button', { class: 'btn', onclick: () => { current++; draw(); } }, 'Next ›')
          : h('button', { class: 'btn', onclick: () => submit(false) }, 'Finish & submit')));
    drawNav();
  }

  function changed() {
    dirty = true;
    saveState.textContent = 'Saving…';
    localStorage.setItem(key, JSON.stringify(answers));
    clearTimeout(changed.t);
    changed.t = setTimeout(save, 1500);
  }
  async function save() {
    if (!dirty || submitting) return;
    dirty = false;
    try { await rpc('save_attempt_answers', { p_attempt: id, p_answers: answers }); saveState.textContent = 'Saved'; } catch (e) {
      // The server refuses changes once time is up or the attempt is closed: stop retrying.
      if (/time is up|attempt is closed|too long/i.test(e?.message || '')) { saveState.textContent = e.message; return; }
      dirty = true; saveState.textContent = 'Not saved (offline?) — will retry';
      setTimeout(save, 5000);
      console.warn(e);
    }
  }

  async function submit(auto) {
    if (submitting) return;
    if (!auto) {
      const blank = qs.reduce((n, qq) => n + empties(qq), 0);
      if (!(await confirmBox(blank ? `${blank} answer${blank === 1 ? ' is' : 's are'} still empty. Submit anyway?` : 'Submit your answers? You cannot change them afterwards.', { okText: 'Submit' }))) return;
    }
    submitting = true;
    try {
      const res = await rpc('submit_attempt', { p_attempt: id, p_answers: answers });
      localStorage.removeItem(key);
      clearInterval(tick);
      toast(res.score !== null && res.score !== undefined && !res.needs_marking ? `Submitted. Score: ${res.score}/${res.max_score}`
        : res.needs_marking ? 'Submitted. Your teacher will mark the written answers.' : 'Submitted. Your report will appear when your teacher releases it.');
      location.replace(`#/me/attempts/${id}`);
    } catch (e) { submitting = false; errorToast(e); }
  }

  const deadline = paper.attempt.deadline && paper.attempt.deadline !== 'infinity' ? new Date(paper.attempt.deadline).getTime() : null;
  const tick = setInterval(() => {
    if (!document.body.contains(stage)) { clearInterval(tick); save(); return; }
    if (!deadline) return;
    const left = Math.max(0, deadline - Date.now());
    const m = Math.floor(left / 60000); const s = Math.floor((left % 60000) / 1000);
    timer.textContent = `⏱ ${m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s).padStart(2, '0')}`}`;
    timer.classList.toggle('low', left < 120000);
    if (left === 0) { toast('Time is up. Submitting your answers.', 'warn'); submit(true); }
  }, 1000);

  add(root, 
    h('div', { class: 'test-head' },
      h('div', h('h1', paper.test.title), paper.test.description ? h('p', { class: 'muted' }, paper.test.description) : null),
      h('div', { class: 'test-head-side' }, timer, saveState, h('button', { class: 'btn', onclick: () => submit(false) }, 'Submit'))),
    nav, stage,
    h('p', { class: 'muted small' }, 'Your answers save automatically. You can leave and come back before the deadline.'),
    paper.test.answer_mode === 'either' ? h('p', { class: 'small' }, 'Did you do this test on paper? ', h('button', { class: 'link', onclick: () => handInOnPaper(paper.attempt.assignment_id, paper.test.title, () => { submitting = true; clearInterval(tick); localStorage.removeItem(key); }) }, 'I handed it in on paper')) : null);
  if (!qs.length) { clear(stage).append(h('div', { class: 'empty' }, 'This test has no questions yet. Please tell your teacher.')); return; }
  draw();
}
