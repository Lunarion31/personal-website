(() => {
// Golden light over the watercolor meadow: slow sun rays, a hot little sun, glints catching dew, drifting pollen.
// Two canvases sit just above the painting: "warm" (soft-light) deepens the colour where light lands,
// "glow" (screen) adds the brilliance. painted-sky.js tells us where the sun is via the 'painted-sky' event.
const root = document.documentElement;
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const {hex = h => [255,211,148], css = (c, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`, blend = (a, b, u) => a.map((v,i) => v + (b[i]-v)*u), seeded} = window.lunarionPaint || {};

let sky = window.lunarionSky || null;
let warm = null, glow = null, wc, gc, rays = null, RL = 0, glints = [], motes = [];
let strength = 0, gold = [255,190,110], core = [255,240,205], W = 0, H = 0, DPR = 1;
let running = false, visible = true, raf = 0, T = 0, last = 0;

// How much light the hour deserves: strongest at dawn and golden hour, gentle at midday, none at night.
function lightFor(s) {
  const bell = (h, mu, sd) => Math.exp(-((h - mu) ** 2) / (2 * sd * sd));
  const golden = Math.max(bell(s.hour, 6.9, 1.4), bell(s.hour, 17.6, 1.7));
  return (1 - s.p.night) * (.5 + .5 * golden) * (s.dark ? .4 : 1);
}

function mount() {
  const meadow = document.querySelector('.painted-meadow');
  if (!sky || !meadow) { unmount(); return false; }
  if (!warm) {
    warm = document.createElement('canvas'); warm.className = 'painted-light warm';
    glow = document.createElement('canvas'); glow.className = 'painted-light glow';
    for (const c of [warm, glow]) c.setAttribute('aria-hidden', 'true');
    wc = warm.getContext('2d'); gc = glow.getContext('2d');
    io.observe(warm);
  }
  // Keep them directly above the painting, in its stacking context.
  if (meadow.nextSibling !== warm) meadow.after(warm, glow);
  return true;
}
function unmount() {
  stop();
  if (warm) { io.unobserve(warm); warm.remove(); glow.remove(); warm = glow = null; }
}

function build() {
  if (!mount()) return;
  W = sky.width; H = sky.height;
  DPR = Math.min(devicePixelRatio || 1, 1.5);
  for (const c of [warm, glow]) { c.width = Math.ceil(W * DPR); c.height = Math.ceil(H * DPR); c.style.height = H + 'px'; }
  wc.setTransform(DPR, 0, 0, DPR, 0, 0); gc.setTransform(DPR, 0, 0, DPR, 0, 0);

  strength = lightFor(sky);
  gold = blend(blend(sky.p.glow, [255, 168, 70], .35), sky.p.bloom[1] || sky.p.glow, .1);
  core = blend(sky.p.glow, [255, 246, 222], .6);
  const rand = seeded ? seeded(53) : Math.random;
  const lerp = (a, b, t) => a + (b - a) * t;

  // Rays: soft wedges fanning from the sun, painted once at half size (they're blurry anyway).
  RL = Math.hypot(W, H) * 1.1;
  rays = document.createElement('canvas'); rays.width = rays.height = Math.ceil(RL);
  const rc = rays.getContext('2d');
  rc.translate(RL / 2, RL / 2);
  rc.filter = 'blur(5px)';
  const n = 22;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + (rand() - .5) * .25;
    const down = Math.sin(a) > 0 ? 1 : .8;
    const w = lerp(.015, .07, rand()), len = (RL / 2) * lerp(.55, 1, rand()), al = lerp(.3, .85, rand()) * down;
    const g = rc.createRadialGradient(0, 0, 0, 0, 0, len);
    g.addColorStop(0, css(gold, al)); g.addColorStop(.35, css(gold, al * .5)); g.addColorStop(1, css(gold, 0));
    rc.fillStyle = g; rc.beginPath(); rc.moveTo(0, 0); rc.arc(0, 0, len, a - w / 2, a + w / 2); rc.closePath(); rc.fill();
  }

  // Glints and pollen live in the meadow, below the horizon.
  const top = sky.horizon + 30, span = Math.max(40, H * .9 - top);
  glints = Array.from({length: Math.round(W / 22)}, () => {
    const y = top + Math.pow(rand(), .8) * span, d = (y - top) / span;
    return {x: rand() * W, y, r: lerp(2.5, 7, d) * lerp(.7, 1.3, rand()), p: rand() * 100, s: lerp(.25, .6, rand())};
  });
  motes = Array.from({length: Math.round(W / 24)}, () => ({x: rand() * W, y: sky.horizon * .4 + rand() * (H * .85 - sky.horizon * .4), r: lerp(.6, 2, rand()), p: rand() * 6, s: lerp(4, 14, rand())}));

  last = performance.now();
  if (strength < .02) { stop(); wc.clearRect(0, 0, W, H); gc.clearRect(0, 0, W, H); return; }
  if (quiet.matches) { stop(); draw(0); } else start();
}

function drawRays(c, sx, sy, scale) {
  for (const [dir, base] of [[1, .85], [-1, .5]]) {
    c.save();
    c.globalAlpha = Math.min(1, (base + .18 * Math.sin(T * .17 * dir + (dir > 0 ? 0 : 2))) * scale);
    c.translate(sx, sy); c.rotate(dir * (.02 + Math.sin(T * .025) * .035));
    c.drawImage(rays, -RL, -RL, RL * 2, RL * 2);
    c.restore();
  }
}

function draw(dt) {
  T += dt;
  const {sunX: sx, sunY: sy} = sky, k = strength;
  wc.clearRect(0, 0, W, H); gc.clearRect(0, 0, W, H);

  // Warm layer: haze + rays, blended soft-light so colours deepen instead of washing out.
  const breathe = .55 + .12 * Math.sin(T * .13);
  let g = wc.createRadialGradient(sx, sy, 0, sx, sy, W * .8);
  g.addColorStop(0, css(gold, breathe * k)); g.addColorStop(.45, css(gold, breathe * .4 * k)); g.addColorStop(1, css(gold, 0));
  wc.fillStyle = g; wc.fillRect(0, 0, W, H);
  drawRays(wc, sx, sy, 1.6 * k);

  // Glow layer: a touch of luminance, the sun itself, glints, pollen.
  drawRays(gc, sx, sy, .3 * k);
  const R = 120;
  g = gc.createRadialGradient(sx, sy, 0, sx, sy, R);
  g.addColorStop(0, css(core, k)); g.addColorStop(.09, css(core, .85 * k)); g.addColorStop(.25, css(gold, .4 * k)); g.addColorStop(1, css(gold, 0));
  gc.fillStyle = g; gc.beginPath(); gc.arc(sx, sy, R, 0, Math.PI * 2); gc.fill();

  if (!quiet.matches) {
    for (const s of glints) {
      const f = Math.pow(Math.max(0, Math.sin(T * s.s + s.p)), 9) * k;
      if (f < .02) continue;
      const r = s.r * (.6 + f * .6);
      gc.save(); gc.translate(s.x, s.y); gc.rotate(.3);
      const gg = gc.createRadialGradient(0, 0, 0, 0, 0, r * 1.6);
      gg.addColorStop(0, css(core, f)); gg.addColorStop(.3, css(gold, f * .5)); gg.addColorStop(1, css(gold, 0));
      gc.fillStyle = gg; gc.beginPath(); gc.arc(0, 0, r * 1.6, 0, Math.PI * 2); gc.fill();
      gc.fillStyle = css(core, f * .9);
      for (let i = 0; i < 2; i++) {
        gc.rotate(Math.PI / 2);
        gc.beginPath(); gc.moveTo(-r * 3, 0); gc.quadraticCurveTo(0, -r * .12, r * 3, 0); gc.quadraticCurveTo(0, r * .12, -r * 3, 0); gc.fill();
      }
      gc.restore();
    }
    for (const m of motes) {
      m.x += (Math.sin(T * .3 + m.p) * 6 + 4) * dt; m.y -= m.s * .25 * dt + Math.sin(T * .7 + m.p) * .08;
      if (m.x > W + 10) m.x = -10;
      if (m.y < sky.horizon * .4) m.y = H * .85;
      gc.fillStyle = css(gold, (.4 + .4 * Math.sin(T * .9 + m.p)) * k);
      gc.beginPath(); gc.arc(m.x, m.y, m.r, 0, Math.PI * 2); gc.fill();
    }
  }
}

function tick(now) {
  if (!running) return;
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  draw(dt);
  raf = requestAnimationFrame(tick);
}
function start() {
  if (running || !visible || document.hidden || !warm || strength < .02 || quiet.matches) return;
  running = true; last = performance.now(); raf = requestAnimationFrame(tick);
}
function stop() { running = false; cancelAnimationFrame(raf); }

// Only animate while the masthead is on screen and the tab is open.
const io = new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); visible ? start() : stop(); });
document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
quiet.addEventListener?.('change', build);

// Follow the painting's slow parallax.
addEventListener('scroll', () => requestAnimationFrame(() => requestAnimationFrame(() => {
  if (!warm) return;
  const t = document.querySelector('.painted-meadow')?.style.transform || '';
  warm.style.transform = glow.style.transform = t;
})), {passive: true});

addEventListener('painted-sky', e => { sky = e.detail; build(); });
addEventListener('garden-route-mounted', () => requestAnimationFrame(() => { sky = window.lunarionSky; build(); }));
build();
})();
