(() => {
// Each section gets one watercolor bloom in its margin, painted behind the big numeral:
// a wash with a pooled rim, a second pigment bleeding in, a lighter backrun and a little granulation.
const kit = window.lunarionPaint;
if (!kit) return;
const {painter, seeded, hex, css, blend} = kit;
const root = document.documentElement;

// [main pigment, the pigment that bleeds into it] for light and dark paper.
const pigments = {
  languages: {light: ['#d98c98', '#efb98c'], dark: ['#9a4d66', '#a8683f']},
  setup:     {light: ['#8fae84', '#c9c37e'], dark: ['#4f7552', '#7c7a3e']},
  contact:   {light: ['#9c8cc7', '#d79bb0'], dark: ['#5e4f92', '#8f4c6b']},
  extras:    {light: ['#e0b36a', '#e59a7e'], dark: ['#8a6a2c', '#8f4f3c']},
  guestbook: {light: ['#86a9c4', '#b8a0cf'], dark: ['#3f6487', '#5e4f92']}
};
const spots = [
  {name: 'languages', find: () => document.getElementById('languages'), seed: 11},
  {name: 'setup',     find: () => document.getElementById('setup'), seed: 23},
  {name: 'contact',   find: () => document.getElementById('contact'), seed: 37},
  {name: 'extras',    find: () => document.querySelector('.right-sidebar .greeble'), seed: 41},
  {name: 'guestbook', find: () => document.querySelector('.right-sidebar .guestbook'), seed: 53}
];

function bloom(canvas, w, h, [main, bleed], seed, dark) {
  const s = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.ceil(w * s); canvas.height = Math.ceil(h * s);
  const ctx = canvas.getContext('2d'); ctx.setTransform(s, 0, 0, s, 0, 0);
  const rand = seeded(seed);
  const P = painter(w, h, rand, s);
  const A = hex(main), B = hex(bleed), boost = dark ? 1.35 : 1;
  const cx = w * .46, cy = h * .5, rx = w * .34, ry = h * .32;

  // 1. The first wash: many nearly clear layers, each with its own ragged edge, and a dried rim.
  P.glaze(ctx, P.blob(cx, cy, rx, ry, 20), A, {layers: 30, alpha: .045 * boost, spread: .22, rounds: 3, edge: true});
  // 2. Pigment pools toward the low side as the paper tilts.
  P.glaze(ctx, P.blob(cx + rx * .18, cy + ry * .28, rx * .62, ry * .5, 16), A, {layers: 14, alpha: .05 * boost, spread: .26, edge: false});
  // 3. A second pigment dropped in wet, bleeding into the first from one side.
  P.glaze(ctx, P.blob(cx + rx * .55, cy - ry * .25, rx * .5, ry * .55, 16), B, {layers: 16, alpha: .045 * boost, spread: .3, edge: true});
  // 4. A backrun: water creeping back into the drying wash leaves a pale, frilled bloom.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  P.glaze(ctx, P.blob(cx - rx * .28, cy - ry * .18, rx * .3, ry * .3, 14), [0, 0, 0], {layers: 6, alpha: .05, spread: .35, edge: false});
  ctx.restore();
  ctx.save();
  ctx.filter = 'blur(.8px)';
  P.trace(ctx, P.deform(P.blob(cx - rx * .28, cy - ry * .18, rx * .32, ry * .32, 14), 3, .3));
  ctx.strokeStyle = css(blend(A, dark ? [255, 240, 230] : [40, 20, 30], .25), .14); ctx.lineWidth = .9; ctx.stroke();
  ctx.restore();
  // 5. Granulation: pigment settling into the paper's tooth, densest where the wash pooled.
  for (let i = 0; i < 170; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * .92;
    const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
    ctx.fillStyle = css(blend(A, dark ? [20, 8, 16] : [40, 20, 30], .3), (.06 + rand() * .14) * boost);
    ctx.beginPath(); ctx.arc(x, y, .4 + rand() * .9, 0, 7); ctx.fill();
  }
  // 6. A few flicks of paint off the brush.
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2, r = 1.05 + rand() * .3;
    ctx.fillStyle = css(rand() < .5 ? A : B, (.25 + rand() * .25) * boost);
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r, .8 + rand() * 1.8, 0, 7); ctx.fill();
  }
}

const painted = new Map();
function paintAll(force = false) {
  if (root.classList.contains('textmode-active')) return;
  const dark = root.dataset.theme === 'dark';
  for (const spot of spots) {
    const section = spot.find();
    if (!section) continue;
    let canvas = section.querySelector(':scope > .section-bloom');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'section-bloom';
      canvas.dataset.bloom = spot.name;
      canvas.setAttribute('aria-hidden', 'true');
      section.prepend(canvas);
    }
    const w = Math.round(canvas.clientWidth), h = Math.round(canvas.clientHeight);
    if (!w || !h) continue;
    const key = [w, h, dark].join(':');
    if (!force && painted.get(canvas) === key) continue;
    painted.set(canvas, key);
    try { bloom(canvas, w, h, pigments[spot.name][dark ? 'dark' : 'light'], spot.seed, dark); } catch {}
  }
  dispatchEvent(new Event('section-blooms-ready'));
}

const later = f => (window.requestIdleCallback || (g => setTimeout(g, 40)))(f, {timeout: 700});
let timer;
addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => later(() => paintAll()), 250); });
addEventListener('garden-route-mounted', () => later(() => paintAll(true)));
new MutationObserver(() => later(() => paintAll(true))).observe(root, {attributes: true, attributeFilter: ['data-theme']});
document.fonts?.ready.then(() => later(() => paintAll()));
later(() => paintAll());
})();

// ---------- The page paints itself as you scroll ----------
// Blooms spread from a wet drop to their dried edge, and the doorway drawings are inked line by line
// before their wash soaks in. Nothing moves for people who ask for reduced motion.
(() => {
const still = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
if (!('IntersectionObserver' in window)) return;

const watcher = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    // A section wakes its bloom; a doorway wakes itself.
    (entry.target.querySelector(':scope > .section-bloom') || entry.target).classList.add('is-painted-in');
    watcher.unobserve(entry.target);
  }
}, {rootMargin: '0px 0px -15% 0px', threshold: 0});

function prepareInk(svg) {
  if (svg.dataset.inked) return;
  svg.dataset.inked = 'true';
  // Normalising every stroke's length to 1 lets one dash offset draw any shape from start to end.
  svg.querySelectorAll('.spot-ink :is(path, rect, circle, ellipse)').forEach((shape, i) => {
    shape.setAttribute('pathLength', '1');
    shape.style.setProperty('--stroke-delay', (i * 90) + 'ms');
  });
}

function arm() {
  if (still.matches || root.classList.contains('textmode-active')) return;
  root.classList.add('paints-in');
  document.querySelectorAll('.destination-shelf .spot, .setup-sketch').forEach(prepareInk);
  // Watch each bloom's section rather than the bloom: a bloom clipped to a drop never counts as visible.
  document.querySelectorAll('.section-bloom').forEach(bloom => {
    if (!bloom.classList.contains('is-painted-in')) watcher.observe(bloom.parentElement);
  });
  document.querySelectorAll('.destination-shelf a, .setup-machine').forEach(tile => {
    if (!tile.classList.contains('is-painted-in')) watcher.observe(tile);
  });
}
// Blooms are painted when the browser is idle, so the painter announces when they exist.
arm();
addEventListener('section-blooms-ready', arm);
addEventListener('garden-route-mounted', arm);
})();

// ---------- Paint where you click ----------
// Clicking bare paper drops a small watercolor splash that blooms out, then slowly dries away.
// Links, buttons, form fields and the little objects keep their own clicks.
(() => {
const kit = window.lunarionPaint;
if (!kit) return;
const {painter, seeded, hex, css} = kit;
const root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const light = ['#d98c98', '#e0a46a', '#8fae84', '#86a9c4', '#9c8cc7', '#c98fb0'];
const dark = ['#a85a74', '#a8703f', '#5f8a5f', '#4f7699', '#6e5fa6', '#97577a'];
const skip = 'a, button, input, textarea, select, label, summary, details, [role=button], [tabindex], canvas:not(.painted-meadow), svg, img, .language-list li, .contact-list li, .guestbook, .site-charm, .page-controls, pre';
const live = [];
let count = 0;

function splash(x, y) {
  const size = 150, s = Math.min(devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.className = 'paper-splash';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = size * s; canvas.height = size * s;
  Object.assign(canvas.style, {left: (x - size / 2) + 'px', top: (y - size / 2) + 'px', width: size + 'px', height: size + 'px'});
  const ctx = canvas.getContext('2d'); ctx.setTransform(s, 0, 0, s, 0, 0);
  const rand = seeded(Math.floor(Math.random() * 1e9));
  const P = painter(size, size, rand, s);
  const palette = root.dataset.theme === 'dark' ? dark : light;
  const color = hex(palette[count++ % palette.length]);
  const r = 26 + rand() * 16;
  P.glaze(ctx, P.blob(size / 2, size / 2, r, r * (.8 + rand() * .3), 16), color, {layers: 16, alpha: .07, spread: .28, edge: true});
  P.glaze(ctx, P.blob(size / 2 + (rand() - .5) * r, size / 2 + (rand() - .3) * r * .6, r * .5, r * .45, 12), color, {layers: 8, alpha: .07, spread: .3, edge: false});
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2, d = r * (1.15 + rand() * .6);
    ctx.fillStyle = css(color, .35 + rand() * .3);
    ctx.beginPath(); ctx.arc(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d, .8 + rand() * 2.2, 0, 7); ctx.fill();
  }
  document.body.append(canvas);
  live.push(canvas);
  if (live.length > 14) live.shift().remove();
  requestAnimationFrame(() => requestAnimationFrame(() => canvas.classList.add('is-wet')));
  // Dry slowly, then go.
  setTimeout(() => canvas.classList.add('is-drying'), 7000);
  setTimeout(() => { canvas.remove(); const i = live.indexOf(canvas); if (i >= 0) live.splice(i, 1); }, 13000);
}

addEventListener('click', event => {
  if (event.button !== 0 || event.defaultPrevented || root.classList.contains('textmode-active')) return;
  if (event.target.closest?.(skip)) return;
  if (String(getSelection?.() || '').trim()) return;
  try { splash(event.pageX, event.pageY); } catch {}
});
})();
