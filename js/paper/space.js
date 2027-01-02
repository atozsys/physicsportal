// Room for answers, set out as on Cambridge papers:
//   numbers   empty space for the working, then "speed = ........ m/s [3]" on the right
//   words     dotted lines, with the marks at the end of the last one
//   drawings  empty space; nothing when the drawing goes on a figure, grid or table
//   planning  (A Level Paper 5) room for a diagram, then a page of lines
// Takes the blocks of parts() (model.js) and adds three kinds of block:
//   ans   { s, marks }   answer on the right      fill { s, marks }  label, then dots to the edge
//   mark  { marks }      only the marks, on the right
// `lines` blocks may carry marks too.
const DOTS = /\.{6,}|…{2,}/; const DOTS_G = /(?:\.{6,}|…{2,})/g;
const bare = (s) => String(s || '').replace(/\\[a-zA-Z]+|[\\(){}^_*]/g, '').trim();

// What kind of answer line is this text? ans | fill | inline (a gap in a sentence) | ''
export function lineKind(s) {
  if (!DOTS.test(s)) return '';
  const first = s.search(DOTS); const before = bare(s.slice(0, first));
  const after = bare(s.slice(s.search(/(?:\.{6,}|…{2,})(?![\s\S]*(?:\.{6,}|…{2,}))/)).replace(DOTS_G, ''));
  const words = bare(s.replace(DOTS_G, ' ')).length;
  if (/[=≈]\s*$/.test(before) && after.length <= 18 && words <= 110) return 'ans';
  if (!before && after.length <= 18) return 'ans';
  if (!after && before.length <= 90 && (s.match(DOTS_G) || []).length === 1) return 'fill';
  return 'inline';
}

const PLAN = /\bplan (?:a|an|your)\b[^.]*\b(?:experiment|investigation)\b/i;
const ON_IT = /\b(?:on|in|to|of)\s+(?:the\s+)?(?:axes|grid|graph|diagram|outline|(?:fig(?:ure)?\.?|table)\s*\d)|\bcomplete\s+(?:the\s+)?(?:fig|table|the\s|ray|circuit|diagram|column|nuclide|equation|sentence|label)|\b(?:tick|circle|ring|underline)\b/i;
const FIT = /\b(?:draw|sketch)\b[^.]*\b(?:line|curve) of best fit|\bbest-fit (?:straight )?(?:line|curve)|\bworst acceptable/i;
const DRAW = /\b(?:draw|sketch|plot)\b/i;
const CALC = /\b(?:calculate|determine|show that|find|estimate|deduce|derive(?! its| from)|work out|compare the)\b|\buse (?:the|your|this)[^.]*(?:equation|expression|values?)\b/i;
const PROVE = /\b(?:show that|show how|derive(?! its| from)|nuclide (?:notation|equation)|write (?:down )?(?:the|an) (?:nuclide|equation)|(?:decay|nuclear|nuclide|word) equation)\b/i;
const WORDS = /\b(?:state|explain|describe|suggest|define|justify|give (?:a|one|two|three|the) reasons?|why|what is meant|comment|name|discuss|identify)\b/i;
const LONG = /\b(?:explain|describe|suggest|justify|discuss|why)\b/i;
const SKETCH = /\b(?:diagrams?|circuits?|symbols?|graphs?|sketch|pictures?|waves?|fields?|patterns?|image)\b/i;
const TABLE = /\b(?:in a (?:single )?table|results table|table of (?:results|readings)|present your results)\b/i;

const roomFor = (m) => (m <= 1 ? 14 : 6 + 10 * Math.min(m, 8));             // mm for working
const linesFor = (m, text) => (m <= 1 ? (LONG.test(text) ? 2 : 1) : Math.round(m * 1.5) + (LONG.test(text) ? 1 : 0));

// ps: blocks; total: marks of the question; k: how much room (1 = normal); cm: height of one line (mm)
export function examParts(ps, total, k = 1, lineMm = 8) {
  const out = []; let seg = []; const any = ps.some((p) => p.marks);
  let lead = '';   // "Calculate:" above (i), (ii) also counts for (ii)
  const mm = (n) => ({ t: 'space', mm: Math.round(n * k) }); const ln = (n, lv, marks) => ({ t: 'lines', n: Math.max(1, Math.round(n * k)), lv, marks });
  const put = (marks, i) => { later = ps.slice(i).some((b) => b.t === 'fig'); out.push(...answer(seg, marks)); seg = []; };
  let later = false;   // a figure still to come: often the graph paper

  // One part: the blocks since the last marks, up to and with the marks.
  function answer(bs, marks) {
    if (!bs.length) return [];
    const res = []; const lv = bs[bs.length - 1].lv; const given = bs.reduce((s, b) => s + (b.t === 'lines' ? b.n : 0), 0);
    // The command is in the text after the last (a), (i) label.
    let from = 0; bs.forEach((b, i) => { if (b.labels?.length) from = i; });
    const say = (a) => a.filter((b) => b.t === 'p' && !DOTS.test(b.s)).map((b) => b.s).join('\n');
    let text = say(bs.slice(from)); const verb = (s) => WORDS.test(s) || DRAW.test(s) || CALC.test(s) || PROVE.test(s);
    if (bs[from].lv === 2 && from && bs.slice(0, from).some((b) => b.lv)) lead = say(bs.slice(0, from)); else if (bs[from].lv < 2) lead = '';
    if (!verb(text) && !/\b(?:measure|record|repeat|complete)\b/i.test(text) && verb(lead)) text += `\n${lead}`;
    const kinds = bs.map((b) => (b.t === 'p' ? lineKind(b.s) : ''));
    const shown = (b) => (b.t === 'p' ? { ...b, marks: undefined } : b);
    const hasSpace = bs.some((b) => b.t === 'space'); const pic = bs.slice(from).some((b, i, a) => b.t === 'fig' && a.slice(0, i).some((x) => x.t === 'p' && DRAW.test(x.s)));

    if (PLAN.test(bs.map((b) => b.s || '').join('\n')) && marks >= 6) {
      const big = marks >= 12;
      const body = bs.filter((b) => b.t !== 'lines' && !(b.t === 'p' && /^\s*diagram\s*$/i.test(b.s))).map(shown);
      res.push(...body);
      if (big) res.push({ ...mm(115), title: 'Diagram' }, ln(27, 0, marks));
      else { if (/\bdiagram\b/i.test(text) && !pic) res.push(mm(45)); res.push(ln(given || Math.max(12, marks * 3), 0, marks)); }
      return res;
    }
    if (kinds.includes('ans')) {
      const sum = CALC.test(text); let n = 0; let free = 0;
      bs.forEach((b, i) => {
        if (b.t === 'lines') { if (kinds.slice(i).some((x) => x === 'ans')) free += b.n * lineMm; else if (kinds.slice(0, i).includes('fill')) res.push(b); return; }
        if (kinds[i] !== 'ans') { res.push(shown(b)); return; }
        // Cambridge leaves the room just above the first answer; the next ones follow closely.
        if (!hasSpace) { if (!n) res.push(mm(Math.max(Math.min(free, 60), sum ? roomFor(marks || 1) : 3))); else res.push(mm(free || (kinds[i - 1] === 'ans' ? 1 : sum ? 10 : 3))); }
        if (b.labels?.length) res.splice(res.length - 1, 0, { t: 'p', s: '', lv: b.lv, labels: b.labels });
        free = 0; n += 1; res.push({ t: 'ans', s: b.s, lv, marks: b.marks });
      });
      const last = res.filter((b) => b.t === 'ans').pop();
      if (marks && !res.some((b) => b.marks)) last.marks = marks;
      return res;
    }
    if (kinds.includes('fill')) {
      const fills = kinds.filter((x) => x === 'fill').length;
      bs.forEach((b, i) => {
        if (kinds[i] === 'fill') { res.push({ ...b, t: 'fill', marks: undefined }); if (!given && !hasSpace && (marks || 1) >= fills && !/reading|value|unit|temperature/i.test(b.s)) res.push(ln(1, b.lv)); } else res.push(shown(b));
      });
      const last = res[res.length - 1];
      if (marks) { if (['lines', 'fill'].includes(last.t)) last.marks = marks; else res.push({ t: 'mark', marks, lv }); }
      return res;
    }
    const plain = bs.filter((b) => b.t !== 'lines').map(shown); const end = () => { const p = plain.filter((b) => b.t === 'p').pop(); if (p && plain[plain.length - 1] === p) p.marks = marks; else plain.push({ t: 'mark', marks, lv }); return plain; };
    if (!marks) return [...plain, ...bs.filter((b) => b.t === 'lines')];
    if (hasSpace) { const l = bs.filter((b) => b.t === 'lines'); return l.length ? [...bs.slice(0, -1), { ...bs[bs.length - 1], marks }] : end(); }
    if (kinds.includes('inline')) return end();
    const words = WORDS.test(text); const draw = DRAW.test(text); const mayDraw = /\bmay (?:draw|use|include)[^.]*diagram/i.test(text);
    if (TABLE.test(text) && !bs.some((b) => b.t === 'tbl')) return [...plain, mm(80), { t: 'mark', marks, lv }];
    if (FIT.test(text) && !/\bplot\b/i.test(text)) return end();
    if (/\bplot\b/i.test(text) && (later || pic)) return end();
    if (draw && !mayDraw && !(words && LONG.test(text))) return pic || ON_IT.test(text) || !SKETCH.test(text) ? end() : [...plain, mm(Math.max(given * lineMm, 55)), { t: 'mark', marks, lv }];
    if (!words && ON_IT.test(text) && !CALC.test(text)) return end();
    if (PROVE.test(text) && (!words || /\bshow that\b/i.test(text)) && !LONG.test(text)) return [...plain, mm(Math.max(given * lineMm, roomFor(marks))), { t: 'mark', marks, lv }];
    if (CALC.test(text) && !words) {
      if (ON_IT.test(text) && /\brecord\b/i.test(text)) return end();
      return [...plain, mm(Math.max(given * lineMm, roomFor(marks))), { t: 'ans', s: '....................', lv, marks }];
    }
    return [...plain, ...(mayDraw ? [mm(35)] : []), ln(given || linesFor(marks, text), lv, marks)];
  }

  let wait = 0;   // marks of a part that may still get its own lines or room
  for (const [i, b] of ps.entries()) {
    if (wait && !['lines', 'space'].includes(b.t)) { put(wait, i); wait = 0; }
    seg.push(b);
    if (b.marks) wait = b.marks;
  }
  if (wait) put(wait, ps.length);
  else if (seg.length && any) put(0, ps.length);
  else if (seg.length) out.push(...answer(seg, total).filter((b) => b.t !== 'mark').map((b) => ({ ...b, marks: undefined })));
  return out;
}
