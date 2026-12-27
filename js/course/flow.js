// Picture layout for course pages, worked out when the page opens.
//   * a picture with enough text next to it goes left or right and the text wraps round it;
//   * wide pictures, and pictures with too little text, sit in the centre;
//   * pictures that follow each other share a row;
//   * writing inside a picture is measured, and the picture is made big enough to read it.
// Only pictures with automatic size are moved: imported ones (max-width in px) and the
// drawn diagrams. A size or side chosen in the page editor (width in %) stays as it is.
const TEXT_MIN = 340;          // narrowest text column beside a picture, px
const PHONE = 600;             // below this every picture uses the full width
const LETTER = 7.2;            // smallest height of a small letter (x) on screen, px: like 14 px text
const AREA = 135000; const AREA_CENTRE = 240000;   // usual picture area, px²
const OUT = 'calc(50% - min(var(--pp-wide), 100cqw) / 2)';

const isAuto = (f) => f.matches('figure.pp-diagram') ? !!f.querySelector('svg[viewBox]')
  : /max-width:\s*[\d.]+px/.test(f.getAttribute('style') || '') && !/(^|;)\s*width:/.test(f.getAttribute('style')) && !!f.querySelector('img');
const isBlank = (n) => (n.nodeType === 3 && !n.nodeValue.trim()) || n.nodeType === 8 || (n.nodeType === 1 && /^(P|BR)$/.test(n.tagName) && !n.textContent.trim() && !n.querySelector('img,iframe,svg'));
const isText = (n) => n?.nodeType === 1 && n.matches('p, ul, ol, h4, h5, .pp-callout, .pp-formula, blockquote') && !n.querySelector('figure, img, iframe, table') && !!n.textContent.trim();

// Height of the small letters in a picture, in its own pixels (0 = no writing found).
// Letters are separate dark or light spots of similar height that stand next to each other.
export function letterHeight(img) {
  const k = Math.min(1, 1000 / img.naturalWidth); const w = Math.round(img.naturalWidth * k); const hh = Math.round(img.naturalHeight * k);
  if (w < 40 || hh < 20 || hh > 3000) return 0;
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh); g.drawImage(img, 0, 0, w, hh);
  const d = g.getImageData(0, 0, w, hh).data; const n = w * hh; const lum = new Uint8Array(n); const hist = new Uint32Array(16);
  for (let i = 0; i < n; i++) { lum[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; hist[lum[i] >> 4]++; }
  const bg = hist.indexOf(Math.max(...hist)) * 16 + 8;
  const on = new Uint8Array(n); for (let i = 0; i < n; i++) on[i] = Math.abs(lum[i] - bg) > 75 ? 1 : 0;
  const stack = new Int32Array(n); const spots = [];
  for (let s = 0; s < n; s++) {
    if (on[s] !== 1) continue;
    let top = 0; stack[top++] = s; on[s] = 2; let x0 = w; let x1 = 0; let y0 = hh; let y1 = 0;
    while (top) {
      const p = stack[--top]; const x = p % w; const y = (p - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx; const Y = y + dy;
        if (X >= 0 && Y >= 0 && X < w && Y < hh && on[Y * w + X] === 1) { on[Y * w + X] = 2; stack[top++] = Y * w + X; }
      }
    }
    const a = x1 - x0 + 1; const b = y1 - y0 + 1;
    if (b >= 4 && b <= 70 && a >= b * 0.12 && a <= b * 2.2) spots.push([x0, y1, a, b]);
  }
  if (spots.length > 6000) return 0;
  spots.sort((p, q) => p[0] - q[0]);
  const heights = [];
  spots.forEach((p, i) => {
    for (let j = i + 1; j < spots.length; j++) {
      const q = spots[j]; const gap = q[0] - (p[0] + p[2]);
      if (gap > p[3]) break;
      if (gap >= 0 && Math.abs(q[1] - p[1]) <= 0.15 * p[3] + 1 && q[3] / p[3] > 0.6 && q[3] / p[3] < 1.7) { heights.push(p[3], q[3]); break; }
    }
  });
  if (heights.length < 12) return 0;
  heights.sort((p, q) => p - q);
  return heights[Math.floor(heights.length * 0.25)] / k;
}

// -> { w, h, need }: natural size and the smallest width at which its writing can be read.
const seen = new Map();
function measure(fig, readText) {
  const svg = fig.matches('.pp-diagram') && fig.querySelector('svg[viewBox]');
  if (svg) {
    const [, , w, hh] = svg.getAttribute('viewBox').split(/[\s,]+/).map(Number);
    const sizes = [...svg.querySelectorAll('text')].map((t) => parseFloat(getComputedStyle(t).fontSize)).filter(Boolean);
    return Promise.resolve({ w: w * 1.3, h: hh * 1.3, need: sizes.length ? (w * 12.5) / Math.min(...sizes) : 0 });
  }
  const img = fig.querySelector('img'); const key = img.currentSrc || img.src;
  if (!seen.has(key) || (readText && !seen.get(key).read)) {
    const known = Number(img.getAttribute('width')) && Number(img.getAttribute('height'));
    const job = !readText && known ? Promise.resolve({ w: Number(img.getAttribute('width')), h: Number(img.getAttribute('height')), need: 0 })
      : new Promise((done) => {
        const pic = new Image(); pic.crossOrigin = 'anonymous';
        pic.onload = () => {
          let small = 0; try { small = letterHeight(pic); } catch { /* another site's picture: size only */ }
          const w = pic.naturalWidth;
          done({ w, h: pic.naturalHeight, need: small ? Math.min((w * LETTER) / small, w * 1.7) : 0 });
        };
        pic.onerror = () => done(known ? { w: Number(img.getAttribute('width')), h: Number(img.getAttribute('height')), need: 0 } : null);
        pic.src = key;
      });
    job.read = readText; seen.set(key, job);
  }
  return seen.get(key);
}

export function flowPictures(root) {
  const figs = [...root.querySelectorAll('figure')].filter((f) => isAuto(f) && !f.closest('.pp-cols, .pp-cards, .pp-quiz, .pp-poll, .pp-dia, .pp-lab, td, li, .pp-hero'));
  if (!figs.length) return null;
  const items = figs.map((f) => { const home = document.createComment('pic'); f.before(home); return { f, home, style: f.getAttribute('style'), cls: f.className }; });
  let width = 0; let turn = 0;
  const reset = () => {
    items.forEach((x) => { x.home.after(x.f); x.f.className = x.cls; if (x.style === null) x.f.removeAttribute('style'); else x.f.setAttribute('style', x.style); });
    root.querySelectorAll('.pp-picrow').forEach((r) => r.remove());
    root.querySelectorAll('.pp-gallery.pp-flow').forEach((g) => g.classList.remove('pp-flow'));
    root.classList.remove('pp-flow');
  };

  async function layout() {
    const mine = ++turn; const cw = root.clientWidth;
    if (!cw) return;
    width = cw;
    const sizes = await Promise.all(items.map((x) => measure(x.f, cw >= PHONE)));
    if (mine !== turn || !root.isConnected) return;
    const keep = window.scrollY; const mark = keep > 200 ? topBlock(root) : null; const was = mark?.getBoundingClientRect().top;
    reset(); root.classList.add('pp-flow');
    items.forEach((x, i) => { x.m = sizes[i]; });
    const em = parseFloat(getComputedStyle(root).fontSize) || 16;
    const wide = Math.max(cw, Math.min(boxWidth(root.parentElement) || cw, cw + 210));   // room outside the text column
    const taken = new Set(); let side = 'right';

    const plain = (x, cls, w) => { x.f.className = `${x.cls.replace(/\bpp-img-(left|right|center|full)\b/g, '')} ${cls}`.trim(); x.f.style.cssText = `width:${Math.round(w)}px;max-width:none;`; };
    const textHeight = (n, w) => (n.textContent.length * em * 0.47 / w + 0.4 + n.querySelectorAll('li').length * 0.5) * em * 1.7 + em * (n.matches('.pp-callout, .pp-formula') ? 3 : 0.9);
    const run = (start, dir) => {   // the text blocks that directly follow (or come before)
      const out = [];
      for (let n = start; n; n = n[dir]) { if (isBlank(n)) continue; if (!isText(n) || taken.has(n)) break; out.push(n); }
      return out;
    };

    for (let i = 0; i < items.length; i++) {
      const x = items[i]; const { f, m } = x;
      if (!m || !m.w || !m.h || x.done === mine) continue;
      const top = f.parentElement === root; const inner = f.parentElement.clientWidth || cw; const max = top ? wide : inner;
      const aspect = m.w / m.h; const need = Math.min(m.need, max);
      if (inner < PHONE) {   // phone, or a narrow box
        if (!f.closest('.pp-gallery')) { plain(x, 'pp-img-center', Math.min(inner, Math.max(need, Math.min(m.w * 1.5, window.innerHeight * 0.7 * aspect)))); f.style.marginLeft = f.style.marginRight = 'auto'; } else x.f.style.cssText = 'max-width:none';
        continue;
      }
      // Pictures one after another: rows of up to three, same height.
      const group = [x];
      for (let n = f.nextSibling; n; n = n.nextSibling) {
        if (isBlank(n)) continue;
        const y = items.find((z) => z.f === n);
        if (!y?.m || group.length === 9) break;
        group.push(y);
      }
      if (group.length > 1) {
        const gal = f.parentElement.matches('.pp-gallery') ? f.parentElement : null;
        const room = gal || top ? Math.max(max, gal?.parentElement === root ? wide : 0) : inner;
        if (gal) gal.classList.add('pp-flow');
        for (let a = 0; a < group.length;) {
          let b = a + 1; const ratio = (g) => g.m.w / g.m.h;
          const fits = (list) => { const sum = list.reduce((s, g) => s + ratio(g), 0); const hgt = Math.min((room - 20 * (list.length - 1)) / sum, 380); return hgt >= 170 && list.every((g) => ratio(g) * hgt >= Math.min(g.m.need, room) * 0.97) ? hgt : 0; };
          while (b < group.length && b - a < 3 && fits(group.slice(a, b + 1))) b++;
          const list = group.slice(a, b); a = b;
          if (list.length === 1) { if (gal) { place(list[0], max, true); list[0].done = mine; } continue; }
          const row = document.createElement('div'); row.className = 'pp-picrow'; if (!gal && top) row.classList.add('out');
          const hgt = fits(list); list[0].f.before(row);
          list.forEach((g) => { row.append(g.f); plain(g, 'pp-img-center', ratio(g) * hgt); g.done = mine; });
        }
        if (x.done === mine) continue;
      }
      place(x, max, false);
      x.done = mine;
    }

    function place(x, max, centre) {
      const { f, m } = x; const top = f.parentElement === root; const inner = f.parentElement.clientWidth || cw;
      const aspect = m.w / m.h; const need = Math.min(m.need, max); const out = top ? (wide - cw) / 2 : 0;
      const limit = Math.max(need, m.w * 1.25);
      const after = run(f.nextSibling, 'nextSibling'); const before = run(f.previousSibling, 'previousSibling');
      const cap = f.querySelector('figcaption');
      // First try a picture that also uses the page margin. Boxes (definitions, formulas) are
      // given a wrong width beside such a picture, so next to them it stays in the text column.
      for (const o of centre || aspect >= 2.6 ? [] : new Set([out, 0])) {
        const w = Math.max(need, Math.min(Math.sqrt(AREA * aspect), limit, inner + o - TEXT_MIN));
        if (w > inner + o - TEXT_MIN || w < 200) continue;
        const high = w / aspect + (cap ? textHeight(cap, w) : 0); const col = inner + o - w - 20;
        const sum = (l) => l.reduce((s, n) => s + textHeight(n, col), 0);
        let use = null; let lift = null;
        if (sum(after) >= high * 0.7) use = after;
        else {
          const add = []; let have = sum(after);
          for (const n of before) { add.push(n); have += textHeight(n, col); if (have >= high * 0.85) break; }
          if (add.length && have >= high * 0.7) { lift = add[add.length - 1]; use = [...add.reverse(), ...after]; }
        }
        if (!use) continue;
        const beside = []; let h2 = 0;
        for (const n of use) { if (h2 > high * 1.25) break; beside.push(n); h2 += textHeight(n, col); }
        if (o && beside.some((n) => n.matches('.pp-callout, .pp-formula, blockquote'))) continue;
        if (lift) lift.before(f);
        const s = beside.some((n) => n.matches('ul, ol')) ? 'right' : side;   // bullets need the left edge
        plain(x, `pp-img-${s} pp-flowpic`, w);
        if (o) f.style.setProperty(`margin-${s}`, OUT);
        // A long formula must not be cut off next to the picture.
        if (beside.some((n) => [n, ...n.querySelectorAll('.katex-display')].some((e) => e.scrollWidth > e.clientWidth + 2))) { if (lift) x.home.after(f); continue; }
        side = s === 'right' ? 'left' : 'right';
        beside.forEach((n) => taken.add(n));
        return;
      }
      const big = Math.min(max, Math.max(need, Math.min(Math.sqrt(AREA_CENTRE * aspect), m.w * 1.25, 520 * aspect)));
      plain(x, 'pp-img-center', big);
      f.style.marginLeft = `calc(50% - ${Math.round(big / 2)}px)`; f.style.marginRight = '0';
    }
    if (mark?.isConnected) window.scrollBy(0, mark.getBoundingClientRect().top - was);
  }

  let timer = 0;
  const ro = new ResizeObserver(() => { if (Math.abs(root.clientWidth - width) > 8) { clearTimeout(timer); timer = setTimeout(layout, width ? 180 : 0); } });
  ro.observe(root);
  // Letters and formulas can change size once: when their fonts or the maths arrive.
  const again = () => { if (width) layout(); };
  root.addEventListener('mathready', again);
  setTimeout(() => document.fonts?.status === 'loading' && document.fonts.ready.then(again), 400);
  return { reset, layout, stop: () => { ro.disconnect(); turn++; } };
}

const boxWidth = (el) => { if (!el) return 0; const s = getComputedStyle(el); return el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); };

// The block at the top of the screen, so the page does not jump when pictures move.
function topBlock(root) { return [...root.children].find((n) => !n.matches('figure') && n.getBoundingClientRect().bottom > 80) || null; }
