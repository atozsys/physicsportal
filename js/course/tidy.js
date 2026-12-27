// "Tidy course pages": finds what a Canvas course leaves behind and this portal has no
// use for: "reply to the discussion" lines, videos that are only someone teaching the
// topic, and links back into Canvas. Nothing here talks to the database.
import { youTubeId, needsSandbox } from './content.js';

// ---------- Lines that ask for a reply in a Canvas discussion ----------
const ASKS = [
  /\b(discussion|forum)s? (board|below|thread|box|section|post|page|forum|area|tab)\b/i,
  /\b(repl(y|ies)|respond|post|share|write|comment|answer|submit|type|leave|add|discuss)\b[^.?!]{0,90}\b(in|on|to|at|using|under) (the|this|our|your|a) ([a-z]+ )?(discussion|forum|thread|comments?( section| box)?)\b/i,
  /\breply (to this|below|here|in the|with your)\b/i,
  /\b(click|press|hit|use)( on)?( the)? ["“']?reply\b/i,
  /\b(post|leave|add|write|share|type|drop) (your|a|an|any)( [a-z]+)? (answers?|questions?|doubts?|comments?|thoughts|queries|query|reply|replies|responses?|ideas)\b[^.?!]{0,60}\b(below|here|repl(y|ies)|comments?|discussion)\b/i,
  /\b(reply|respond|comment)\b[^.?!]{0,30}\b(classmates?|peers?|friends'?|other students?)\b/i,
];
export const isDiscussionLine = (t) => ASKS.some((r) => r.test(t));
const KEEP_INSIDE = '.pp-quiz, .pp-poll, .pp-example, .pp-task, .pp-flip, script, style, table';
const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// A page's HTML as something we can change without running it. Whole documents keep their head.
export function openHtml(html) {
  const s = String(html || '');
  if (/<html\b|<head\b|<body\b/i.test(s)) {
    const doc = new DOMParser().parseFromString(s, 'text/html');
    return { root: doc.body, all: doc, html: () => `${/^\s*<!doctype/i.test(s) ? '<!DOCTYPE html>\n' : ''}${doc.documentElement.outerHTML}` };
  }
  const t = document.createElement('template'); t.innerHTML = s;
  return { root: t.content, all: t.content, html: () => t.innerHTML };
}

// -> [{el, text, sentences}]. sentences: only these go, the rest of the paragraph stays.
export function discussionLines(root) {
  const out = [];
  for (const el of root.querySelectorAll('p, li, h2, h3, h4, h5, h6, blockquote, div, span, strong, em')) {
    if (el.closest(KEEP_INSIDE) || out.some((x) => x.el.contains(el))) continue;
    if (el.querySelector('p, li, h2, h3, h4, h5, h6, div, table, figure, img, iframe, video, ul, ol')) continue;
    if (/^(SPAN|STRONG|EM)$/.test(el.tagName) && el.parentElement?.closest('p, li, h2, h3, h4, h5, h6')) continue;
    const text = squash(el.textContent);
    if (!text || text.length > 900 || !isDiscussionLine(text)) continue;
    const all = text.match(/[^.?!]+[.?!]*\s*/g) || [text];
    const hit = all.filter(isDiscussionLine);
    if (hit.length && hit.length < all.length && !el.children.length) out.push({ el, text: squash(hit.join(' ')), sentences: hit });
    else if (text.length <= 350) out.push({ el, text });
    else out.push({ el, text, unsure: true });   // long and formatted: only when ticked by hand
  }
  return out;
}

// -> [{el, id, url, kind: 'video' | 'link'}]
export function videos(root) {
  const out = [];
  for (const el of root.querySelectorAll('iframe, a[href]')) {
    const url = el.getAttribute('src') || el.getAttribute('data-src') || el.getAttribute('href') || '';
    const id = youTubeId(url); const vimeo = (url.match(/vimeo\.com\/(?:video\/)?(\d+)/i) || [])[1];
    if (id || vimeo) out.push({ el, id: id || `vimeo-${vimeo}`, url: id ? `https://www.youtube.com/watch?v=${id}` : `https://vimeo.com/${vimeo}`, kind: el.tagName === 'A' ? 'link' : 'video' });
  }
  return out;
}
export const canvasLinks = (root) => [...root.querySelectorAll('a[href]')].filter((a) => /^https?:\/\/[\w.-]*instructure\.com/i.test(a.getAttribute('href')));

const isHead = (n) => /^H[2-6]$/.test(n?.tagName || '');
// Remove one block, then a heading or a "Watch:" label that has nothing left under it.
function drop(el) {
  let n = el;
  while (n.parentElement && !squash(n.parentElement.textContent.replace(n.textContent, '')) && !/^(BODY|MAIN|ARTICLE|TD|TH)$/.test(n.parentElement.tagName)
    && [...n.parentElement.querySelectorAll('img, iframe, video, svg, canvas, input, [data-dia], [data-sim]')].every((m) => n === m || n.contains(m))) n = n.parentElement;
  const before = n.previousElementSibling; const after = n.nextElementSibling;
  n.remove();
  if (!before) return;
  const t = squash(before.textContent);
  const label = before.tagName === 'P' && t.length < 120 && /^\W*(watch|video)\b/i.test(t) && !before.querySelector('img, a, iframe');
  if (label) { drop(before); return; }
  if (isHead(before) && (!after || (isHead(after) && after.tagName <= before.tagName))) before.remove();
}

export function removeLine(x) {
  if (x.sentences) {
    let t = x.el.textContent.replace(/\s+/g, ' ');
    x.sentences.forEach((s) => { t = t.replace(s, ' '); });
    x.el.textContent = squash(t);
  } else drop(x.el);
}
export function removeVideo(x) {
  if (x.kind === 'video') { drop(x.el.closest('.pp-embed') || x.el); return; }
  const block = x.el.closest('p, li') || x.el;
  if (squash(block.textContent).length <= squash(x.el.textContent).length + 40 && !block.querySelector('img, iframe')) drop(block);
  else x.el.replaceWith(...x.el.childNodes);
}
export const unlink = (a) => a.replaceWith(...a.childNodes);
// Is anything worth reading left?
export const isEmptyPage = (root) => squash(root.textContent).length < 40 && !root.querySelector('img, iframe, video, svg, canvas, script, [data-dia], [data-sim], .pp-task');

// Used by the Canvas import, so new imports come in clean.
export function stripDiscussion(html) {
  if (needsSandbox(html)) return html;
  const d = openHtml(html); const lines = discussionLines(d.root).filter((x) => !x.unsure);
  if (!lines.length) return html;
  lines.forEach(removeLine);
  return d.html();
}

// ---------- Is a video worth keeping? ----------
// Channels known for animations, demonstrations and stories, not classroom teaching.
const GOOD = /veritasium|minutephysics|minuteearth|kurzgesagt|3blue1brown|smartereveryday|physics girl|steve mould|the action lab|mark rober|practical engineering|real engineering|lesics|learn engineering|branch education|jared owen|ted-?ed|scienceclic|sixty symbols|numberphile|fermilab|pbs|vsauce|tom scott|scishow|crashcourse|nasa|\besa\b|cern|bbc|national geographic|royal institution|\bted\b|discovery|phet|harvard natural sciences|\bmit\b|perimeter|sciencephile|domain of science|mythbusters|destin|thoughty2|engineering ?explained|wendover|cleo abram|dianna|smithsonian|exploratorium|periodic videos|it's okay to be smart|be smart|the slow mo guys|science channel|institute of physics|veritas|animagraffs|animations?|animated/i;
const SHOW = /\b(animat(ion|ed)|simulation|experiment|demonstration|demo|slow motion|slow-mo|visuali[sz](ed|ation)|how it works|how (do|does|did)|why (do|does|is|are)|inside|in space|astronauts?|incredible|amazing)\b/i;
const CLASS = /\b(class ?\d*|lectures?|lessons?|tutorial|tuition|exam|revision|revise|past paper|igcse|gcse|a[- ]?levels?|as level|chapter|unit \d|part \d|worked|solved|solutions?|questions?|syllabus|0625|9702|cie|caie|cambridge|edexcel|aqa|ocr|jee|neet|grade \d+|khan academy)\b/i;
// info: {title, author} | {gone: true} | null (could not be looked up)
export function judgeVideo(info) {
  if (!info) return { keep: true, why: 'Could not read its title: look at the picture and decide', unsure: true };
  if (info.gone) return { keep: false, why: 'No longer on YouTube, or it does not allow embedding' };
  if (GOOD.test(info.author || '')) return { keep: true, why: 'Known for good explainers and animations' };
  if (CLASS.test(`${info.title} ${info.author}`)) return { keep: false, why: 'Classroom lesson' };
  if (SHOW.test(info.title || '')) return { keep: true, why: 'Looks like an animation or a demonstration' };
  return { keep: false, why: 'Looks like an ordinary explanation' };
}
