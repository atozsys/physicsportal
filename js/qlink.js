// Every past paper question has its own address:
//   #/practice?paper=9702/12/M/J/25        the whole paper
//   #/practice?paper=9702/12/M/J/25&q=7    question 7 of it
// It opens for visitors and for anyone who is logged in.
import { h, toast } from './ui.js';

// Cambridge sometimes gives the same paper two numbers. The bank keeps it once,
// under the lower number; a link with the other number opens that one.
const SAME = {
  'M/J/22': { 43: 41, 53: 51 }, 'M/J/23': { 43: 41, 53: 51 }, 'M/J/24': { 43: 41, 53: 51 },
  'O/N/22': { 43: 41, 53: 51 }, 'O/N/23': { 43: 41, 53: 51 }, 'O/N/24': { 43: 41, 53: 51 },
  'M/J/25': { 37: 33, 38: 34, 43: 41, 53: 51 }, 'O/N/25': { 13: 11, 23: 21, 37: 35, 38: 36, 43: 41, 53: 51 },
};
export function paperCode(code) {
  const m = String(code || '').match(/^9702\/(\d\d)\/(.+)$/);
  const low = m && SAME[m[2]]?.[m[1]];
  return low ? `9702/${low}/${m[2]}` : code;
}

export const questionHash = (paper, n) => `#/practice?paper=${paper}${n ? `&q=${n}` : ''}`;
export const questionUrl = (paper, n) => `${location.origin}${location.pathname}${questionHash(paper, n)}`;

// Small button that copies the address of one question.
export function linkButton(paper, n) {
  if (!paper || !n) return null;
  return h('button', { type: 'button', class: 'linkish', title: 'Copy the link to this question', onclick: async () => {
    const url = questionUrl(paper, n);
    try { await navigator.clipboard.writeText(url); toast(`Link to question ${n} copied`); } catch { window.prompt('Copy this link', url); }
  } }, '🔗 Link');
}

// Keep the address bar on the question that is open, without reloading the page.
export function showAddress(paper, n) {
  const base = location.hash.split('?')[0];
  const next = paper ? `${base}?paper=${paper}${n ? `&q=${n}` : ''}` : base;
  if (location.hash !== next) history.replaceState(null, '', next);
}

// Where to start in a list that was opened by a link.
export function startAt(list, n) {
  if (!n) return 0;
  const k = list.findIndex((x) => String(x.question_number) === String(n));
  if (k < 0) toast(`Question ${n} is not open right now. Here is the rest of the paper.`, 'err');
  return Math.max(0, k);
}
