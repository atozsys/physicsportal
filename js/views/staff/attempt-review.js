import { sb, q, rpc } from '../../supa.js';
import { h, card, pageHead, fmtDate, fmtNum, scoreText, statusBadge, toast, errorToast, confirmBox, add } from '../../ui.js';
import { renderQuestion, shownLabel } from '../../render.js';
import { assignDialog } from './test-edit.js';
import { buildReport, exportButtons, paperSeed } from '../../report.js';
import { splitParts, partsAddUp } from '../../parts.js';

export default async function attemptReview(root, { params, session }) {
  const id = params.id;
  const [paper, meta, comments] = await Promise.all([
    rpc('get_attempt_paper', { p_attempt: id }),
    q(sb.from('attempts').select('*, student:profiles!attempts_student_id_fkey(id, full_name, student_code), assignment:assignments(id, due_at, max_attempts)').eq('id', id).single()),
    q(sb.from('comments').select('id, body, created_at, visible_to_student, author:profiles!comments_author_id_fkey(full_name)').eq('attempt_id', id).order('created_at')),
  ]);
  const scores = { ...(meta.item_scores || {}) };
  const answers = meta.answers || {};
  const totalBox = h('strong');
  const updateTotal = () => {
    const t = Object.values(scores).reduce((s, v) => s + (Number(v) || 0), 0);
    totalBox.textContent = `${fmtNum(t)} / ${fmtNum(meta.max_score)}`;
  };

  // Marks and notes for each part of the written questions: {question_id: {parts, notes}}.
  const marking = structuredClone(meta.marking || {});
  const missing = {};   // question id -> how many marks are still to be given

  const qBox = h('div', { class: 'stack' });
  const seed = paperSeed(paper);
  if (!meta.on_paper) paper.questions.forEach((qq, i) => {
    const written = qq.type !== 'mcq';
    const parts = written ? splitParts(qq) : []; const byPart = written && partsAddUp(qq, parts);
    const old = (meta.item_scores || {})[qq.id];
    if (written) { marking[qq.id] = { ...marking[qq.id], parts: { ...marking[qq.id]?.parts }, notes: { ...marking[qq.id]?.notes } }; }
    const m = marking[qq.id];
    if (written && !byPart && old === undefined && m.total !== undefined) scores[qq.id] = m.total;   // saved for later
    const total = h('input', { type: 'number', min: 0, max: qq.marks, step: '0.5', value: scores[qq.id] ?? '', class: 'mark-input', disabled: byPart || null, 'aria-label': `Marks for question ${i + 1}`,
      oninput: (e) => {
        if (e.target.value === '') delete scores[qq.id]; else scores[qq.id] = Math.max(0, Math.min(Number(e.target.value), Number(qq.marks)));
        if (written) m.total = scores[qq.id];
        count();
      } });
    const box = h('div', { class: 'review-q' });
    function count() {
      const given = byPart ? Object.keys(m.parts).length : 0;
      // Marked before marks were kept for each part: the old total stays until a part is marked.
      if (byPart && given) { scores[qq.id] = Object.values(m.parts).reduce((s, v) => s + Number(v), 0); total.value = scores[qq.id]; } else if (byPart) { if (old === undefined) delete scores[qq.id]; else scores[qq.id] = old; total.value = old ?? ''; }
      missing[qq.id] = byPart ? (given || scores[qq.id] === undefined ? parts.length - given : 0) : Number(scores[qq.id] === undefined);
      box.classList.toggle('needs', missing[qq.id] > 0);
      updateTotal();
    }
    const tools = (p) => {
      const inp = h('input', { type: 'number', min: 0, max: p.marks, step: '0.5', class: 'mark-input', value: m.parts[p.key] ?? '', 'aria-label': `Marks for Q${i + 1} ${p.key}`, oninput: () => set(inp.value) });
      const set = (v) => {
        if (v === '') delete m.parts[p.key]; else m.parts[p.key] = Math.max(0, Math.min(Number(v), p.marks));
        if (v !== '' && Number(v) !== m.parts[p.key]) inp.value = m.parts[p.key];
        count();
      };
      const quick = (v, label) => h('button', { type: 'button', class: 'btn ghost small', onclick: () => { inp.value = v; set(String(v)); } }, label);
      return h('div', { class: 'part-tools' },
        byPart ? [h('label', p.key === 'all' ? 'Marks ' : `${p.key} `, inp, ` / ${p.marks}`), quick(p.marks, '✓ Full'), quick(0, '✗ 0')] : h('strong', p.key === 'all' ? '' : p.key),
        h('input', { class: 'part-note', maxlength: 500, value: m.notes[p.key] || '', placeholder: 'Feedback on this part (optional)', 'aria-label': `Feedback for Q${i + 1} ${p.key}`,
          oninput: (e) => { if (e.target.value.trim()) m.notes[p.key] = e.target.value.trim(); else delete m.notes[p.key]; } }));
    };
    box.append(
      renderQuestion(qq, { number: i + 1, answer: answers[qq.id] ?? (written ? {} : null), showKey: true, schemeOpen: written, seed, partTools: written && meta.status !== 'in_progress' ? tools : null }),
      h('div', { class: 'mark-row' }, h('label', byPart ? 'Total for this question ' : 'Marks awarded ', total, ` / ${fmtNum(qq.marks)}`),
        written ? null : h('span', { class: 'muted small' }, ` Auto-marked. Student chose ${shownLabel(qq, answers[qq.id], seed) || 'nothing'}${seed && answers[qq.id] && shownLabel(qq, answers[qq.id], seed) !== answers[qq.id] ? ` (choices were shuffled: that is ${answers[qq.id]} in the original paper)` : ''}.`)));
    qBox.append(box);
    count();
  });
  updateTotal();

  async function saveMarks() {
    const left = Object.values(missing).reduce((s, v) => s + v, 0);
    if (left && !(await confirmBox(`${left} answer(s) have no mark yet. They will count as 0. Save anyway?`))) return;
    for (const qq of paper.questions) if (scores[qq.id] === undefined) scores[qq.id] = 0;
    try {
      await q(sb.from('attempts').update({ item_scores: scores, marking: tidy(), status: 'marked' }).eq('id', id));
      toast('Marks saved'); location.reload();
    } catch (e) { errorToast(e); }
  }
  const tidy = () => Object.fromEntries(Object.entries(marking).filter(([, v]) => Object.keys(v.parts).length || Object.keys(v.notes).length || v.total !== undefined));
  // Kept for later: the student sees nothing of it, and the test stays in "Awaiting marking".
  async function saveDraft() {
    try { await q(sb.from('attempts').update({ marking: tidy(), item_scores: Object.fromEntries(paper.questions.filter((x) => x.type === 'mcq' && scores[x.id] !== undefined).map((x) => [x.id, scores[x.id]])) }).eq('id', id)); toast('Saved. You can finish marking later.'); } catch (e) { errorToast(e); }
  }

  // Done with pen and paper: one total, nothing else.
  function paperCard() {
    const mark = h('input', { type: 'number', min: 0, max: meta.max_score, step: '0.5', class: 'mark-input', value: meta.status === 'marked' ? meta.score ?? '' : '', 'aria-label': 'Total mark' });
    return card('✍️ Done on paper', h('p', { class: 'muted' }, 'Mark the answer sheet by hand and type in the total. The student sees this mark and your comments.'),
      h('form', { class: 'score-bar', onsubmit: async (e) => {
        e.preventDefault();
        if (mark.value === '') { toast('Type the mark first.', 'err'); return; }
        try { await rpc('record_paper_marks', { p_assignment: meta.assignment_id, p_marks: { [meta.student.id]: Number(mark.value) } }); toast('Mark saved'); location.reload(); } catch (err) { errorToast(err); }
      } }, h('label', 'Total ', mark, ` / ${fmtNum(meta.max_score)}`), h('button', { class: 'btn', type: 'submit' }, 'Save mark')));
  }

  const commentList = h('div', { class: 'comments' }, comments.map(commentNode));
  function commentNode(c) {
    return h('div', { class: 'comment' }, h('div', { class: 'comment-head' }, h('strong', c.author?.full_name || 'Staff'), h('span', { class: 'muted small' }, ` · ${fmtDate(c.created_at)}`), c.visible_to_student ? null : h('span', { class: 'badge' }, 'Private')), h('p', { class: 'pre' }, c.body));
  }
  const ta = h('textarea', { rows: 3, placeholder: 'Comment for the student on this attempt…' });
  const priv = h('input', { type: 'checkbox' });

  add(root, 
    pageHead(`${meta.student.full_name}: ${paper.test.title}`,
      `Attempt #${meta.attempt_no} · started ${fmtDate(meta.started_at)} · submitted ${fmtDate(meta.submitted_at)}`,
      ...(meta.status === 'in_progress' ? [] : exportButtons(paper, comments)),
      h('a', { class: 'btn ghost', href: `#/staff/students/${meta.student.id}` }, 'Student record'),
      h('button', { class: 'btn ghost', onclick: () => assignDialog({ id: meta.test_id, title: paper.test.title }, () => toast('Retest assigned'), session, { studentId: meta.student.id, note: 'Retest' }) }, 'Give a retest')),
    meta.on_paper ? paperCard() : card(null, h('div', { class: 'score-bar mark-bar' },
      h('div', 'Status ', statusBadge(meta.status)),
      h('div', 'Current score ', h('strong', scoreText(meta))),
      h('div', 'New total ', totalBox),
      meta.status === 'in_progress' ? h('span', { class: 'muted' }, 'The student is still working on this.') : [meta.status === 'submitted' ? h('button', { class: 'btn ghost', onclick: saveDraft }, 'Save, finish later') : null, h('button', { class: 'btn', onclick: saveMarks }, meta.status === 'submitted' ? 'Finish marking' : 'Save marks')])),
    meta.status === 'in_progress' ? null : h('details', { class: 'card rp-staff' }, h('summary', { class: 'card-title' }, 'Report (as the student will see it once released)'), buildReport(paper, { comments: comments.filter((c) => c.visible_to_student) })),
    qBox,
    card('Comments on this attempt', commentList, h('div', { class: 'stack' }, ta,
      h('div', { class: 'actions split' }, h('label', { class: 'check' }, priv, 'Private (staff only)'),
        h('button', { class: 'btn', onclick: async () => {
          if (!ta.value.trim()) return;
          try {
            const [c] = await q(sb.from('comments').insert({ student_id: meta.student.id, attempt_id: id, body: ta.value.trim(), visible_to_student: !priv.checked, author_id: session.user.id })
              .select('id, body, created_at, visible_to_student, author:profiles!comments_author_id_fkey(full_name)'));
            commentList.append(commentNode(c)); ta.value = ''; toast('Comment added');
          } catch (e) { errorToast(e); }
        } }, 'Add comment')))),
    session.profile.role === 'admin' ? h('div', { class: 'actions' }, h('button', { class: 'btn ghost danger-text', onclick: async () => {
      if (!(await confirmBox('Delete this attempt? The student gets the attempt back (if the deadline has not passed).', { danger: true, okText: 'Delete attempt' }))) return;
      try { await q(sb.from('attempts').delete().eq('id', id)); toast('Attempt deleted'); history.back(); } catch (e) { errorToast(e); }
    } }, 'Delete this attempt')) : null);
}
