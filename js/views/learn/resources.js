// "Student Resources": a cheat sheet (small print, three columns, diagrams) of formulas,
// definitions, laws, key points and points of confusion for a course. The learner ticks what to keep, then prints it or saves it as a PDF.
// The words are in content/book/*.txt: one line = one entry (F, D, L, I or C), G = a diagram for the entry above, ## = a chapter.
import { h, add, clear, toast, pageHead, select } from '../../ui.js';
import { sb, q } from '../../supa.js';
import { paths } from '../../course/data.js';
import { renderMath } from '../../course/content.js';
import { printDocs } from '../../report.js';
import { PORTAL_NAME } from '../../config.js';
import { fig } from './book-figs.js';

const PARTS = [
  ['F', '🧮', 'Formulas'], ['D', '📖', 'Definitions'], ['L', '⚖️', 'Laws, principles and theorems'],
  ['I', '⭐', 'Important points'], ['C', '⚠️', 'Points of confusion'],
];
const BOOKS = { igcse1: 'igcse1', igcse2: 'igcse2', as: 'as', a2: 'a2' };   // class level -> file
const BASE = new URL('../../../content/book/', import.meta.url);

async function loadBook(id) {
  const r = await fetch(new URL(`${BOOKS[id]}.txt`, BASE), { cache: 'no-cache' });
  if (!r.ok) throw new Error('The book could not load. Check your internet and try again.');
  const book = { id, title: '', chapters: [] };
  for (const line of (await r.text()).split('\n')) {
    if (line.startsWith('## ')) book.chapters.push({ key: `${id}:${book.chapters.length}`, title: line.slice(3).trim(), items: [] });
    else if (line.startsWith('# ')) book.title = line.slice(2).trim();
    else if (line.startsWith('G ')) { const x = book.chapters.at(-1).items.at(-1); x.figs = [...(x.figs || []), line.slice(2).trim()]; }
    else if (/^[FDLIC] /.test(line)) {
      const [a, b = '', c = ''] = line.slice(2).split(' | ').map((x) => x.replace(/\s*\|$/, '').trim());
      book.chapters.at(-1).items.push({ kind: line[0], a, b, c });
    }
  }
  return book;
}

// Which books belong to a course: look at the chapter numbers first ("1.2 Motion", "13 Gravitational fields"), then at its classes.
function booksFor(course, chapters, all) {
  const num = (t) => String(t).match(/^\s*(\d+(?:\.\d+)?)\b/)?.[1];
  const alevel = (course.levels || []).some((l) => l === 'as' || l === 'a2');
  const mine = new Set(chapters.map((c) => num(c.title)).filter(Boolean));
  const fit = all.filter((b) => (b.id === 'as' || b.id === 'a2') === alevel && b.chapters.filter((c) => mine.has(num(c.title))).length >= 2);
  return fit.length ? fit : all.filter((b) => (course.levels || []).includes(b.id));
}

// "Table: a heading with…" -> the words before the colon are bold, so the eye finds them fast
const lead = (t) => { const m = t.match(/^([^:.\\(]{2,42}): (?=\S)/); return m ? [h('b', `${m[1]}:`), ` ${t.slice(m[0].length)}`] : t; };
const entry = (x, figs) => h('div', { class: `bk-e bk-e${x.kind}` },
  x.kind === 'F' ? [h('div', { class: 'bk-f' }, h('span', { class: 'bk-fn' }, x.a), h('span', { class: 'bk-fx' }, `\\(\\displaystyle ${x.b}\\)`)), x.c ? h('div', { class: 'bk-note' }, x.c) : null]
    : x.kind === 'D' || x.kind === 'L' ? [h('b', `${x.a}: `), x.b] : lead(x.a),
  figs ? (x.figs || []).map((k) => h('div', { class: 'bk-fig', html: fig(k) })) : null);

function bookPages(title, chapters, f) {
  const parts = PARTS.filter(([k]) => f.parts.includes(k));
  const has = (list, k) => list.filter((x) => x.kind === k);
  const block = (k, items, head) => h('section', { class: `bk-part bk-${k}` }, h('h3', head), items.map((x) => entry(x, f.figs)));
  const sections = f.by === 'part'
    ? parts.map(([k, icon, label]) => ({ title: `${icon} ${label}`, body: chapters.filter((c) => has(c.items, k).length).map((c) => block(k, has(c.items, k), c.title)) }))
    : chapters.map((c) => ({ title: c.title, body: parts.filter(([k]) => has(c.items, k).length).map(([k, , label]) => block(k, has(c.items, k), label)) }));
  const el = h('article', { class: 'bk' },
    h('header', { class: 'bk-top' }, h('h1', title), h('p', `${PORTAL_NAME} · Student Resources`), h('div', { class: 'bk-name' }, 'Name')),
    sections.filter((s) => s.body.length).map((s) => h('section', { class: 'bk-ch' }, h('h2', s.title), h('div', { class: 'bk-cols' }, s.body))));
  renderMath(el);
  return el;
}

export default async function resources(root, { params, session }) {
  const P = paths(session);
  const [course, chapterRows, all] = await Promise.all([
    q(sb.from('courses').select('id, title, levels').eq('id', params.id).maybeSingle()),
    q(sb.from('course_chapters').select('title').eq('course_id', params.id)),
    Promise.all(Object.keys(BOOKS).map(loadBook)),
  ]);
  if (!course) throw new Error('Course not found, or it is not open to you yet.');
  const books = booksFor(course, chapterRows, all);
  const back = h('a', { href: P.course(course.id), class: 'back-link' }, `← ${course.title}`);
  if (!books.length) {
    add(root, back, pageHead('Student Resources'), h('div', { class: 'card empty-state' }, h('p', { class: 'muted' }, 'There is no resource book for this course yet.')));
    return;
  }
  const chapters = books.flatMap((b) => b.chapters);
  const KEY = `pp-book:${books.map((b) => b.id).join('+')}`;
  const f = { parts: PARTS.map(([k]) => k), off: [], by: 'chapter', figs: true };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (Array.isArray(s.parts)) f.parts = s.parts; if (Array.isArray(s.off)) f.off = s.off; if (s.by === 'part') f.by = 'part'; if (s.figs === false) f.figs = false;
  } catch { /* private mode */ }
  const chosen = () => chapters.filter((c) => !f.off.includes(c.key));
  const count = (k) => chosen().reduce((n, c) => n + c.items.filter((x) => x.kind === k).length, 0);

  const view = h('div', { class: 'bk-view' }); const nums = {}; const info = h('p', { class: 'muted small', role: 'status' });
  const ready = () => f.parts.some((k) => count(k));
  const save = h('button', { type: 'button', class: 'btn block', onclick: () => {
    if (ready()) printDocs(`${course.title} - Student Resources`, [bookPages(course.title, chosen(), f)]);
    else toast('Tick at least one part and one chapter.', 'warn');
  } }, '⤓ Download PDF');
  function draw() {
    try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* private mode */ }
    PARTS.forEach(([k]) => { nums[k].textContent = count(k); });
    const n = f.parts.reduce((t, k) => t + count(k), 0);
    info.textContent = `${n} entries from ${chosen().length} chapter${chosen().length === 1 ? '' : 's'}. In the print window choose “Save as PDF”, or print it.`;
    clear(view).append(ready() ? bookPages(course.title, chosen(), f) : h('div', { class: 'empty-state' }, h('p', { class: 'muted' }, 'Tick at least one part and one chapter to see your cheat sheet.')));
  }
  const chapterTicks = chapters.map((c) => h('input', { type: 'checkbox', checked: !f.off.includes(c.key), onchange: (e) => { f.off = e.target.checked ? f.off.filter((x) => x !== c.key) : [...f.off, c.key]; draw(); } }));
  const setAll = (on) => { f.off = on ? [] : chapters.map((c) => c.key); chapterTicks.forEach((t) => { t.checked = on; }); draw(); };

  add(root, back,
    pageHead('Student Resources', 'Your own cheat sheet for this course. Tick what you need, then download it as a PDF or print it.'),
    h('div', { class: 'bk-layout' },
      h('aside', { class: 'card bk-side' },
        h('h2', { class: 'card-title' }, 'What goes in'),
        PARTS.map(([k, icon, label]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.parts.includes(k), onchange: (e) => { f.parts = e.target.checked ? [...f.parts, k] : f.parts.filter((x) => x !== k); draw(); } }),
          h('span', `${icon} ${label} `, nums[k] = h('small', { class: 'muted' })))),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.figs, onchange: (e) => { f.figs = e.target.checked; draw(); } }), h('span', '📐 Diagrams')),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Order'),
          select([{ value: 'chapter', label: 'Chapter by chapter' }, { value: 'part', label: 'All formulas, then all definitions…' }], f.by, { onchange: (e) => { f.by = e.target.value; draw(); } })),
        h('details', { class: 'bk-chs' }, h('summary', 'Choose chapters'),
          h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'linkish', onclick: () => setAll(true) }, 'All'), h('button', { type: 'button', class: 'linkish', onclick: () => setAll(false) }, 'None')),
          chapters.map((c, i) => h('label', { class: 'check' }, chapterTicks[i], h('span', c.title)))),
        save, info),
      view));
  draw();
}
