// Kinds of question (multiple choice, theory, practical skills) and topics that are
// no longer in the syllabus (SQL 0029 and 0030). Before those files are run the
// catalog has no `practical` / `old` counts, and everything here stays hidden.
import { h } from './ui.js';

export const KIND_LABEL = { mcq: 'MCQ', structured: 'Structured', practical: 'Practical skills' };
const KEY = 'pp-old-topics';   // one choice for practice, quizzes, games and the paper maker
let on = null;
export function oldOn() { if (on === null) { try { on = localStorage.getItem(KEY) === '1'; } catch { on = false; } } return on; }
function setOld(v) { on = v; try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* private mode */ } }

// Adds the out-of-syllabus questions to the topic counts when the learner wants them.
export function withOld(cat) {
  cat.base ||= cat.chapters || [];
  cat.chapters = cat.base.map((c) => {
    if (!c.old || !oldOn()) return c;
    const x = { ...c }; for (const k of Object.keys(c.old)) x[k] = (c[k] || 0) + c.old[k]; return x;
  });
  return cat;
}
// p_old for the database functions; left out until SQL 0030 is there.
export const oldArg = (cat) => (oldOn() && cat.base?.some((c) => c.old) ? { p_old: true } : {});
export const hasPractical = (cat) => [...(cat.base || cat.chapters || []), ...(cat.papers || [])].some((c) => c.practical || c.old?.practical);

// Tick box "Include topics no longer in the syllabus". Nothing when there are none.
export function oldTick(n, redraw) {
  if (!n) return null;
  return h('label', { class: 'check old-tick', title: 'For example logic gates, latent heat, thermocouples, barometers. Cambridge took them out from the 2023 exams. Full past papers always keep every question.' },
    h('input', { type: 'checkbox', checked: oldOn(), onchange: (e) => { setOld(e.target.checked); redraw(); } }),
    `Include out-of-syllabus questions (${n})`);
}
export const oldCount = (cat, kind) => (cat.base || []).reduce((t, c) => t + (kind === 'mix' ? (c.old?.mcq || 0) + (c.old?.written || 0) + (c.old?.practical || 0) : c.old?.[kind] || 0), 0);
export function oldBadge(q) {
  const t = q.off || q.off_syllabus;
  return t ? h('span', { class: 'badge warn', title: `${t}: no longer in the current syllabus` }, 'Out of syllabus') : null;
}
