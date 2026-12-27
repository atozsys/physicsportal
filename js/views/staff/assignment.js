import { sb, q, rpc } from '../../supa.js';
import { h, card, pageHead, table, fmtDate, scoreText, statusBadge, stat, pct, toCSV, downloadText, levelLabel, add, modal, toast, errorToast, confirmBox, select, fmtNum } from '../../ui.js';
import { itemAnalysisCard } from './item-analysis.js';
import { buildReport, buildSolvedPaper, printDocs, REPORT_RELEASE_OPTS, SOLUTIONS_OPTS, optLabel, lcFirst } from '../../report.js';
import { ANSWER_MODES } from '../../parts.js';

export default async function assignment(root, { params }) {
  const a = await q(sb.from('assignments').select('*, test:tests(id, title, report_release, report_detail, reveal_answers), batch:batches(name, level), student:profiles!assignments_student_id_fkey(full_name)').eq('id', params.id).maybeSingle());
  if (!a) { add(root, pageHead('Assignment not found')); return; }
  const [roster, attempts, tqs] = await Promise.all([
    q(sb.from('assignment_roster').select('student_id').eq('assignment_id', a.id)),
    q(sb.from('attempts').select('id, student_id, attempt_no, status, score, max_score, started_at, submitted_at, answers, item_scores, on_paper').eq('assignment_id', a.id).order('attempt_no')),
    q(sb.from('test_questions').select('marks, question:questions(marks)').eq('test_id', a.test.id)),
  ]);
  const ids = [...new Set([...roster.map((r) => r.student_id), ...attempts.map((x) => x.student_id)])];
  const people = ids.length ? await q(sb.from('profiles').select('id, full_name, student_code').in('id', ids)) : [];
  const rows = people.map((p) => {
    const mine = attempts.filter((x) => x.student_id === p.id);
    const done = mine.filter((x) => x.status !== 'in_progress');
    const best = done.reduce((b, x) => (!b || Number(x.score) / Number(x.max_score || 1) > Number(b.score) / Number(b.max_score || 1) ? x : b), null);
    const latest = mine[mine.length - 1];
    return { ...p, attempts: mine, best, latest };
  }).sort((x, y) => x.full_name.localeCompare(y.full_name));

  const finished = rows.filter((r) => r.best);
  const counted = finished.filter((r) => r.best.score !== null);   // work on paper has no score until its mark is entered
  const avg = counted.length ? counted.reduce((s, r) => s + Number(r.best.score || 0) / Number(r.best.max_score || 1), 0) / counted.length : null;

  const exportCsv = () => downloadText(`${a.test.title.replace(/\W+/g, '_')}_results.csv`, toCSV([
    ['Student', 'Code', 'Status', 'Best score', 'Max', 'Percent', 'Attempts', 'Submitted'],
    ...rows.map((r) => [r.full_name, r.student_code || '', r.latest ? r.latest.status : 'not started', r.best?.score ?? '', r.best?.max_score ?? '', r.best ? pct(r.best.score, r.best.max_score) : '', r.attempts.length, r.best?.submitted_at || '']),
  ]));

  // ---------- Work done on paper ----------
  const paperMax = tqs.reduce((s, t) => s + Number(t.marks ?? t.question?.marks ?? 0), 0);
  function paperCard() {
    // Everyone except those who already submitted online.
    const list = rows.map((r) => ({ r, at: [...r.attempts].reverse().find((x) => x.on_paper) })).filter(({ r, at }) => at || !r.attempts.some((x) => x.status !== 'in_progress'));
    const cells = list.map(({ r, at }, i) => h('input', { type: 'number', min: 0, max: paperMax, step: '0.5', class: 'mark-input', value: at?.status === 'marked' ? at.score ?? '' : '', 'aria-label': `Mark for ${r.full_name}`,
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); cells[i + 1]?.focus(); } },
      onpaste: (e) => {   // a column copied from a spreadsheet fills the boxes below
        const v = (e.clipboardData?.getData('text') || '').replace(/\r?\n$/, '').split(/\r?\n/); if (v.length < 2) return;
        e.preventDefault(); v.forEach((x, k) => { if (cells[i + k]) cells[i + k].value = x.trim(); });
      } }));
    const before = cells.map((c) => c.value);
    const save = h('button', { class: 'btn', onclick: async () => {
      const bad = list.find((_, i) => cells[i].value !== '' && !(Number(cells[i].value) >= 0 && Number(cells[i].value) <= paperMax));
      if (bad) { toast(`Check the mark for ${bad.r.full_name}: it must be from 0 to ${fmtNum(paperMax)}.`, 'err'); return; }
      const marks = {}; list.forEach(({ r }, i) => { if (cells[i].value !== '' && cells[i].value !== before[i]) marks[r.id] = Number(cells[i].value); });
      if (!Object.keys(marks).length) { toast('No new marks to save.', 'warn'); return; }
      save.disabled = true;
      try { const n = await rpc('record_paper_marks', { p_assignment: a.id, p_marks: marks }); toast(`${n} mark${n === 1 ? '' : 's'} saved`); location.reload(); } catch (e) { errorToast(e); save.disabled = false; }
    } }, 'Save marks');
    return card('✍️ Marks for work done on paper', h('p', { class: 'muted small' }, `Type each total out of ${fmtNum(paperMax)}. Press Enter for the next student, or paste a column of marks from a spreadsheet (same order). Leave a box empty if there is no mark yet.`),
      list.length ? table([
        { label: 'Student', render: (x) => x.r.full_name },
        { label: 'Handed in', render: (x) => (x.at ? fmtDate(x.at.submitted_at) : h('span', { class: 'muted' }, 'Not marked as handed in')) },
        { label: `Mark / ${fmtNum(paperMax)}`, render: (x) => cells[list.indexOf(x)] },
      ], list) : h('p', { class: 'muted' }, 'Everyone submitted online.'),
      list.length ? h('div', { class: 'actions', style: 'margin-top:.9rem' }, save) : null);
  }
  const modeRow = h('div', { class: 'filters' }, h('label', 'How they answer ', select(ANSWER_MODES, a.answer_mode || 'online', { style: 'width:auto;max-width:100%', onchange: async (e) => {
    try { await q(sb.from('assignments').update({ answer_mode: e.target.value }).eq('id', a.id)); toast('Saved'); location.reload(); } catch (err) { errorToast(err); }
  } })));

  // ---------- Release + PDF export ----------
  const usesManual = a.test.report_release === 'manual' || a.test.reveal_answers === 'manual';
  const releaseCard = card('Results for students', h('div', { class: 'release-row' },
    h('div', { class: 'small' },
      h('div', 'Score & report: ', h('strong', lcFirst(optLabel(REPORT_RELEASE_OPTS, a.test.report_release || 'after_submit'))),
        a.test.report_detail === 'score_only' ? ' (score only)' : ''),
      h('div', 'Solved paper: ', h('strong', lcFirst(optLabel(SOLUTIONS_OPTS, a.test.reveal_answers)))),
      usesManual ? h('div', { class: 'muted' }, a.results_released_at ? `Released ${fmtDate(a.results_released_at)}.` : 'Not released yet.') : null),
    h('div', { class: 'actions', style: { marginLeft: 'auto' } },
      usesManual ? h('button', { class: a.results_released_at ? 'btn ghost' : 'btn', onclick: async () => {
        const on = !a.results_released_at;
        if (!(await confirmBox(on ? 'Release results to every student in this assignment now?' : 'Hide the released results again?', { okText: on ? 'Release results' : 'Hide again' }))) return;
        try { await rpc('release_assignment_results', { p_assignment: a.id, p_release: on }); toast(on ? 'Results released' : 'Results hidden'); location.reload(); } catch (e) { errorToast(e); }
      } }, a.results_released_at ? 'Hide results again' : 'Release results') : null,
      h('button', { class: 'btn ghost', disabled: !finished.length || null, onclick: exportDialog }, '⤓ All reports (PDF)'))));

  function exportDialog() {
    const rep = h('input', { type: 'checkbox', checked: true });
    const sol = h('input', { type: 'checkbox' });
    const go = h('button', { class: 'btn', onclick: async () => {
      if (!rep.checked && !sol.checked) return toast('Tick at least one', 'err');
      go.disabled = true; go.textContent = 'Loading…';
      try {
        const picks = finished.map((r) => r.best);
        const [papers, comments] = await Promise.all([
          Promise.all(picks.map((x) => rpc('get_attempt_paper', { p_attempt: x.id }))),
          q(sb.from('comments').select('id, body, created_at, attempt_id, visible_to_student, author:profiles!comments_author_id_fkey(full_name)')
            .in('attempt_id', picks.map((x) => x.id)).eq('visible_to_student', true).order('created_at')),
        ]);
        const docs = [];
        for (const p of papers) {
          if (rep.checked) docs.push(buildReport(p, { comments: comments.filter((c) => c.attempt_id === p.attempt.id), print: true }));
          if (sol.checked && !p.attempt.on_paper) docs.push(buildSolvedPaper(p, { print: true }));
        }
        m.close();
        printDocs(`${a.test.title} - ${a.batch?.name || a.student?.full_name || ''} - ${rep.checked && sol.checked ? 'Reports and solved papers' : rep.checked ? 'Reports' : 'Solved papers'}`, docs);
      } catch (e) { errorToast(e); go.disabled = false; go.textContent = 'Make PDF'; }
    } }, 'Make PDF');
    const m = modal('Export PDF', h('div', { class: 'stack' },
      h('p', { class: 'muted' }, `One PDF for the ${finished.length} student(s) who submitted (best attempt each), each starting on a new page. In the print window choose "Save as PDF".`),
      h('label', { class: 'check' }, rep, 'Result reports'),
      h('label', { class: 'check' }, sol, 'Solved papers (questions, their answers, correct answers, mark scheme)'),
      h('div', { class: 'actions' }, go)));
  }

  add(root, 
    pageHead(a.test.title, `${a.batch ? `${a.batch.name} (${levelLabel(a.batch.level)})` : a.student?.full_name} · due ${fmtDate(a.due_at)} · ${a.max_attempts} attempt(s) allowed`,
      h('a', { class: 'btn ghost', href: `#/staff/tests/${a.test.id}` }, 'Open test'),
      h('button', { class: 'btn ghost', onclick: exportCsv }, 'Export CSV')),
    h('div', { class: 'stats' },
      stat('Students', rows.length), stat('Submitted', finished.length),
      stat('Not started', rows.filter((r) => !r.attempts.length).length),
      stat('Class average', avg === null ? '—' : pct(avg, 1))),
    modeRow,
    a.answer_mode === 'paper' || a.answer_mode === 'either' || attempts.some((x) => x.on_paper) ? paperCard() : null,
    releaseCard,
    card('Students', table([
      { label: 'Student', render: (r) => h('a', { href: `#/staff/students/${r.id}`, onclick: (e) => e.stopPropagation() }, r.full_name) },
      { label: 'Status', render: (r) => (r.latest ? h('span', r.latest.on_paper ? '✍️ ' : '', statusBadge(r.latest.status)) : h('span', { class: 'muted' }, 'Not started')) },
      { label: 'Best score', render: (r) => scoreText(r.best) },
      { label: 'Attempts', render: (r) => r.attempts.length },
      { label: 'Submitted', render: (r) => fmtDate(r.best?.submitted_at) },
    ], rows, { empty: 'No students in this assignment.', onRow: (r) => { if (r.latest) location.hash = `#/staff/attempts/${(r.best || r.latest).id}`; } })),
    await itemAnalysisCard(a, rows));
}
