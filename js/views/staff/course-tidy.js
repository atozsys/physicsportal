// Admin: clean up all course pages in one go (rules in js/course/tidy.js).
// Look first, then change: everything found is listed with a tick, a copy of the
// changed pages is downloaded before saving, and "Undo" puts such a copy back.
import { sb, q } from '../../supa.js';
import { h, clear, add, card, pageHead, toast, errorToast, confirmBox, downloadText } from '../../ui.js';
import * as T from '../../course/tidy.js';

async function lookUp(v) {
  if (v.id.startsWith('vimeo-')) return null;
  // YouTube's own title service first; noembed.com answers when YouTube does not let a website ask.
  for (const base of ['https://www.youtube.com/oembed?format=json&url=', 'https://noembed.com/embed?url=']) {
    try {
      const r = await fetch(base + encodeURIComponent(v.url), { referrerPolicy: 'no-referrer' });
      if ([401, 403, 404].includes(r.status)) return { gone: true };
      if (!r.ok) continue;
      const d = await r.json();
      if (d.title) return { title: d.title, author: d.author_name || '' };
      if (/not found|401|403|404/i.test(d.error || '')) return { gone: true };
    } catch { /* blocked or offline: try the next */ }
  }
  return null;
}

export default async function courseTidy(root) {
  const box = h('div', { class: 'stack' }, h('div', { class: 'loading' }, 'Reading every page…'));
  const undo = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => restore(e.target.files[0]) });
  add(root, pageHead('Tidy course pages', 'Takes out “reply to the discussion” lines, classroom videos and old Canvas links from all courses. Check the lists, then save once.',
    h('a', { class: 'btn ghost', href: '#/staff/courses' }, '← Courses'), h('button', { class: 'btn ghost', onclick: () => undo.click() }, '↩ Undo from a saved copy'), undo), box);

  async function restore(file) {
    if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (d.what !== 'course-pages' || !Array.isArray(d.pages)) throw new Error('This is not a saved copy from this page.');
      if (!(await confirmBox(`Put back ${d.pages.length} page(s) as they were on ${new Date(d.at).toLocaleString()}? Later changes to those pages are lost.`, { okText: 'Put back' }))) return;
      for (const p of d.pages) await q(sb.from('course_pages').update({ content: p.content, published: p.published }).eq('id', p.id));
      toast(`${d.pages.length} pages put back`); location.reload();
    } catch (e) { errorToast(e); }
  }

  const [courses, pages] = await Promise.all([q(sb.from('courses').select('id, title')), readPages()]);
  const nameOf = (p) => `${courses.find((c) => c.id === p.course_id)?.title || ''} › ${p.title}`;
  const link = (p) => h('a', { href: `#/staff/learn/page/${p.id}`, target: '_blank', rel: 'noopener' }, nameOf(p));

  const lines = []; const vids = new Map(); const links = [];
  for (const p of pages) {
    const { root: r } = T.openHtml(p.content);
    T.discussionLines(r).forEach((x, i) => lines.push({ p, i, text: x.text, on: !x.unsure }));
    T.videos(r).forEach((v) => { const m = vids.get(v.id) || { id: v.id, url: v.url, pages: new Set() }; m.pages.add(p); vids.set(v.id, m); });
    const n = T.canvasLinks(r).length; if (n) links.push({ p, n });
  }
  const list = [...vids.values()];
  let done = 0; const wait = h('p', { class: 'muted' }, `Reading the titles of ${list.length} videos…`);
  clear(box).append(wait);
  let k = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (k < list.length) { const v = list[k++]; v.info = await lookUp(v); Object.assign(v, T.judgeVideo(v.info)); wait.textContent = `Reading the titles of the videos: ${++done} of ${list.length}`; }
  }));
  if (!root.isConnected) return;
  list.sort((a, b) => a.keep - b.keep || String(a.info?.author || '').localeCompare(b.info?.author || ''));
  const opt = { links: true };
  draw();

  async function readPages() {
    const out = [];
    for (let from = 0; ; from += 200) {
      const rows = await q(sb.from('course_pages').select('id, course_id, title, content, published').order('id').range(from, from + 199));
      out.push(...rows); if (rows.length < 200) return out;
    }
  }

  function draw() {
    const go = h('button', { class: 'btn', onclick: () => save(go) });
    const count = () => {
      const a = lines.filter((x) => x.on).length; const b = list.filter((v) => !v.keep).length;
      go.textContent = `Save: take out ${a} line${a === 1 ? '' : 's'} and ${b} video${b === 1 ? '' : 's'}`;
      go.disabled = !a && !b && !(opt.links && links.length);
    };
    const row = (v) => {
      const el = h('div', { class: 'tidy-video' });
      const paint = () => { el.classList.toggle('out', !v.keep); btn.textContent = v.keep ? '✓ Keep' : '✕ Take out'; count(); };
      const btn = h('button', { type: 'button', class: 'btn ghost small', onclick: () => { v.keep = !v.keep; paint(); } });
      el.append(h('a', { href: v.url, target: '_blank', rel: 'noopener', title: 'Watch it' }, v.id.startsWith('vimeo-') ? '▶ Vimeo' : h('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '', loading: 'lazy' })),
        h('div', h('strong', v.info?.title || (v.info?.gone ? 'Video not available' : 'Title not known')), h('div', { class: 'muted small' }, [v.info?.author, v.why].filter(Boolean).join(' · ')),
          h('div', { class: 'small' }, [...v.pages].slice(0, 3).map((p) => h('div', link(p))), v.pages.size > 3 ? `and ${v.pages.size - 3} more pages` : null)), btn);
      paint();
      return el;
    };
    clear(box).append(
      card(`💬 Discussion lines (${lines.length})`, lines.length ? lines.map((x) => h('label', { class: 'check tidy-line' },
        h('input', { type: 'checkbox', checked: x.on, onchange: (e) => { x.on = e.target.checked; count(); } }), h('span', x.text, h('br'), h('span', { class: 'small' }, link(x.p))))) : h('p', { class: 'muted' }, 'None found. 🎉')),
      card(`🎬 Videos (${list.length})`, h('p', { class: 'muted small' }, 'Videos to take out come first. Press a button to change the choice; click a picture to watch.'),
        list.length ? h('div', { class: 'tidy-videos' }, list.map(row)) : h('p', { class: 'muted' }, 'No videos in the courses.')),
      links.length ? card(`🔗 Links back to Canvas (${links.reduce((s, x) => s + x.n, 0)})`, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { opt.links = e.target.checked; count(); } }), 'Turn them into plain text (students cannot open Canvas from here)'),
        h('ul', { class: 'small' }, links.map((x) => h('li', link(x.p), ` (${x.n})`)))) : null,
      h('div', { class: 'card tidy-save' }, h('p', { class: 'muted small' }, 'A copy of the pages that change is downloaded first. Keep it: “Undo from a saved copy” puts everything back. A page with nothing left on it is hidden from students, not deleted.'), go));
    count();
  }

  async function save(btn) {
    const outIds = new Set(list.filter((v) => !v.keep).map((v) => v.id));
    const changed = [];
    for (const p of pages) {
      const d = T.openHtml(p.content); const mine = lines.filter((x) => x.p === p);
      const found = T.discussionLines(d.root).filter((_, i) => mine[i]?.on); const v = T.videos(d.root).filter((x) => outIds.has(x.id));
      const l = opt.links ? T.canvasLinks(d.root) : [];
      if (!found.length && !v.length && !l.length) continue;
      l.forEach(T.unlink); v.forEach(T.removeVideo); found.forEach(T.removeLine);
      changed.push({ p, content: d.html().trim(), hide: T.isEmptyPage(d.root) });
    }
    const hidden = changed.filter((c) => c.hide && c.p.published);
    if (!(await confirmBox(`${changed.length} page(s) will change.${hidden.length ? ` ${hidden.length} of them had only a video or a discussion line and will be hidden.` : ''}`, { okText: 'Save' }))) return;
    btn.disabled = true;
    downloadText(`course-pages-before-tidy-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ what: 'course-pages', at: new Date().toISOString(), pages: changed.map(({ p }) => ({ id: p.id, title: p.title, content: p.content, published: p.published })) }), 'application/json');
    let n = 0;
    try {
      for (const c of changed) {
        await q(sb.from('course_pages').update({ content: c.content, ...(c.hide ? { published: false } : {}) }).eq('id', c.p.id));
        c.p.content = c.content; btn.textContent = `Saving ${++n} of ${changed.length}…`;
      }
      clear(box).append(card('✅ Done', h('p', `${n} pages tidied.`), hidden.length ? [h('p', 'Hidden because nothing was left on them:'), h('ul', hidden.map((c) => h('li', link(c.p))))] : null,
        h('a', { class: 'btn', href: '#/staff/courses' }, 'Back to courses')));
    } catch (e) { errorToast(e); btn.disabled = false; btn.textContent = `Stopped after ${n} pages: try again`; }
  }
}
