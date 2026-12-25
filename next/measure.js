// A secret: hold Shift and drag anywhere to measure. A drafting dimension line runs between the
// two points, with end ticks and a reading in px, mm and jamies (one jamie is the width of the
// name board in the hero). Let go and it stays a moment, then fades. No hint on the page.
(() => {
  if (matchMedia('(pointer: coarse)').matches) return;
  const root = document.documentElement;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'measure');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<g><line class="m-line"/><line class="m-ext a"/><line class="m-ext b"/><line class="m-tick a"/><line class="m-tick b"/><circle class="m-dot a" r="2.5"/><circle class="m-dot b" r="2.5"/></g>';
  const label = document.createElement('div');
  label.className = 'measure-read mono';
  label.setAttribute('aria-hidden', 'true');
  const $ = s => svg.querySelector(s);
  let from = null, fade = 0, mounted = false;

  const jamie = () => document.getElementById('flap-board')?.getBoundingClientRect().width || 600;
  const set = (el, a) => { for (const k in a) el.setAttribute(k, a[k]); };

  function draw(x, y) {
    const dx = x - from.x, dy = y - from.y, len = Math.hypot(dx, dy);
    const ux = len ? dx / len : 1, uy = len ? dy / len : 0, nx = -uy, ny = ux;
    const off = 14;                                   // the dimension line sits off the measured edge
    const ax = from.x + nx * off, ay = from.y + ny * off, bx = x + nx * off, by = y + ny * off;
    set($('.m-line'), { x1: ax, y1: ay, x2: bx, y2: by });
    set($('.m-ext.a'), { x1: from.x + nx * 3, y1: from.y + ny * 3, x2: ax + nx * 5, y2: ay + ny * 5 });
    set($('.m-ext.b'), { x1: x + nx * 3, y1: y + ny * 3, x2: bx + nx * 5, y2: by + ny * 5 });
    // Architect's ticks: short slashes at 45° across each end.
    const tx = (ux + nx) * 4.5, ty = (uy + ny) * 4.5;
    set($('.m-tick.a'), { x1: ax - tx, y1: ay - ty, x2: ax + tx, y2: ay + ty });
    set($('.m-tick.b'), { x1: bx - tx, y1: by - ty, x2: bx + tx, y2: by + ty });
    set($('.m-dot.a'), { cx: from.x, cy: from.y });
    set($('.m-dot.b'), { cx: x, cy: y });
    const mm = len * 25.4 / 96;
    label.textContent = `${Math.round(len)} px · ${mm < 100 ? mm.toFixed(1) : Math.round(mm)} mm · ${(len / jamie()).toFixed(2)} jamie`;
    const mx = (ax + bx) / 2 + nx * 16, my = (ay + by) / 2 + ny * 16;
    label.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%)`;
  }

  function start(event) {
    if (!event.shiftKey || event.button !== 0 || root.matches('.pre, .forming')) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable], dialog')) return;
    event.preventDefault();
    if (!mounted) { document.body.append(svg, label); mounted = true; }
    clearTimeout(fade);
    svg.classList.add('on'); label.classList.add('on');
    from = { x: event.clientX, y: event.clientY };
    draw(event.clientX, event.clientY);
    root.classList.add('measuring');
  }
  addEventListener('pointerdown', start, true);
  addEventListener('pointermove', event => { if (from) draw(event.clientX, event.clientY); }, { passive: true });
  // Starting on a link or picture would begin the browser's own drag, which takes the pointer away.
  addEventListener('dragstart', event => { if (from) event.preventDefault(); }, true);
  addEventListener('pointercancel', end);
  addEventListener('pointerup', end);
  function end(event) {
    if (!from) return;
    if (event.type === 'pointerup' && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 24) window.foundEgg?.('measure');
    from = null;
    root.classList.remove('measuring');
    fade = setTimeout(() => { svg.classList.remove('on'); label.classList.remove('on'); }, 2600);
  }
  // Scrolling would leave the drawing stuck to the screen; clear it.
  addEventListener('scroll', () => { if (!from && mounted) { svg.classList.remove('on'); label.classList.remove('on'); } }, { passive: true });
  // While Shift is down, the cursor turns to crosshairs so you know something's there.
  addEventListener('keydown', e => { if (e.key === 'Shift') root.classList.add('shift-held'); });
  addEventListener('keyup', e => { if (e.key === 'Shift') root.classList.remove('shift-held'); });
  addEventListener('blur', () => root.classList.remove('shift-held'));
})();
