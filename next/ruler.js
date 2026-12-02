// The scrollbar as a measuring ruler down the right edge: a hairline with ticks every 2.5% of
// the page, longer ones every 10%, and a short tick and letter where each section starts. The
// thumb is a bracket spanning what's on screen; while you scroll or hover, a readout beside it
// gives the scroll position in px. Drag the bracket, or click the ruler to jump. The native
// scrollbar is hidden (home.css); keyboard, wheel and touch scrolling are untouched. Not shown
// on touch screens, which have their own overlay scrollbar.
(() => {
  if (matchMedia('(pointer: coarse)').matches) return;
  const root = document.documentElement;
  root.classList.add('has-ruler');

  const el = document.createElement('div');
  el.className = 'ruler';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<canvas></canvas><div class="ruler-thumb"><span class="ruler-read"></span></div>';
  document.body.append(el);
  const canvas = el.querySelector('canvas'), x = canvas.getContext('2d');
  const thumb = el.querySelector('.ruler-thumb'), read = el.querySelector('.ruler-read');
  const PAD = 14;                        // track inset top and bottom
  let H = 0, docH = 1, track = 1;

  const max = () => Math.max(1, docH - innerHeight);
  const go = y => {
    y = Math.max(0, Math.min(max(), y));
    if (window.siteLenis) window.siteLenis.scrollTo(y, { immediate: true });
    else window.scrollTo(0, y);
  };

  function draw() {
    H = innerHeight; docH = document.documentElement.scrollHeight; track = H - PAD * 2;
    const dpr = Math.min(2, devicePixelRatio || 1), W = 34;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    const cs = getComputedStyle(root);
    const rule = cs.getPropertyValue('--muted').trim() || '#888', ink = cs.getPropertyValue('--ink').trim();
    const line = W - 10.5;
    x.strokeStyle = rule; x.lineWidth = 1; x.globalAlpha = .55;
    x.beginPath(); x.moveTo(line, PAD); x.lineTo(line, H - PAD); x.stroke();
    for (let i = 0; i <= 40; i++) {
      const y = Math.round(PAD + track * i / 40) + .5, major = i % 4 === 0;
      x.globalAlpha = major ? .7 : .4;
      x.beginPath(); x.moveTo(line - (major ? 7 : 3.5), y); x.lineTo(line, y); x.stroke();
    }
    // Section starts: a short ink tick and the section's initial.
    x.globalAlpha = .85; x.fillStyle = ink; x.strokeStyle = ink;
    x.font = '500 8px "Geist Mono", ui-monospace, monospace'; x.textAlign = 'right'; x.textBaseline = 'middle';
    for (const s of document.querySelectorAll('[data-where]')) {
      const top = s.getBoundingClientRect().top + scrollY;
      const y = Math.round(PAD + track * Math.min(1, top / docH)) + .5;
      x.beginPath(); x.moveTo(line - 10, y); x.lineTo(line + 4, y); x.stroke();
      x.fillText(s.dataset.where[0], line - 12, y);
    }
    x.globalAlpha = 1;
    place();
  }

  let raf = 0, hideT = 0;
  function place() {
    raf = 0;
    const top = PAD + track * scrollY / docH, len = Math.max(18, track * innerHeight / docH);
    thumb.style.transform = `translateY(${top}px)`;
    thumb.style.height = len + 'px';
    read.textContent = `y ${Math.round(scrollY)}`;
  }
  addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(place);
    el.classList.add('live'); clearTimeout(hideT);
    hideT = setTimeout(() => el.classList.remove('live'), 900);
  }, { passive: true });
  addEventListener('resize', draw);
  new ResizeObserver(() => { if (Math.abs(document.documentElement.scrollHeight - docH) > 2) draw(); }).observe(document.body);
  new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  document.fonts?.ready.then(draw);
  draw();

  // Drag the bracket; click the ruler to centre the view there.
  let grab = null;
  thumb.addEventListener('pointerdown', e => {
    grab = { y: e.clientY, s: scrollY };
    thumb.setPointerCapture(e.pointerId); el.classList.add('held'); e.preventDefault(); e.stopPropagation();
  });
  thumb.addEventListener('pointermove', e => { if (grab) go(grab.s + (e.clientY - grab.y) * docH / track); });
  const drop = () => { grab = null; el.classList.remove('held'); };
  thumb.addEventListener('pointerup', drop); thumb.addEventListener('pointercancel', drop);
  el.addEventListener('pointerdown', e => {
    if (e.target !== canvas && e.target !== el) return;
    const f = (e.clientY - PAD) / track;
    if (window.siteLenis) window.siteLenis.scrollTo(f * docH - innerHeight / 2, { duration: 1 });
    else window.scrollTo({ top: f * docH - innerHeight / 2, behavior: 'smooth' });
  });
})();
