// Written questions, part by part. The marks in the text, [2] at the end of a line,
// close a part: "(b)(i) Calculate the work done. [2]" is the part "(b)(i)", 2 marks.
//
// attempts.answers  = {question_id: "B"} (multiple choice) or {question_id: {"(b)(i)": "text"}}
// attempts.marking  = {question_id: {parts: {"(b)(i)": 1}, notes: {"(b)(i)": "text"}}}   (SQL 0025)
import { h } from './ui.js';
import { renderRich, tokens } from './render.js';

export const ANSWER_MODES = [
  { value: 'online', label: 'Online, on this portal' },
  { value: 'either', label: 'Online or on paper (the student chooses)' },
  { value: 'paper', label: 'On paper only (you enter the marks)' },
];

// -> [{ key, marks, text, images }]. Always at least one part.
export function splitParts(q) {
  const s = String(q.stem ?? ''); const imgs = Array.isArray(q.images) ? q.images : [];
  const toks = tokens(s); const figs = imgs.filter((i) => i.placeholder === '{{figure}}'); const others = imgs.filter((i) => i.placeholder !== '{{figure}}');
  const ends = [...s.matchAll(/\[(\d{1,2})\][ \t]*(?=\n|$)/g)].filter((m) => !toks.some((t) => m.index > t.start && m.index < t.end));
  if (!ends.length) return [{ key: 'all', marks: Number(q.marks) || 0, text: s, images: imgs }];
  let from = 0; let fig = 0; let a = ''; let b = ''; const used = {};
  const out = ends.map((m, i) => {
    const stop = i === ends.length - 1 ? s.length : m.index + m[0].length;
    const text = s.slice(from, stop); from = stop;
    for (const line of text.split('\n')) {
      let r = line.trim(); let x;
      if ((x = r.match(/^\(([a-h])\)\s*/))) { a = `(${x[1]})`; b = ''; r = r.slice(x[0].length); }
      if ((x = r.match(/^\((x|ix|iv|v?i{1,3}|v)\)\s*/))) b = `(${x[1]})`;
    }
    const name = a + b || 'all'; used[name] = (used[name] || 0) + 1;
    const n = tokens(text).filter((t) => t.body === 'figure').length;
    const images = [...others, ...figs.slice(fig, fig + n)]; fig += n;
    return { key: used[name] > 1 ? `${name} #${used[name]}` : name, marks: Number(m[1]), text, images };
  });
  if (!fig) out[0].images = imgs;   // pictures the text does not place: with the first part
  return out;
}
export const partName = (key) => (key === 'all' ? 'the question' : `part ${key}`);
// False when the test gives the question another total than its parts add up to.
export const partsAddUp = (q, parts = splitParts(q)) => Math.abs(parts.reduce((t, p) => t + p.marks, 0) - Number(q.marks)) < 0.01;

const filled = (v) => v !== undefined && v !== null && String(v).trim() !== '';
export const hasAnswer = (v) => (v && typeof v === 'object' ? Object.values(v).some(filled) : filled(v));
// Answers typed before 0025 were one text for the whole question.
export const asParts = (v, parts) => (v && typeof v === 'object' ? { ...v } : filled(v) ? { [parts[0].key]: String(v) } : {});

// The question with something after each part.
// opts: {answer, onPart(key, text), marking: {parts, notes}, partTools(part) -> Node}
export function partBlocks(q, opts) {
  const parts = splitParts(q); const old = filled(opts.answer) && typeof opts.answer !== 'object' ? String(opts.answer) : '';
  const answers = old ? {} : opts.answer || {}; const known = new Set(parts.map((p) => p.key));
  const given = (label, text) => h('div', { class: 'student-answer' }, h('div', { class: 'muted small' }, label), h('div', { class: 'pre' }, text || '(no answer)'));
  return h('div', { class: 'q-parts' }, parts.map((p, i) => {
    const box = h('div', { class: 'q-part' }, renderRich(p.text, p.images, { placeLeftovers: i === 0 }));
    const to = p.key === 'all' ? '' : ` to ${p.key}`;
    if (opts.onPart) {
      const ta = h('textarea', { class: 'answer-box', rows: Math.min(12, Math.max(2, p.marks + 1)), 'aria-label': `Your answer${to}`, placeholder: `Your answer${to}. Show your working.` });
      ta.value = answers[p.key] || '';
      ta.addEventListener('input', () => opts.onPart(p.key, ta.value));
      box.append(ta);
    } else if (opts.answer !== undefined && !old) box.append(given(`Answer${to}`, answers[p.key]));
    const got = opts.marking?.parts?.[p.key]; const note = opts.marking?.notes?.[p.key];
    if (got !== undefined || note) {
      box.append(h('div', { class: 'part-mark' }, got !== undefined ? h('b', { class: Number(got) >= p.marks ? 'good' : Number(got) > 0 ? 'warn' : 'bad' }, `${got} / ${p.marks}`) : null, note ? h('span', { class: 'pre' }, `💬 ${note}`) : null));
    }
    if (opts.partTools) box.append(opts.partTools(p));
    return box;
  }),
  old && !opts.onPart ? given('Answer given', old) : null,
  // The question was changed after the student answered: never lose their text.
  opts.onPart ? null : Object.entries(answers).filter(([k, v]) => !known.has(k) && filled(v)).map(([k, v]) => given(`Answer to ${k} (this part is no longer in the question)`, v)));
}
