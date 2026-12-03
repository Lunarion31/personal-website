// The email dial: a knurled thumbwheel beside the big address, like the side knob on a
// mechanical counter. Each letter of the address sits on its own drum.
//  - hover the address or the knob: the knob gives a few degrees and the drums lean with it, showing a sliver of
//    the next address;
//  - drag up or down: the knob turns with the pointer and the drums follow; each notch rolls
//    the address over to the next one, letter by letter; let go and it settles on the notch;
//  - scroll wheel over the knob, arrow keys, or a click/tap step one address at a time.
// "Click to copy", "open your mail app" and the counter follow whichever address is showing.
// On narrow screens the type shrinks so the longest address still fits on one line.
(() => {
  const email = document.getElementById('email');
  const knob = document.getElementById('knob');
  if (!email || !knob) return;
  const list = (email.dataset.emails || email.dataset.copy).split(/\s+/).filter(Boolean);
  const drums = email.querySelector('.drums');
  const open = document.getElementById('email-open');
  const count = document.getElementById('dial-count');
  const status = document.getElementById('email-status');
  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  const NOTCH = 44;               // px of drag per address
  let at = 0;

  // One drum per character position, as many as the longest address needs. A drum with no
  // letter for this address folds to zero width.
  const max = Math.max(...list.map(a => a.length));
  const cells = [];
  drums.replaceChildren();
  drums.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'sr-only';
  email.append(label);
  const measure = document.createElement('span');
  measure.className = 'drum-measure';
  email.append(measure);
  const widths = new Map();
  const widthOf = ch => {
    if (!ch) return 0;
    if (!widths.has(ch)) { measure.textContent = ch; widths.set(ch, measure.getBoundingClientRect().width); }
    return widths.get(ch);
  };
  for (let i = 0; i < max; i++) {
    const d = document.createElement('span');
    d.className = 'drum';
    const face = document.createElement('span');
    face.className = 'face';
    d.append(face);
    drums.append(d);
    cells.push({ d, face, ch: '' });
  }
  function paint(i, ch) {
    const c = cells[i];
    c.ch = ch; c.face.textContent = ch || '';
    c.d.style.width = widthOf(ch) + 'px';
  }
  list[0].split('').forEach((ch, i) => paint(i, ch));
  for (let i = list[0].length; i < max; i++) paint(i, '');
  const sync = () => {
    const a = list[at];
    email.dataset.copy = a; email.href = 'mailto:' + a;
    if (open) open.href = 'mailto:' + a;
    label.textContent = a;
    if (count && list.length > 1) count.textContent = ` · ${at + 1} / ${list.length}`;
  };
  sync();
  // Fit: shrink the type until the longest address and the knob fit on one line (phones).
  const dial = email.closest('.dial');
  function fit() {
    dial.style.fontSize = '';
    widths.clear();
    const longest = Math.max(...list.map(a => [...a].reduce((w, ch) => w + widthOf(ch), 0)));
    const ps = getComputedStyle(dial.parentElement);
    const room = dial.parentElement.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight) - knob.getBoundingClientRect().width - parseFloat(getComputedStyle(dial).columnGap) - 4;
    if (longest > room) { dial.style.fontSize = parseFloat(getComputedStyle(dial).fontSize) * room / longest + 'px'; widths.clear(); }
    cells.forEach((c, i) => paint(i, c.ch));
  }
  fit();
  // Fonts change the letter widths; measure again once they're in, and on resize.
  document.fonts?.ready.then(fit);
  let fitT = 0;
  addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(fit, 150); });

  // Roll every drum to the letters of address n. dir 1 rolls upward (next), -1 downward.
  function roll(n, dir) {
    at = (n + list.length) % list.length;
    const word = list[at];
    cells.forEach((c, i) => {
      const ch = word[i] || '';
      if (ch === c.ch && !c.face.dataset.lean) return;
      const delay = reduced ? 0 : i * 22;
      if (reduced) { paint(i, ch); return; }
      const next = document.createElement('span');
      next.className = 'face';
      next.textContent = ch;
      c.d.append(next);
      const from = c.face, ease = 'cubic-bezier(.3, 1.4, .5, 1)';   // a little overshoot, like a detent
      const lean = parseFloat(from.dataset.lean || 0);
      from.animate([{ transform: `translateY(${lean}%)` }, { transform: `translateY(${-105 * dir}%)` }], { duration: 420, delay, easing: ease, fill: 'forwards' });
      next.animate([{ transform: `translateY(${105 * dir + lean}%)` }, { transform: 'translateY(0)' }], { duration: 420, delay, easing: ease, fill: 'forwards' })
        .finished.then(() => { from.remove(); next.getAnimations().forEach(a => a.cancel()); }).catch(() => {});
      c.face = next; c.ch = ch;
      c.d.style.transitionDelay = delay + 'ms';
      c.d.style.width = widthOf(ch) + 'px';
    });
    sync();
    status.textContent = 'Click to copy';
  }

  // Lean: how far the drums (and knob) are turned towards the next notch, -1..1.
  let turn = 0, base = 0;
  function lean(t) {
    turn = t;
    knob.style.setProperty('--turn', t);
    cells.forEach((c, i) => {
      if (reduced) return;
      const v = (-t * 26).toFixed(1);
      c.face.dataset.lean = v;
      c.face.style.transition = dragging ? 'none' : `transform .35s cubic-bezier(.3, 1.4, .5, 1) ${i * 12}ms`;
      c.face.style.transform = `translateY(${v}%)`;
    });
  }
  const clearLean = () => {
    cells.forEach(c => { delete c.face.dataset.lean; c.face.style.transform = ''; c.face.style.transition = ''; });
  };
  // The knob's knurling scrolls with the total distance turned, so it looks like it spins.
  let spun = 0;
  const spin = d => { spun += d; knob.style.setProperty('--spin', spun.toFixed(1) + 'px'); };

  function step(dir) {
    if (list.length < 2) return;
    clearLean();
    roll(at + dir, dir);
    spin(-dir * NOTCH * .5);
    knob.classList.remove('kick'); void knob.offsetWidth; knob.classList.add('kick');
  }

  // Hover: a small give, as if the drums have a bit of play.
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  // The whole dial (the address and the knob) responds, so hovering the name nudges the knob too.
  for (const el of [email, knob]) {
    el.addEventListener('pointerenter', () => { if (fine.matches && !dragging) lean(.22); });
    el.addEventListener('pointerleave', e => {
      if (dragging || (e.relatedTarget && (email.contains(e.relatedTarget) || knob.contains(e.relatedTarget)))) return;
      lean(0); setTimeout(() => { if (!dragging && !turn) clearLean(); }, 400);
    });
  }

  // Drag: up rolls to the next address, down to the previous.
  let dragging = false, startY = 0, lastY = 0, moved = false;
  knob.addEventListener('pointerdown', e => {
    if (e.button) return;
    dragging = true; moved = false; startY = lastY = e.clientY; base = 0;
    knob.setPointerCapture(e.pointerId);
    knob.classList.add('held'); document.documentElement.classList.add('dialing');
    e.preventDefault();
  });
  knob.addEventListener('pointermove', e => {
    if (!dragging) return;
    spin(e.clientY - lastY); lastY = e.clientY;
    const t = (startY - e.clientY) / NOTCH - base;
    if (Math.abs(startY - e.clientY) > 4) moved = true;
    if (t >= .5) { base += 1; step(1); return lean(t - 1); }
    if (t <= -.5) { base -= 1; step(-1); return lean(t + 1); }
    lean(t);
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    knob.classList.remove('held'); document.documentElement.classList.remove('dialing');
    lean((knob.matches(':hover') || email.matches(':hover')) && fine.matches ? .22 : 0);
  };
  knob.addEventListener('pointerup', release);
  knob.addEventListener('pointercancel', release);
  // A click (or tap) without a drag steps to the next address.
  knob.addEventListener('click', e => { if (moved) { moved = false; return; } step(1); });

  // Scroll wheel over the knob, one address per gesture.
  let wheelT = 0, acc = 0;
  knob.addEventListener('wheel', e => {
    e.preventDefault();
    acc += e.deltaY;
    if (Math.abs(acc) < 30 || performance.now() < wheelT) return;
    step(acc > 0 ? 1 : -1); acc = 0; wheelT = performance.now() + 380;
  }, { passive: false });

  knob.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });
})();
