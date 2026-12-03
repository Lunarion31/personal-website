// Construction lines: faint drafting geometry measured from the real layout, as if the page were
// still on the drawing board. Each section's lines draw themselves in when it scrolls into view.
//  - Work: a baseline rule under the heading, ticked on the page's drafting grid and labelled with
//    its real font size, and the golden-
//    section construction over the Spark card, whose 16:10 shape is nearly the golden ratio.
//  - Cards: a lettered callout on each drawing (A–D) describing what it is; these live inside each
//    card, so they ride along with its scroll parallax.
//  - About: baselines under each line of the statement, line numbers in the margin, a dimension
//    line measuring its width, a note on its type, and a title block like an engineering drawing's.
//  - Sheet markers: a circled sheet number by each section heading, as in a drawing set.
// Lines over the black cards are drawn light; everything on the paper is drawn in ink.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  const made = new Map();   // section → { svg, drawn }

  function svgFor(section) {   // any container: a section, or a card
    let entry = made.get(section);
    if (!entry) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'construct');
      svg.setAttribute('aria-hidden', 'true');
      section.prepend(svg);
      entry = { svg, drawn: false };
      made.set(section, entry);
      new IntersectionObserver(([e], io) => {
        if (!e.isIntersecting) return;
        entry.drawn = true; svg.classList.add('drawn'); io.disconnect();
      }, { threshold: .15 }).observe(section);
    }
    entry.svg.replaceChildren();
    if (entry.drawn || reduced) entry.svg.classList.add('drawn', 'instant');
    return entry.svg;
  }

  // A small drawing kit. Every stroke gets pathLength=1 so it can draw itself in.
  function kit(svg, section) {
    const sr = section.getBoundingClientRect();
    svg.setAttribute('width', sr.width); svg.setAttribute('height', sr.height);
    svg.setAttribute('viewBox', `0 0 ${sr.width} ${sr.height}`);
    let n = 0;
    const delay = el => { el.style.setProperty('--d', (n++ * .045).toFixed(3) + 's'); return el; };
    const add = (tag, attrs, cls = 'ink') => {
      const el = document.createElementNS(NS, tag);
      for (const k in attrs) el.setAttribute(k, attrs[k]);
      el.setAttribute('class', cls);
      if (tag !== 'text') el.setAttribute('pathLength', '1');
      svg.append(delay(el));
      return el;
    };
    return {
      rel: el => { const r = el.getBoundingClientRect(); return { x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height }; },
      W: sr.width, H: sr.height,
      line: (x1, y1, x2, y2, cls) => add('line', { x1, y1, x2, y2 }, cls),
      path: (d, cls) => add('path', { d, fill: 'none' }, cls),
      circle: (cx, cy, r, cls) => add('circle', { cx, cy, r, fill: 'none' }, cls),
      text: (x, y, s, anchor = 'start', cls = 'label') => { const t = add('text', { x, y, 'text-anchor': anchor }, cls); t.textContent = s; return t; },
      tw: s => s.length * 6.1,   // Geist Mono at 10px is about 6.1px a character
    };
  }

  function work() {
    const section = document.getElementById('work');
    if (!section) return;
    const svg = svgFor(section), k = kit(svg, section);
    // Baseline rule under the heading, with ticks and its real type size.
    const title = section.querySelector('.section-title');
    if (title) {
      const r = k.rel(title), y = r.y + r.h + 10;
      k.line(0, y, k.W, y);
      // Ticks on the drafting grid: one per 24px cell, taller on the 96px major lines.
      const g = parseFloat(getComputedStyle(section).paddingLeft) || 0, x0 = g - Math.floor(g / 24) * 24;
      for (let x = x0, i = Math.round((x0 - g) / 24); x <= k.W; x += 24, i++) k.line(x, y - (i % 4 === 0 ? 7 : 3), x, y);
      const cs = getComputedStyle(title);
      k.text(r.x + r.w + 14, y - 12, `Geist ${cs.fontWeight} / ${Math.round(parseFloat(cs.fontSize))}px`);
      sheet(k, r.x + 11, r.y - 30, '02', 'Sheet 02 of 04, selected work');
    }
    // Golden-section construction over the Spark card.
    const media = section.querySelector('.tile .tile-media');
    if (media) {
      const m = k.rel(media), O = 26;
      // Outer rectangle, with the draftsman's overshoot past each corner (on paper, so in ink).
      k.line(m.x - O, m.y, m.x, m.y); k.line(m.x + m.w, m.y, m.x + m.w + O, m.y);
      k.line(m.x - O, m.y + m.h, m.x, m.y + m.h); k.line(m.x + m.w, m.y + m.h, m.x + m.w + O, m.y + m.h);
      k.line(m.x, m.y - O, m.x, m.y); k.line(m.x + m.w, m.y - O, m.x + m.w, m.y);
      k.line(m.x, m.y + m.h, m.x, m.y + m.h + O); k.line(m.x + m.w, m.y + m.h, m.x + m.w, m.y + m.h + O);
      // Cut squares off in turn (left, top, right, bottom...) and arc a quarter circle through each.
      let x = m.x, y = m.y, w = m.w, h = m.h, d = '';
      for (let step = 0; step < 9; step++) {
        const s = Math.min(w, h), dir = step % 4;
        if (s < 3) break;
        if (dir === 0) { k.line(x + s, y, x + s, y + h, 'lite'); d += `${step ? 'L' : 'M'}${x},${y + s} A${s},${s} 0 0 1 ${x + s},${y} `; x += s; w -= s; }
        else if (dir === 1) { k.line(x, y + s, x + w, y + s, 'lite'); d += `L${x},${y} A${s},${s} 0 0 1 ${x + s},${y + s} `; y += s; h -= s; }
        else if (dir === 2) { k.line(x + w - s, y, x + w - s, y + h, 'lite'); d += `L${x + w},${y} A${s},${s} 0 0 1 ${x + w - s},${y + s} `; w -= s; }
        else { k.line(x, y + h - s, x + w, y + h - s, 'lite'); d += `L${x + w},${y + h} A${s},${s} 0 0 1 ${x},${y + h - s} `; h -= s; }
      }
      k.path(d, 'lite spiral');
      k.circle(x + w / 2, y + h / 2, 2.5, 'lite');
      k.text(m.x + m.w, m.y - 10, `${Math.round(m.w)} × ${Math.round(m.h)}   16 : 10 ≈ φ`, 'end');
    }
  }

  function about() {
    const section = document.getElementById('about');
    const stmt = document.getElementById('about-statement');
    if (!section || !stmt) return;
    const svg = svgFor(section), k = kit(svg, section);
    const s = k.rel(stmt);
    // Find the statement's lines from its words (or from a text range if it isn't split up).
    const boxes = stmt.querySelectorAll('.w').length
      ? [...stmt.querySelectorAll('.w')].map(el => k.rel(el))
      : (() => { const r = document.createRange(); r.selectNodeContents(stmt); const sr = section.getBoundingClientRect(); return [...r.getClientRects()].map(b => ({ x: b.left - sr.left, y: b.top - sr.top, w: b.width, h: b.height })); })();
    const lines = [];
    for (const b of boxes) {
      const bottom = Math.round(b.y + b.h);
      const line = lines.find(l => Math.abs(l.bottom - bottom) < 6);
      if (line) { line.right = Math.max(line.right, b.x + b.w); } else lines.push({ bottom, h: b.h, right: b.x + b.w });
    }
    lines.sort((a, b) => a.bottom - b.bottom);
    lines.forEach((l, i) => {
      const base = l.bottom - l.h * .2;
      k.line(s.x, base, Math.min(k.W, l.right + 40), base);
      if (s.x >= 30) k.text(s.x - 8, base, String(i + 1).padStart(2, '0'), 'end');   // only where the margin has room
    });
    // A note on the statement's type, after the first line that has room for it (never over the
    // words); if none has room, above the statement.
    if (lines.length) {
      const cs = getComputedStyle(stmt);
      const note = `Geist ${cs.fontWeight} / ${Math.round(parseFloat(cs.fontSize))}px, ${lines.length} lines`;
      const room = l => l.right + 52 + k.tw(note) <= k.W - 20;
      const at = lines.find(room);
      if (at) k.text(at.right + 52, at.bottom - at.h * .2 - 6, note, 'start', 'strong');
      else k.text(s.x, s.y - 12, note, 'start', 'strong');
    }
    // Sheet marker beside the section label.
    const lab = section.querySelector('.about-label');
    if (lab) {
      // Measure the word itself; the label element spans the whole row.
      const range = document.createRange(); range.selectNodeContents(lab);
      const rr = range.getBoundingClientRect(), sr = section.getBoundingClientRect();
      sheet(k, rr.right - sr.left + 24, rr.top - sr.top + rr.height / 2, '03', 'Sheet 03 of 04, about');
    }
    // Title block, bottom right, like the box on an engineering drawing.
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    // It sits in the bottom padding, below everything in the section (on a phone the side column
    // stacks under the statement, so the block goes under that, never on top of the button).
    const pad = parseFloat(getComputedStyle(section).paddingRight) || 24;
    const bh = 6 * 19, contentBottom = Math.max(...[...section.children].filter(el => !el.matches('svg.construct')).map(el => k.rel(el)).map(r => r.y + r.h));
    const by = Math.max(k.H - 40 - bh, contentBottom + 32);
    if (by + bh <= k.H - 8) titleBlock(k, Math.max(pad, k.W - pad - 300), by, [
      ['Drawing', 'jamie, portfolio'], ['Sheet', '03 of 04'], ['Scale', '1 : 1'],
      ['Units', 'px'], ['Drawn', 'J.'], ['Date', today],
    ]);
    // Dimension line above the statement.
    const y = s.y - 20;
    k.line(s.x, y, s.x + s.w, y); k.line(s.x, y - 5, s.x, y + 5); k.line(s.x + s.w, y - 5, s.x + s.w, y + 5);
    k.text(s.x + s.w / 2, y - 8, `${Math.round(s.w)} px`, 'middle');
  }

  // A circled sheet number with a note beside it.
  function sheet(k, x, y, num, note) {
    k.circle(x, y, 11);
    k.text(x, y + 3.5, num, 'middle', 'strong');
    k.text(x + 18, y + 3.5, note);
  }

  // Lettered callouts on the card drawings, describing each one.
  // Figure labels: what the drawing is and how many grains it has. Short, like a drafting sheet.
  const NOTES = {
    sphere: (n) => ({ at: [.34, .3],  text: `Fig. A  Sphere, ${n} grains` }),
    galaxy: (n) => ({ at: [.5, .5],   text: `Fig. B  Spiral, 3 arms, ${n} grains` }),
    captcha: (n) => ({ at: [.17, .33], text: `Fig. C  Human check, ${n} grains` }),
    torus:  (n) => ({ at: [.3, .42],  text: `Fig. D  Torus, r 1 : 0.42, ${n} grains` }),
  };
  function cards() {
    for (const tile of document.querySelectorAll('#work .tile')) {
      const media = tile.querySelector('[data-dust]');
      const note = media && NOTES[media.dataset.dust];
      if (!note) continue;
      const { at, text } = note(Number(media.dataset.grains || 0).toLocaleString('en-US'));
      const svg = svgFor(tile), k = kit(svg, tile), m = k.rel(media);
      const tx = m.x + m.w * at[0], ty = m.y + m.h * at[1];
      const lift = 30, shelf = m.y - lift, len = k.tw(text) + 14;
      // Leader: light over the drawing, ink once it's on the paper; then a shelf for the note.
      k.circle(tx, ty, 2.4, 'lite');
      k.line(tx, ty, tx, m.y, 'lite');
      k.line(tx, m.y, tx, shelf);
      // Run the shelf right if there's room, else left; on a narrow card, start it at the card's edge.
      if (tx + len <= m.x + m.w + 40) { k.line(tx, shelf, tx + len, shelf); k.text(tx + 6, shelf - 6, text, 'start', 'strong'); }
      else if (tx - len >= m.x - 40) { k.line(tx, shelf, tx - len, shelf); k.text(tx - 6, shelf - 6, text, 'end', 'strong'); }
      else { k.line(Math.min(tx, m.x), shelf, Math.max(tx, m.x + len), shelf); k.text(m.x + 6, shelf - 6, text, 'start', 'strong'); }
    }
  }

  function titleBlock(k, x, y, rows) {
    const rh = 19, cw = 74, w = 300, h = rows.length * rh;
    k.line(x, y, x + w, y, 'block'); k.line(x, y + h, x + w, y + h, 'block');
    k.line(x, y, x, y + h, 'block'); k.line(x + w, y, x + w, y + h, 'block');
    k.line(x + cw, y, x + cw, y + h, 'block');
    rows.forEach(([label, value], i) => {
      if (i) k.line(x, y + i * rh, x + w, y + i * rh, 'block');
      k.text(x + 8, y + i * rh + 13, label);
      k.text(x + cw + 8, y + i * rh + 13, value, 'start', 'strong');
    });
  }

  function build() { work(); cards(); about(); }
  let timer;
  const rebuild = () => { clearTimeout(timer); timer = setTimeout(build, 180); };
  (document.fonts?.ready || Promise.resolve()).then(() => requestAnimationFrame(build));
  addEventListener('resize', rebuild, { passive: true });
  // The statement gets split into words by home.js; rebuild once that's happened.
  setTimeout(build, 900);
})();
