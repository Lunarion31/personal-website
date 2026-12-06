// Dust that never settled: a sparse scatter of grains left over from the creation, drifting across
// the whole page in a few depth layers (nearer ones move more with the scroll). A moving pointer
// stirs nearby grains along its path. Graphite on paper; faint glints in dark mode. Hidden on the
// black landing; fades in once the site has formed. Still under reduced motion.
(() => {
  const root = document.documentElement;
  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  const canvas = document.createElement('canvas');
  canvas.className = 'ambient';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const x = canvas.getContext('2d');

  let W = 0, H = 0, dpr = 1, N = 0;
  let gx, gy, vx, vy, z, s, ph;
  function seed() {
    W = innerWidth; H = innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    N = Math.round(Math.min(320, Math.max(110, W * H / 5200)));
    gx = new Float32Array(N); gy = new Float32Array(N); vx = new Float32Array(N); vy = new Float32Array(N);
    z = new Float32Array(N); s = new Float32Array(N); ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      gx[i] = Math.random() * W; gy[i] = Math.random() * H;
      z[i] = [.25, .55, 1][(Math.random() * 3) | 0];          // depth: far, middle, near
      s[i] = (.6 + Math.random() * 1.1) * (.6 + z[i] * .6);
      ph[i] = Math.random() * 100;
    }
  }
  addEventListener('resize', () => { if (N) seed(); }, { passive: true });

  // Pointer gusts.
  let mx = -1e4, my = -1e4, pvx = 0, pvy = 0, lastMove = 0;
  addEventListener('pointermove', e => {
    const now = performance.now();
    if (mx > -1e3 && now - lastMove < 80) {
      const k = 1000 / Math.max(8, now - lastMove);
      pvx = pvx * .5 + (e.clientX - mx) * k * .5; pvy = pvy * .5 + (e.clientY - my) * k * .5;
    }
    mx = e.clientX; my = e.clientY; lastMove = now;
  }, { passive: true });

  const frameReady = window.makeFrameGate();
  let lastY = scrollY, last = 0, fade = 0;
  function tick(now) {
    if (!frameReady(now, 30)) { requestAnimationFrame(tick); return; }
    const dt = Math.min(.05, last ? (now - last) / 1000 : .016); last = now;
    const t = now / 1000;
    const hidden = root.classList.contains('pre') || root.classList.contains('forming');
    fade += ((hidden ? 0 : 1) - fade) * (1 - Math.exp(-(hidden ? 20 : 1.4) * dt));
    const dy = scrollY - lastY; lastY = scrollY;
    x.clearRect(0, 0, W, H);
    if (fade > .01) {
      pvx *= .9; pvy *= .9;
      const gust = Math.hypot(pvx, pvy), R = 110, R2 = R * R;
      const drag = Math.exp(-1.6 * dt);
      for (let i = 0; i < N; i++) {
        // Scroll parallax: near grains travel with the page more than far ones.
        gy[i] -= dy * z[i] * .6;
        if (!reduced) {
          // A slow, lazy drift: a little wander plus a faint upward float.
          vx[i] = vx[i] * drag + Math.sin(t * .13 + ph[i]) * 2.2 * dt;
          vy[i] = vy[i] * drag + (Math.cos(t * .11 + ph[i] * 1.7) * 2 - 1.1) * dt;
          if (gust > 140) {
            const ddx = gx[i] - mx, ddy = gy[i] - my, d2 = ddx * ddx + ddy * ddy;
            if (d2 < R2) { const f = (1 - Math.sqrt(d2) / R) * .02 * z[i]; vx[i] += pvx * f; vy[i] += pvy * f; }
          }
          gx[i] += vx[i] * dt * 18 * z[i]; gy[i] += vy[i] * dt * 18 * z[i];
        }
        // Wrap around the screen edges.
        if (gx[i] < -10) gx[i] += W + 20; else if (gx[i] > W + 10) gx[i] -= W + 20;
        if (gy[i] < -10) gy[i] += H + 20; else if (gy[i] > H + 10) gy[i] -= H + 20;
      }
      const dark = root.dataset.theme === 'dark';
      x.fillStyle = dark ? '#ece9e2' : '#1a1915';
      // Batch by depth so it's three fills, not hundreds.
      for (const depth of [.25, .55, 1]) {
        x.globalAlpha = fade * (dark ? .55 : .42) * (.5 + depth * .5);
        x.beginPath();
        for (let i = 0; i < N; i++) {
          if (z[i] !== depth) continue;
          const tw = .75 + .25 * Math.sin(t * 1.7 + ph[i] * 3);      // a faint twinkle
          const r = s[i] * .5 * tw;
          x.moveTo(gx[i] + r, gy[i]); x.arc(gx[i], gy[i], r, 0, Math.PI * 2);
        }
        x.fill();
      }
      x.globalAlpha = 1;
    }
    requestAnimationFrame(tick);
  }
  const ready = () => !root.classList.contains('pre') && !root.classList.contains('forming');
  function start() {
    seed();
    lastY = scrollY;
    requestAnimationFrame(tick);
  }
  if (ready()) start();
  else new MutationObserver((_, observer) => {
    if (!ready()) return;
    observer.disconnect();
    start();
  }).observe(root, { attributes: true, attributeFilter: ['class'] });
})();
