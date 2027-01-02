import { sb, q } from '../../supa.js';
import {
  h, clear, card, pageHead, modal, field, select, formData, toast, errorToast, confirmBox,
  levelLabel, levelOptions, debounce, badge, DIFFICULTY, add } from '../../ui.js';
import { renderQuestion } from '../../render.js';
import { loadLookups, questionEditor, chapterLabel } from './questions.js';
import { paperCode, linkButton, questionUrl } from '../../qlink.js';

const SESSIONS = { 'Feb/Mar': 'fm', 'May/June': 'mj', 'Oct/Nov': 'on', School: 'sc' };   // name -> colour class (css/paper.css)
const SYLLABUS = { '0625': 'IGCSE 0625', '9702': 'AS & A Level 9702' };
const KINDS = { '0625': { 1: 'Multiple choice', 2: 'Multiple choice', 3: 'Theory', 4: 'Theory', 5: 'Practical test', 6: 'Alternative to practical' }, 9702: { 1: 'Multiple choice', 2: 'Theory', 3: 'Advanced practical skills', 4: 'Theory', 5: 'Planning, analysis and evaluation' } };
const kindOf = (p) => (p.session === 'School' ? 'School' : KINDS[p.syllabus_code]?.[String(p.paper_number || p.variant || '')[0]] || 'Other');
// The page opens on a choice of class; each class shows only its own papers.
const CLASSES = {
  igcse: { icon: '🧲', name: 'IGCSE', line: 'Cambridge IGCSE Physics 0625', syl: '0625', levels: ['igcse1', 'igcse2'] },
  alevel: { icon: '🚀', name: 'AS & A Level', line: 'Cambridge AS & A Level Physics 9702', syl: '9702', levels: ['as', 'a2'] },
  other: { icon: '📁', name: 'Other papers', line: 'Papers with no syllabus or level yet', levels: [] },
};
const classOf = (p) => Object.keys(CLASSES).find((k) => CLASSES[k].syl && String(p.syllabus_code || p.code || '').startsWith(CLASSES[k].syl))
  || Object.keys(CLASSES).find((k) => CLASSES[k].levels.includes(p.level)) || 'other';
const yearOf = (p) => (p.year ? String(p.year) : 'Other');
const order = (s) => { const i = Object.keys(SESSIONS).indexOf(s); return i < 0 ? 9 : i; };
// 42 = paper 4, variant 2. Some rows hold the variant as "42", some as "2".
const paperNo = (p) => { const v = String(p.variant || ''); const n = String(p.paper_number || ''); return v.length > 1 || !n ? v : n + v; };
const f = { cls: '', year: '', session: '', kind: '', syl: '' };   // stays while the portal is open

export default async function papers(root, { session, query }) {
  const cls = CLASSES[query?.get('class')] ? query.get('class') : '';
  if (cls !== f.cls) Object.assign(f, { cls, year: '', session: '', kind: '', syl: '' });
  const admin = session.profile.role === 'admin';
  let look = await loadLookups();
  let all = [];    // every paper
  let rows = [];   // the papers of the chosen class
  let counts = {};
  const listBox = h('div'); const filterBox = h('div', { class: 'yp-filters' }); const sum = h('div', { class: 'yp-sum' });
  let text = '';
  const search = h('input', { type: 'search', placeholder: `Search, e.g. ${CLASSES[cls]?.syl || '0625'}/42 or 2026`, 'aria-label': 'Search papers', oninput: debounce((e) => { text = e.target.value; draw(); }) });

  async function load() {
    look = await loadLookups();
    all = await q(sb.from('papers').select('*, questions(count)').order('year', { ascending: false, nullsFirst: false }).order('code'));
    counts = {};
    for (const r of all) counts[r.id] = r.questions?.[0]?.count || 0;
    rows = all.filter((p) => classOf(p) === cls);
    if (cls) draw(); else drawClasses();
  }

  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const qn = (list) => list.reduce((t, p) => t + (counts[p.id] || 0), 0);
  function drawClasses() {
    clear(classBox).append(...Object.entries(CLASSES).map(([k, c]) => {
      const of = all.filter((p) => classOf(p) === k);
      if (k === 'other' && !of.length) return null;
      const years = [...new Set(of.map((p) => p.year).filter(Boolean))].sort((x, y) => x - y);
      return h('a', { class: `yp-class ${k}`, href: `#/staff/papers?class=${k}` },
        h('span', { class: 'yp-class-icon', 'aria-hidden': 'true' }, c.icon),
        h('strong', c.name), h('span', { class: 'muted' }, c.line),
        h('span', { class: 'yp-n' }, `${plural(of.length, 'paper')} · ${plural(qn(of), 'question')}`),
        years.length ? h('small', { class: 'muted' }, years.length > 1 ? `${years[0]} to ${years.at(-1)}` : String(years[0])) : null);
    }).filter(Boolean));
  }
  function sticker(p) {
    const n = counts[p.id] || 0; const no = paperNo(p);
    return h('button', { type: 'button', class: `yp-sticker ${SESSIONS[p.session] || 'none'} ${n ? '' : 'empty-paper'}`, title: p.title || p.code, onclick: () => openPaper(p) },
      h('span', { class: 'yp-top' }, h('b', no || '📄'), h('span', p.session || 'Paper')),
      h('span', { class: 'yp-body' }, h('strong', p.paper_number ? `Paper ${p.paper_number}${kindOf(p) === 'Other' ? '' : ` · ${kindOf(p)}`}` : p.title || p.code),
        h('small', p.code), h('span', { class: 'yp-n' }, n ? plural(n, 'question') : 'No questions yet', p.total_marks ? ` · ${plural(Number(p.total_marks), 'mark')}` : '')));
  }
  function draw() {
    const lc = text.trim().toLowerCase();
    const uniq = (fn) => [...new Set(rows.map(fn))].filter(Boolean);
    // A filter saved from last time may no longer exist.
    if (f.year && !rows.some((p) => yearOf(p) === f.year)) f.year = '';
    if (f.session && !rows.some((p) => p.session === f.session)) f.session = '';
    if (f.kind && !rows.some((p) => kindOf(p) === f.kind)) f.kind = '';
    if (f.syl && !rows.some((p) => p.syllabus_code === f.syl)) f.syl = '';
    const ok = (p, skip) => (!lc || `${p.code} ${p.title} ${p.year} ${p.session} ${levelLabel(p.level)}`.toLowerCase().includes(lc))
      && (skip === 'year' || !f.year || yearOf(p) === f.year) && (skip === 'session' || !f.session || p.session === f.session)
      && (skip === 'kind' || !f.kind || kindOf(p) === f.kind) && (skip === 'syl' || !f.syl || p.syllabus_code === f.syl);
    const pick = (k, v) => () => { f[k] = f[k] === v ? '' : v; draw(); };
    const chips = (k, label, values, name = (v) => v) => (values.length < 2 ? null : h('div', { class: 'yp-row' }, h('span', { class: 'muted small' }, label), h('div', { class: 'px-chips' },
      values.map((v) => h('button', { type: 'button', class: `px-chip ${f[k] === v ? 'on' : ''}`, 'aria-pressed': String(f[k] === v), onclick: pick(k, v) }, `${name(v)} (${rows.filter((p) => ok(p, k) && (k === 'kind' ? kindOf(p) : k === 'syl' ? p.syllabus_code : p[k]) === v).length})`)))));
    const years = uniq(yearOf).sort((x, y) => (y === 'Other') * -1 + (x === 'Other') || Number(y) - Number(x));
    const list = rows.filter((p) => ok(p));
    clear(filterBox).append(...[
      h('div', { class: 'yp-years', role: 'group', 'aria-label': 'Year' }, years.map((y) => { const of = rows.filter((p) => ok(p, 'year') && yearOf(p) === y); return h('button', { type: 'button', class: `yp-year ${f.year === y ? 'on' : ''} ${of.length ? '' : 'dim'}`, 'aria-pressed': String(f.year === y), onclick: pick('year', y) }, h('b', y), h('small', plural(of.length, 'paper'))); })),
      chips('kind', 'Type', uniq(kindOf).sort()), chips('session', 'Session', Object.keys(SESSIONS).filter((s) => rows.some((p) => p.session === s))), chips('syl', 'Syllabus', uniq((p) => p.syllabus_code).sort(), (s) => SYLLABUS[s] || s)].filter(Boolean));
    clear(sum).append(h('strong', plural(list.length, 'paper')), ` · ${plural(qn(list), 'question')}`,
      f.year || f.session || f.kind || f.syl || lc ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => { Object.assign(f, { year: '', session: '', kind: '', syl: '' }); text = ''; search.value = ''; draw(); } }, '✕ Clear filters') : '');
    clear(listBox).append(...(list.length ? years.filter((y) => list.some((p) => yearOf(p) === y)).map((y) => {
      const of = list.filter((p) => yearOf(p) === y).sort((x, z) => order(x.session) - order(z.session) || paperNo(x).localeCompare(paperNo(z)) || x.code.localeCompare(z.code));
      return h('section', { class: 'yp-group' }, h('h2', h('span', y), h('small', `${plural(of.length, 'paper')} · ${plural(qn(of), 'question')}`)), h('div', { class: 'yp-grid' }, of.map(sticker)));
    }) : [h('div', { class: 'empty' }, rows.length ? 'No paper matches these filters.' : 'No papers yet. Import the bank or add a paper.')]));
  }

  function editPaper(p = null) {
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(form);
      const row = {
        code: d.code.trim(), title: d.title.trim(), syllabus_code: d.syllabus_code || null, paper_number: d.paper_number || null,
        variant: d.variant || null, year: d.year ? Number(d.year) : null, session: d.session || null, level: d.level || null,
        total_marks: d.total_marks ? Number(d.total_marks) : null, notes: d.notes || null,
      };
      try {
        if (p) await q(sb.from('papers').update(row).eq('id', p.id)); else await q(sb.from('papers').insert(row));
        toast('Saved'); m.close(); load();
      } catch (err) { errorToast(err); }
    } },
    h('div', { class: 'grid-2' },
      field('Code', h('input', { name: 'code', required: true, value: p?.code || '', placeholder: 'e.g. 0625/21/M/J/25 or “Sec3 Unit Test 1”' })),
      field('Title', h('input', { name: 'title', value: p?.title || '' }))),
    h('div', { class: 'grid-3' },
      field('Syllabus', h('input', { name: 'syllabus_code', value: p ? p.syllabus_code || '' : CLASSES[cls]?.syl || '', placeholder: '0625 / 9702' })),
      field('Paper no.', h('input', { name: 'paper_number', value: p?.paper_number || '' })),
      field('Variant', h('input', { name: 'variant', value: p?.variant || '' }))),
    h('div', { class: 'grid-3' },
      field('Year', h('input', { name: 'year', type: 'number', value: p?.year ?? '' })),
      field('Session', select(['', 'Feb/Mar', 'May/June', 'Oct/Nov', 'School'], p?.session || '', { name: 'session' })),
      field('Level', select(levelOptions(), p?.level || '', { name: 'level' }))),
    field('Total marks', h('input', { name: 'total_marks', type: 'number', value: p?.total_marks ?? '' })),
    field('Notes', h('textarea', { name: 'notes', rows: 2, value: p?.notes || '' })),
    h('div', { class: 'actions split' },
      p ? h('button', { class: 'btn ghost danger-text', type: 'button', onclick: () => delPaper(p) }, 'Delete paper') : h('span'),
      h('button', { class: 'btn', type: 'submit' }, p ? 'Save' : 'Create paper')));
    const m = modal(p ? `Edit ${p.code}` : 'New paper', form, { wide: true });
  }

  async function delPaper(p) {
    if (!(await confirmBox(`Delete paper ${p.code}? Its questions stay in the bank, unlinked from the paper.`, { danger: true, okText: 'Delete' }))) return;
    try { await q(sb.from('papers').delete().eq('id', p.id)); toast('Deleted'); document.querySelector('.modal-back')?.remove(); load(); } catch (e) { errorToast(e); }
  }

  async function openPaper(p, at) {
    const body = h('div', { class: 'stack' }, h('div', { class: 'loading' }, 'Loading…'));
    const m = modal(p.code, body, { wide: true });
    const refill = async () => {
      const qs = await q(sb.from('questions').select('*').eq('paper_id', p.id).order('question_number'));
      clear(body).append(
        h('p', { class: 'muted' }, [p.title, p.session, p.year, levelLabel(p.level)].filter((x) => x && x !== '—').join(' · ')),
        h('div', { class: 'actions' },
          qs.length ? h('a', { class: 'btn ghost', href: `#/worksheet?past=${p.id}`, onclick: () => m.close(), title: 'Open these questions in the paper maker' }, '🖨 Print or give online') : null,
          admin ? h('button', { class: 'btn ghost', onclick: () => { m.close(); editPaper(p); } }, 'Edit paper details') : null,
          admin ? h('button', { class: 'btn', onclick: () => questionEditor(null, look, refill, p.id) }, '+ Add question to this paper') : null),
        h('p', { class: 'muted small' }, 'Address: ', h('a', { href: questionUrl(p.code), target: '_blank' }, questionUrl(p.code))),
        qs.length ? qs.map((qq) => h('div', { class: 'paper-q', 'data-q': qq.question_number },
          h('div', { class: 'q-row-meta' }, badge(qq.chapter_code ? chapterLabel(look, qq.chapter_code) : '—'), qq.difficulty ? badge(DIFFICULTY[qq.difficulty]) : null, qq.is_active ? null : badge('Hidden', 'bad'), linkButton(p.code, qq.question_number),
            admin ? h('button', { class: 'btn ghost small', onclick: () => questionEditor(qq, look, refill) }, 'Edit') : null),
          renderQuestion(qq, { number: qq.question_number, showKey: true }))) : h('div', { class: 'empty' }, 'No questions in this paper yet.'));
      if (at) { body.querySelector(`[data-q="${CSS.escape(String(at))}"]`)?.scrollIntoView({ block: 'start' }); at = null; }
    };
    refill().catch(errorToast);
  }

  const classBox = h('div', { class: 'yp-classes' });
  if (!cls) {
    add(root,
      pageHead('Past papers', 'Choose a class to see its papers.', admin ? h('button', { class: 'btn', onclick: () => editPaper() }, '+ New paper') : null),
      classBox);
    await load();
    return;
  }
  const tabs = h('nav', { class: 'yp-tabs px-chips', 'aria-label': 'Class' },
    h('a', { class: 'px-chip', href: '#/staff/papers' }, '← All classes'),
    ['igcse', 'alevel'].map((k) => h('a', { class: `px-chip ${k === cls ? 'on' : ''}`, 'aria-current': k === cls ? 'page' : null, href: `#/staff/papers?class=${k}` }, CLASSES[k].name)));
  add(root, 
    pageHead(`Past papers: ${CLASSES[cls].name}`, admin ? 'Every paper in the question bank, year by year. Open one to see, add or edit its questions.' : 'Every paper in the question bank, year by year.',
      admin ? h('button', { class: 'btn', onclick: () => editPaper() }, '+ New paper') : null),
    tabs, card(null, h('div', { class: 'filters' }, search), filterBox), sum, listBox);
  await load();
  const want = paperCode(query?.get('paper')); const hit = want && all.find((p) => p.code === want);   // #/staff/papers?class=alevel&paper=...&q=...
  if (hit) openPaper(hit, query.get('q'));
}
