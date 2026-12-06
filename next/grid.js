// The drafting grid, drawn on a canvas so it has some life:
//  - a fine 24px grid with heavier lines every 96px, in page coordinates (it scrolls with the page),
//    starting at the content's left edge so the construction lines sit on it;
//  - draftsman's marks at fixed spots on the sheet: + crosses on the major intersections, a few
//    target marks, hand-hatched cells, uneven line weights, and the odd erased smudge;
//  - around the pointer the lines bend outward like a bulge of glass and nearby cells glow;
//  - a crosshair snapped to the grid, a coordinate readout (x, y and cell), and column letters
//    and row numbers along the top and left edges.
// Hidden on the black landing. Touch and reduced motion get the still version (no warp/readout).
(() => {
  const root = document.documentElement;
  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const canvas = document.createElement('canvas');
  canvas.className = 'gridcanvas';
  canvas.setAttribute('aria-hidden', 'true');
  const paperLight = document.querySelector('.paper-light');
  if (paperLight) paperLight.after(canvas);
  else document.body.prepend(canvas);
  const x = canvas.getContext('2d');

  const CELL = 24, MAJOR = 96, R = 170, BULGE = 16;
  let W = 0, H = 0, dpr = 1, gutter = 36;
  const css = {};
  function readColours() {
    const cs = getComputedStyle(root);
    for (const k of ['grid', 'grid-major', 'ink', 'paper', 'muted']) css[k] = cs.getPropertyValue('--' + k).trim();
    gutter = parseFloat(getComputedStyle(document.querySelector('.section') || document.body).paddingLeft) || 36;
  }
  function resize() {
    W = innerWidth; H = innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    readColours(); dirty = true;
  }

  // Deterministic "random" per grid point, so the marks stay put on the sheet.
  const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) ^ 0x5bf03635; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  let mx = -1e4, my = -1e4, ex = -1e4, ey = -1e4, power = 0, target = 0, dirty = true, lastScroll = -1;
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return; mx = e.clientX; my = e.clientY; if (ex < -1e3) { ex = mx; ey = my; } target = 1; dirty = true; kick(); }, { passive: true });
  document.addEventListener('pointerleave', () => { target = 0; kick(); });
  addEventListener('blur', () => { target = 0; kick(); });
  addEventListener('scroll', () => { dirty = true; kick(); }, { passive: true });
  addEventListener('resize', () => { resize(); kick(); });
  new MutationObserver(() => { readColours(); dirty = true; kick(); }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'class'] });

  // Bulge: push a point away from the pointer, strongest just around it.
  const live = () => fine.matches && !reduced;
  function warp(px, py) {
    if (power < .01) return [px, py];
    const dx = px - ex, dy = py - ey, d = Math.hypot(dx, dy);
    if (d >= R || d < .01) return [px, py];
    const f = BULGE * power * Math.pow(1 - d / R, 2) * Math.min(1, d / 30);
    return [px + dx / d * f, py + dy / d * f];
  }
  function line(x1, y1, x2, y2) {
    const vertical = x1 === x2;
    const offset = vertical ? x1 - ex : y1 - ey;
    if (power <= .01 || Math.abs(offset) >= R) {
      x.moveTo(x1, y1); x.lineTo(x2, y2); return;
    }
    // Only subdivide the segment inside the pointer's distortion circle.
    const half = Math.sqrt(R * R - offset * offset);
    const center = vertical ? ey : ex;
    const from = vertical ? y1 : x1, to = vertical ? y2 : x2;
    const lo = Math.max(from, center - half), hi = Math.min(to, center + half);
    if (hi <= lo) { x.moveTo(x1, y1); x.lineTo(x2, y2); return; }
    if (lo > from) x.moveTo(x1, y1);
    const steps = Math.ceil((hi - lo) / 14);
    for (let i = 0; i <= steps; i++) {
      const p = lo + (hi - lo) * i / steps;
      const [px, py] = vertical ? warp(x1, p) : warp(p, y1);
      if (!i && lo === from) x.moveTo(px, py);
      else x.lineTo(px, py);
    }
    if (hi < to) x.lineTo(x2, y2);
  }
  const col = n => { let s = ''; n = Math.max(0, n); do { s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };

  const frameReady = window.makeFrameGate();
  let raf = 0, last = 0, fade = 0;
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0;
    if (!frameReady(now)) { kick(); return; }
    const dt = Math.min(.05, last ? (now - last) / 1000 : .016); last = now;
    const hidden = root.classList.contains('pre');
    const fadeT = hidden ? 0 : 1;
    fade += (fadeT - fade) * (1 - Math.exp(-(hidden ? 30 : 2) * dt));
    // Ease the pointer and the warp's strength.
    const follow = 1 - Math.exp(-18 * dt);
    ex += (mx - ex) * follow; ey += (my - ey) * follow;
    power += ((live() ? target : 0) - power) * (1 - Math.exp(-6 * dt));
    const moving = Math.abs(mx - ex) + Math.abs(my - ey) > .3 || Math.abs((live() ? target : 0) - power) > .005 || Math.abs(fade - fadeT) > .005;
    if (dirty || moving || scrollY !== lastScroll) { draw(); dirty = false; lastScroll = scrollY; }
    if (moving) kick();
  }

  function draw() {
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    if (fade < .01) return;
    x.globalAlpha = fade;
    const sy = scrollY;
    const ox = gutter % CELL, oy = -(sy % CELL);

    // Cells near the pointer glow faintly.
    if (power > .01) {
      const c0 = Math.floor((ex - ox) / CELL), r0 = Math.floor((ey - oy) / CELL), reach = Math.ceil(R / CELL);
      x.fillStyle = css.ink;
      for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
        const cx = ox + (c0 + i) * CELL, cy = oy + (r0 + j) * CELL;
        const d = Math.hypot(cx + CELL / 2 - ex, cy + CELL / 2 - ey);
        if (d > R) continue;
        x.globalAlpha = fade * power * .05 * Math.pow(1 - d / R, 2);
        const [ax, ay] = warp(cx, cy), [bx, by] = warp(cx + CELL, cy + CELL);
        x.fillRect(ax + .5, ay + .5, bx - ax - 1, by - ay - 1);
      }
      x.globalAlpha = fade;
    }

    // Fine lines.
    x.lineWidth = 1; x.strokeStyle = css.grid;
    x.beginPath();
    for (let gx = ox; gx <= W; gx += CELL) line(gx + .5, 0, gx + .5, H);
    for (let gy = oy; gy <= H; gy += CELL) line(0, gy + .5, W, gy + .5);
    x.stroke();
    // Major lines, each a slightly different weight, like a hand-ruled sheet.
    x.strokeStyle = css['grid-major'];
    const majorX0 = gutter - Math.ceil(gutter / MAJOR) * MAJOR;
    for (let gx = majorX0; gx <= W; gx += MAJOR) {
      const i = Math.round((gx - gutter) / MAJOR);
      x.lineWidth = .7 + hash(i, 7) * .7; x.beginPath(); line(gx + .5, 0, gx + .5, H); x.stroke();
    }
    const majorY0 = -(sy % MAJOR);
    for (let gy = majorY0; gy <= H; gy += MAJOR) {
      const j = Math.round((gy + sy) / MAJOR);
      x.lineWidth = .7 + hash(3, j) * .7; x.beginPath(); line(0, gy + .5, W, gy + .5); x.stroke();
    }
    x.lineWidth = 1;

    // Draftsman's marks, fixed to the sheet.
    x.strokeStyle = css.ink; x.fillStyle = css.ink;
    for (let gx = majorX0; gx <= W + MAJOR; gx += MAJOR) for (let gy = majorY0; gy <= H + MAJOR; gy += MAJOR) {
      const i = Math.round((gx - gutter) / MAJOR), j = Math.round((gy + sy) / MAJOR), h = hash(i, j);
      const [px, py] = warp(gx, gy);
      // + registration crosses on every major intersection.
      x.globalAlpha = fade * .22; x.beginPath();
      x.moveTo(px - 5, py + .5); x.lineTo(px + 6, py + .5); x.moveTo(px + .5, py - 5); x.lineTo(px + .5, py + 6); x.stroke();
      if (h < .045) {             // a target mark
        x.globalAlpha = fade * .2; x.beginPath(); x.arc(px + .5, py + .5, 9, 0, Math.PI * 2); x.stroke();
        x.beginPath(); x.arc(px + .5, py + .5, 3, 0, Math.PI * 2); x.stroke();
      } else if (h < .1) {        // a hand-hatched cell
        const cx = px + CELL, cy = py + CELL;
        x.globalAlpha = fade * .13; x.beginPath();
        for (let k = 0; k < 5; k++) { const o = k * 5 + 2; x.moveTo(cx + o, cy); x.lineTo(cx, cy + o); x.moveTo(cx + CELL, cy + o); x.lineTo(cx + o, cy + CELL); }
        x.stroke();
      } else if (h < .13) {       // an erased smudge: rubbed-out paper over the lines
        x.globalAlpha = fade * .85; x.fillStyle = css.paper;
        x.beginPath(); x.ellipse(px + CELL * 1.4, py + CELL * .6, 26 + h * 120, 9, (h - .1) * 20, 0, Math.PI * 2); x.fill();
        x.fillStyle = css.ink;
      }
    }

    // Edge labels: column letters along the top, row numbers down the left (they scroll).
    x.font = "400 9px 'Geist Mono', ui-monospace, monospace";
    x.fillStyle = css.muted; x.globalAlpha = fade * .55;
    x.textBaseline = 'top';
    for (let gx = majorX0; gx <= W; gx += MAJOR) { const i = Math.round((gx - gutter) / MAJOR); if (i >= 0) x.fillText(col(i), gx + 4, 4); }
    x.textBaseline = 'alphabetic';
    for (let gy = majorY0; gy <= H; gy += MAJOR) { const j = Math.round((gy + sy) / MAJOR) + 1; if (gy > 40) x.fillText(String(j), 4, gy - 4); }

    // Crosshair snapped to the grid, and the readout.
    if (power > .02) {
      const sx = ox + Math.round((ex - ox) / CELL) * CELL, syy = oy + Math.round((ey - oy) / CELL) * CELL;
      x.globalAlpha = fade * power * .35; x.strokeStyle = css.ink; x.setLineDash([2, 4]);
      x.beginPath(); x.moveTo(sx + .5, 0); x.lineTo(sx + .5, H); x.moveTo(0, syy + .5); x.lineTo(W, syy + .5); x.stroke();
      x.setLineDash([]);
      const pageX = Math.round(ex), pageY = Math.round(ey + sy);
      const cell = `${col(Math.floor((pageX - gutter) / MAJOR))}-${Math.floor(pageY / MAJOR) + 1}`;
      const text = `x ${pageX}  y ${pageY}  ${cell}`;
      x.globalAlpha = fade * power * .8; x.fillStyle = css.ink;
      x.font = "400 10px 'Geist Mono', ui-monospace, monospace";
      const tx = Math.min(W - x.measureText(text).width - 8, ex + 16), ty = Math.min(H - 8, ey + 28);
      x.fillText(text, tx, ty);
    }
    x.globalAlpha = 1;
  }

  resize();
  (document.fonts?.ready || Promise.resolve()).then(() => { dirty = true; kick(); });
  kick();
})();
