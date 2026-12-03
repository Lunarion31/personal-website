// The Listening card's time bar as a guitar string. Run the pointer across it (or click it)
// and it's plucked where you crossed: it rings in a few harmonics, shaped by where it was
// plucked, and dies away. The playhead dot rides the string. No sound, just the wobble.
(() => {
  const bar = document.querySelector('.np-bar');
  const fill = document.getElementById('np-fill');
  if (!bar || !fill) return;
  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));

  const canvas = document.createElement('canvas');
  canvas.className = 'np-string';
  canvas.setAttribute('aria-hidden', 'true');
  bar.append(canvas);
  bar.classList.add('strung');
  const x = canvas.getContext('2d');
  const H = 40, PAD = 8;               // PAD: room either side so the playhead isn't cut off at the ends                      // hit area and drawing height, centred on the wire
  let W = 0, dpr = 1;
  const size = () => {
    W = bar.clientWidth; dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round((W + PAD * 2) * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + PAD * 2 + 'px'; canvas.style.height = H + 'px';
    draw();
  };
  new ResizeObserver(size).observe(bar);

  // Modes of the string: each pluck adds sin(nπp)/n² to mode n (a plucked string's spectrum),
  // and each mode rings at n× the base frequency and dies away, the high ones faster.
  const MODES = 7, F = 7.5;          // visual base frequency, Hz (slowed down so you can see it)
  const amp = new Float32Array(MODES + 1), phase = new Float32Array(MODES + 1);
  let last = 0, raf = 0;
  function pluck(p, strength) {
    if (reduced) strength *= .4;
    for (let n = 1; n <= MODES; n++) {
      amp[n] = amp[n] * Math.cos(phase[n]) + strength * Math.sin(n * Math.PI * p) / (n * n);
      phase[n] = 0;
    }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function tick(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    let energy = 0;
    for (let n = 1; n <= MODES; n++) {
      phase[n] += 2 * Math.PI * F * n * dt;
      amp[n] *= Math.exp(-(1.6 + n * 1.1) * dt);
      energy += Math.abs(amp[n]);
    }
    draw();
    raf = energy > .02 ? requestAnimationFrame(tick) : (amp.fill(0), draw(), 0);
  }
  const at = u => { let y = 0; for (let n = 1; n <= MODES; n++) y += amp[n] * Math.cos(phase[n]) * Math.sin(n * Math.PI * u); return y; };

  function draw() {
    if (!W) return;
    const cs = getComputedStyle(bar);
    const ink = cs.getPropertyValue('--ink').trim() || '#ece9e2', rule = cs.getPropertyValue('--rule').trim() || '#2e2c28';
    const f = Math.min(1, Math.max(0, parseFloat(fill.style.width) / 100 || 0));
    x.setTransform(dpr, 0, 0, dpr, PAD * dpr, 0);
    x.clearRect(-PAD, 0, W + PAD * 2, H);
    const mid = H / 2, steps = Math.max(24, Math.round(W / 4));
    const line = (u0, u1, color, w) => {
      x.beginPath();
      for (let s = 0; s <= steps; s++) {
        const u = u0 + (u1 - u0) * s / steps;
        s ? x.lineTo(u * W, mid + at(u)) : x.moveTo(u * W, mid + at(u));
      }
      x.strokeStyle = color; x.lineWidth = w; x.stroke();
    };
    line(0, 1, rule, 1);
    if (f > 0) line(0, f, ink, 1);
    // End ticks (the bridge and the nut) and the playhead riding the string.
    x.fillStyle = ink;
    x.fillRect(0, mid - 4.5, 1, 9); x.fillRect(W - 1, mid - 4.5, 1, 9);
    x.beginPath(); x.arc(f * W, mid + at(f), 4.5, 0, Math.PI * 2); x.fill();
  }
  // Keep the dot in step with the time (media.js moves the fill's width once a second).
  new MutationObserver(() => { if (!raf) draw(); }).observe(fill, { attributes: true, attributeFilter: ['style'] });
  new MutationObserver(() => { if (!raf) draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // Pluck when the pointer crosses the wire; faster crossings pluck harder.
  let prev = null;
  canvas.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect(), y = e.clientY - r.top - H / 2, t = e.timeStamp;
    if (prev && Math.sign(y) !== Math.sign(prev.y) && prev.y !== 0) {
      const speed = Math.abs(y - prev.y) / Math.max(8, t - prev.t);     // px per ms
      const p = Math.min(.97, Math.max(.03, (e.clientX - r.left - PAD) / W));
      pluck(p, Math.min(9, 2.5 + speed * 14) * Math.sign(prev.y) * -1);
    }
    prev = { y, t };
  });
  canvas.addEventListener('pointerleave', () => { prev = null; });
  canvas.addEventListener('pointerdown', e => {
    const r = canvas.getBoundingClientRect();
    pluck(Math.min(.97, Math.max(.03, (e.clientX - r.left - PAD) / W)), 7);
  });

})();
