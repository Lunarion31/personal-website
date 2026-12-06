// Drafting dimensions on the page itself, faint, like marks left on the drawing.
//  - A few elements draw their own dimension lines as they scroll into view: the line runs out
//    from the middle, the ticks land, the reading counts up, then the whole thing settles faint.
//  - Hover anything else for a moment (fine pointers only) and its width and height are drawn round it.
// Both live in one fixed SVG overlay and follow their elements, so parallax and resizes stay honest.
(() => {
  const root = document.documentElement;
  const fine = matchMedia('(pointer: fine)').matches;
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || root.classList.contains('calm-motion');
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'dims');
  svg.setAttribute('aria-hidden', 'true');
  document.body.append(svg);
  const mk = (tag, cls, parent) => { const e = document.createElementNS(NS, tag); if (cls) e.setAttribute('class', cls); parent.append(e); return e; };
  const set = (el, a) => { for (const k in a) el.setAttribute(k, a[k]); };

  // [selector, sides]: w = width above it, h = height to its left.
  const PICKS = [
    ['#flap-board .board', 'w'],
    ['#work-title', 'w'],
    ['.badges', 'w'],
    ['#np-cover', 'wh'],
    ['#pl-pull', 'h'],
    ['#game-list', 'h'],
  ];
  const GAP = 14, DRAW = 900, COUNT = 1100;

  // One dimension: a line with end ticks, two extension lines, and a reading.
  function dim(cls) {
    const g = mk('g', 'dim ' + cls, svg);
    const d = { g, line: mk('line', 'd-line', g), ea: mk('line', 'd-ext', g), eb: mk('line', 'd-ext', g),
      ta: mk('line', 'd-tick', g), tb: mk('line', 'd-tick', g), text: mk('text', 'd-read', g), born: 0, shown: -1 };
    return d;
  }
  // Place a dimension along one side of a box. k (0–1) is how far it has drawn.
  function place(d, r, side, k, now) {
    const ease = 1 - (1 - k) ** 3;
    let len, ax, ay, bx, by, e1, e2, lx, ly, rot = 0;
    if (side === 'w') {
      len = r.width; const y = r.top - GAP, cx = r.left + len / 2, half = len / 2 * ease;
      ax = cx - half; bx = cx + half; ay = by = y;
      e1 = [r.left, r.top - 3, r.left, y - 5]; e2 = [r.right, r.top - 3, r.right, y - 5];
      lx = cx; ly = y - 6;
    } else {
      // Height goes on the left, unless the element hugs the left edge (the ruler lives there).
      const right = r.left < 60, s = right ? 1 : -1;
      len = r.height; const edge = right ? r.right : r.left, x = edge + s * GAP, cy = r.top + len / 2, half = len / 2 * ease;
      ay = cy - half; by = cy + half; ax = bx = x;
      e1 = [edge + s * 3, r.top, x + s * 5, r.top]; e2 = [edge + s * 3, r.bottom, x + s * 5, r.bottom];
      lx = x + s * 6; ly = cy; rot = right ? 90 : -90;
    }
    set(d.line, { x1: ax, y1: ay, x2: bx, y2: by });
    const ext = Math.min(1, Math.max(0, k * 3));            // extension lines drop in first
    set(d.ea, { x1: e1[0], y1: e1[1], x2: e1[0] + (e1[2] - e1[0]) * ext, y2: e1[1] + (e1[3] - e1[1]) * ext });
    set(d.eb, { x1: e2[0], y1: e2[1], x2: e2[0] + (e2[2] - e2[0]) * ext, y2: e2[1] + (e2[3] - e2[1]) * ext });
    const t = k > .92 ? 4 : 0;                               // architect's ticks land at the end
    set(d.ta, { x1: ax - t, y1: ay + t, x2: ax + t, y2: ay - t });
    set(d.tb, { x1: bx - t, y1: by + t, x2: bx + t, y2: by - t });
    const c = d.born ? Math.min(1, (now - d.born) / COUNT) : 1;
    const shown = Math.round(len * (1 - (1 - c) ** 2));
    if (shown !== d.shown) { d.text.textContent = shown + ' px'; d.shown = shown; }
    set(d.text, { x: lx, y: ly, transform: rot ? `rotate(${rot} ${lx} ${ly})` : '' });
  }

  /* ---------- Drawn in on scroll ---------- */
  const marks = [];
  for (const [sel, sides] of PICKS) {
    const el = document.querySelector(sel);
    if (!el) continue;
    for (const side of sides) marks.push({ el, side, d: dim('fixed'), seen: false, inView: false });
  }
  const io = new IntersectionObserver(entries => {
    for (const e of entries) for (const m of marks) if (m.el === e.target) {
      m.inView = e.isIntersecting;
      if (m.inView && !m.seen && !root.matches('.pre, .forming')) { m.seen = true; m.d.born = performance.now() + (m.side === 'h' ? 180 : 0); }
    }
    wake();
  }, { threshold: .35 });
  marks.forEach(m => io.observe(m.el));
  // The intro hides the site; anything already on screen draws once it has formed.
  addEventListener('hands-release', () => { for (const m of marks) if (m.inView && !m.seen) { m.seen = true; m.d.born = performance.now(); } wake(); });

  /* ---------- On hover ---------- */
  const hover = { w: dim('hover'), h: dim('hover'), el: null, at: 0, timer: 0 };
  const HOVERABLE = 'a, button, img, h1, h2, h3, p, li, label, input, textarea, .tile, .tile-media, .np-cover, figure';
  if (fine) {
    addEventListener('pointerover', e => {
      const el = e.target.closest?.(HOVERABLE);
      if (el === hover.el) return;
      clearTimeout(hover.timer);
      hover.el = null; svg.classList.remove('hovering');
      if (!el || root.matches('.pre, .forming, .measuring') || el.closest('.chrome, dialog, .palette')) return;
      if (marks.some(m => m.el === el)) return;            // already measured
      hover.timer = setTimeout(() => {
        hover.el = el; hover.at = performance.now();
        hover.w.born = hover.h.born = hover.at; hover.w.shown = hover.h.shown = -1;
        svg.classList.add('hovering'); wake();
      }, 450);
    }, { passive: true });
    document.addEventListener('pointerleave', () => { clearTimeout(hover.timer); hover.el = null; svg.classList.remove('hovering'); });
  }

  /* ---------- Frame loop: runs only while something visible needs placing ---------- */
  let raf = 0;
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);
  function frame(now) {
    raf = 0;
    const still = calm();
    let busy = false;
    for (const m of marks) {
      const on = m.seen && m.inView;
      m.d.g.classList.toggle('on', on);
      if (!on) continue;
      if (!still && now < m.d.born + COUNT + 700) busy = true;   // scroll and resize wake it otherwise
      const k = still ? 1 : Math.min(1, Math.max(0, (now - m.d.born) / DRAW));
      if (!still && now < m.d.born) { m.d.g.classList.remove('on'); continue; }
      m.d.g.classList.toggle('settled', k >= 1 && now - m.d.born > COUNT + 600);
      if (still) m.d.born = 0;
      place(m.d, m.el.getBoundingClientRect(), m.side, k, now);
    }
    if (hover.el) {
      busy = true;   // hovered things move (lifts, parallax), so follow them
      const r = hover.el.getBoundingClientRect();
      const k = still ? 1 : Math.min(1, (now - hover.at) / 380);
      if (still) hover.w.born = hover.h.born = 0;
      place(hover.w, r, 'w', k, now); place(hover.h, r, 'h', k, now);
      if (!document.contains(hover.el)) { hover.el = null; svg.classList.remove('hovering'); }
    }
    if (busy) raf = requestAnimationFrame(frame);
  }
  wake();
})();
