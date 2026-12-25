// Creation: the landing is pitch black with only the two hands, and nothing responds. A star then
// pulses between the fingertips; coming close makes the hand lean in, and a click makes the fingers
// touch. The touch charges (the star swells and collapses; the arms hold still),
// freezes for a beat, then detonates: flash, shockwaves, rays, embers. The blast plays
// out on black, then light opens from the touch and the site flies out of it and settles.
// Keyboard: the spark is a button (Enter). The skip link enters immediately, quietly.
(() => {
  const root = document.documentElement;
  window.creationReady = true;
  if (!root.classList.contains('pre')) return;

  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  const spark = document.getElementById('spark');
  const skip = document.getElementById('skip');
  let done = false, viaKeyboard = false;

  window.siteLenis?.stop();
  // A link to a section (/#work) scrolls there on its own; the hands have to stay in view.
  const toTop = () => { if (!done) { scrollTo(0, 0); document.body.scrollTop = 0; } };
  toTop();
  addEventListener('load', toTop, { once: true });

  // Let the hand gather itself first, then light the spark.
  setTimeout(() => { if (!done) root.classList.add('spark-on'); }, reduced ? 300 : 2700);

  // Measure the dust targets ahead of time, while the landing sits idle, so the blast itself
  // never stalls on it. Re-measured if the window changes size.
  let targetsCache = null;
  const premeasure = () => { if (!done && !targetsCache) targetsCache = measureTargets(); };
  if (!reduced) (document.fonts?.ready || Promise.resolve()).then(() => {
    if (window.requestIdleCallback) requestIdleCallback(premeasure, { timeout: 900 });
    else setTimeout(premeasure, 0);
  });
  addEventListener('resize', () => { targetsCache = null; });

  // A click on the star sets it off (hovering near it just makes the hand lean in).
  spark?.addEventListener('click', e => {
    viaKeyboard = e.detail === 0;
    boom();   // no reach: the hands hold still and the touch point itself detonates
  });
  skip?.addEventListener('click', e => { if (!done) { e.preventDefault(); viaKeyboard = true; boom(true); } });

  function origin() {
    const r = spark.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const el = (cls, parent = document.body) => { const d = document.createElement('div'); d.className = cls; parent.append(d); return d; };

  async function boom(quiet = false) {
    if (done) return;
    done = true;
    const [ox, oy] = origin();
    root.style.setProperty('--ox', ox + 'px');
    root.style.setProperty('--oy', oy + 'px');
    const calm = reduced || quiet;

    if (!calm) {
      // Charge: the fingers close the gap, the dust hand strains and trembles toward the star,
      // the dark closes in around the touch, and the star swells and collapses.
      root.classList.add('charging');
      const hush = el('hush');
      dispatchEvent(new CustomEvent('creation-charge'));
      dispatchEvent(new CustomEvent('hands-reach'));
      targetsCache ||= measureTargets();
      await wait(1150);
      // A held breath: everything stops for a beat.
      root.classList.add('held');
      await wait(140);
      root.classList.remove('charging', 'held');
      hush.remove();
    }
    detonate(ox, oy, calm);
  }

  function detonate(ox, oy, calm) {
    const voidEl = el('void');
    let grains = null;
    const hole = { r: 0 };   // how far the light has opened; the embers read this

    if (!calm) {
      root.classList.add('boom');
      const flash = el('flash'), rays = el('rays'), glow = el('afterglow');
      const shocks = [el('shock'), el('shock shock-wide'), el('shock shock-late')];
      setTimeout(() => { flash.remove(); rays.remove(); shocks.forEach(s => s.remove()); }, 2000);
      setTimeout(() => glow.remove(), 3400);
      burst(ox, oy, hole);
      grains = window.handDust?.() || null;   // the dust hand's grains, caught as it scatters
      dispatchEvent(new CustomEvent('creation-boom'));
    }

    // The site underneath is the real one. Each piece is built out of the blast's dust: particles
    // stream from the touch to where its letters and shapes will be, then it solidifies.
    requestAnimationFrame(() => {
      root.classList.remove('pre', 'spark-on');
      root.classList.add('forming');
      if (calm) root.classList.add('calm');
      else setTimeout(() => assemble(ox, oy, grains, hole), 180);
    });

    // The blast plays out on black for a moment, then light opens from the touch.
    const far = Math.hypot(Math.max(ox, innerWidth - ox), Math.max(oy, innerHeight - oy)) + 200;
    const delay = calm ? 0 : 260, dur = calm ? 700 : 1600;
    setTimeout(() => {
      const start = performance.now();
      const grow = now => {
        const k = Math.min(1, (now - start) / dur);
        const e = 1 - Math.pow(1 - k, 3);
        hole.r = e * far;
        voidEl.style.setProperty('--r', hole.r + 'px');
        voidEl.style.opacity = calm ? String(1 - k) : '1';
        if (k < 1) requestAnimationFrame(grow); else { voidEl.remove(); hole.r = 1e6; }
      };
      requestAnimationFrame(grow);
    }, delay);

    setTimeout(() => {
      root.classList.remove('boom', 'forming', 'calm', 'hooked');
      document.querySelectorAll('[data-form].formed').forEach(n => n.classList.remove('formed'));
      dispatchEvent(new CustomEvent('hands-release'));
      window.siteLenis?.start();
      try { sessionStorage.setItem('jamie-created', '1'); } catch {}
      if (viaKeyboard) document.querySelector('.chrome-home')?.focus();
      // Arrived on a link to a section (/#guestbook): the landing covered it, so go there now.
      let there = null;
      try { there = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch {}
      if (there) window.siteLenis ? window.siteLenis.scrollTo(there, { duration: 1.4 }) : there.scrollIntoView();
    }, calm ? 900 : 3200);
  }

  // Assembly targets: render each forming piece (its fills and its text) off-screen and sample
  // the pixels into dust targets. Done ahead of time (see premeasure) because it's the slow part.
  function measureTargets() {
    const W = innerWidth, H = innerHeight;
    const nodes = [...document.querySelectorAll('[data-form]')];
    const ink = getComputedStyle(root).getPropertyValue('--ink').trim() || '#1a1915';
    const small = W < 821, MAX = small ? 6000 : 12000;
    const scratch = document.createElement('canvas'); scratch.width = scratch.height = 1;
    const sx = scratch.getContext('2d', { willReadFrequently: true });
    const firstColour = s => (s.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/i) || [null])[0];
    const clear = c => !c || /rgba\([^)]*,\s*0\)$/.test(c) || c === 'transparent';
    const targets = [];   // [x, y, r, g, b, node]
    nodes.forEach((node, ni) => {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const x0 = Math.max(0, Math.floor(box.left) - 4), y0 = Math.max(0, Math.floor(box.top) - 4);
      const w = Math.min(W, Math.ceil(box.right) + 4) - x0, h = Math.min(H, Math.ceil(box.bottom) + 4) - y0;
      if (w <= 0 || h <= 0) return;
      if (scratch.width < w) scratch.width = w;
      if (scratch.height < h) scratch.height = h;
      const chrome = !!node.closest('.chrome');   // the fixed chrome inverts; draw it in ink
      const sample = (stride, draw) => {
        sx.resetTransform();
        sx.clearRect(0, 0, w, h);
        sx.translate(-x0, -y0);
        draw();
        const d = sx.getImageData(0, 0, w, h).data;
        for (let y = 0; y < h; y += stride) for (let x = 0; x < w; x += stride) {
          const k = (y * w + x) * 4;
          if (d[k + 3] > 140) targets.push([x0 + x + Math.random() * stride * .6, y0 + y + Math.random() * stride * .6, d[k], d[k + 1], d[k + 2], ni]);
        }
      };
      // Fills: backgrounds (and the first colour of any gradient), sparse so the letters read through.
      // (Visibility is ignored on purpose: on the landing these pieces are hidden but laid out.)
      sample(small ? 6 : 8, () => {
        for (const e of [node, ...node.querySelectorAll('*')]) {
          const cs = getComputedStyle(e);
          if (cs.display === 'none') continue;
          let bg = cs.backgroundColor;
          if (clear(bg) && cs.backgroundImage.includes('gradient')) bg = firstColour(cs.backgroundImage);
          if (clear(bg)) continue;
          const r = e.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) continue;
          sx.fillStyle = chrome ? ink : bg;
          sx.beginPath(); sx.roundRect(r.left, r.top, r.width, r.height, Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2, r.width / 2)); sx.fill();
        }
      });
      // Text: each word drawn where the browser laid it out, in its own font and colour.
      sample(2, () => {
        const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          if (!t.textContent.trim() || t.parentElement.closest('[style*="display: none"]')) continue;
          const cs = getComputedStyle(t.parentElement);
          if (cs.display === 'none') continue;
          sx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          sx.fillStyle = chrome ? ink : cs.color;
          for (const m of t.textContent.matchAll(/\S+/g)) {
            range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length);
            const r = range.getClientRects()[0];
            if (!r || r.width < 1) continue;
            const mt = sx.measureText(m[0]);
            sx.fillText(m[0], r.left, r.top + (r.height + (mt.fontBoundingBoxAscent || 0) - (mt.fontBoundingBoxDescent || 0)) / 2);
          }
        }
      });
    });
    const keep = Math.min(1, MAX / Math.max(1, targets.length));
    return { W, H, nodes, targets: keep < 1 ? targets.filter(() => Math.random() < keep) : targets };
  }

  // Assembly: fly the dust out of the blast along curved paths, nearer pieces first. When most of
  // a piece's dust has landed the real element fades in underneath and its dust dissolves.
  function assemble(ox, oy, grains, hole) {
    const W = innerWidth, H = innerHeight;
    const m = targetsCache && targetsCache.W === W && targetsCache.H === H ? targetsCache : measureTargets();
    targetsCache = null;
    const { nodes, targets: T } = m;
    if (!T.length) { nodes.forEach(n => n.classList.add('formed')); return; }
    const n = T.length, far = Math.hypot(W, H);
    const tx = new Float32Array(n), ty = new Float32Array(n), cx = new Float32Array(n), cy = new Float32Array(n);
    const sx0 = new Float32Array(n), sy0 = new Float32Array(n), dl = new Float32Array(n), du = new Float32Array(n), sz = new Float32Array(n);
    const owner = new Uint16Array(n);
    const groups = new Map();
    const arrive = nodes.map(() => []);
    // The dust hand's grains (x, y, alpha, size per grain): each piece of the site is built from them.
    const G = grains?.pts, gn = G ? G.length / 4 : 0;
    for (let i = 0; i < n; i++) {
      const [x, y, r, g, b, ni] = T[i];
      tx[i] = x; ty[i] = y; owner[i] = ni;
      if (gn) {
        // Start where a grain of the hand was, get thrown outward by the blast, then curve home.
        const j = (Math.random() * gn | 0) * 4;
        sx0[i] = G[j] + grains.dx; sy0[i] = G[j + 1] + grains.dy;
        const ux = sx0[i] - ox, uy = sy0[i] - oy, ud = Math.hypot(ux, uy) || 1, kick = 160 + Math.random() * 420;
        cx[i] = (sx0[i] + x) / 2 + ux / ud * kick; cy[i] = (sy0[i] + y) / 2 + uy / ud * kick;
      } else {
        sx0[i] = ox + (Math.random() - .5) * 24; sy0[i] = oy + (Math.random() - .5) * 24;
      }
      const dx = x - ox, dy = y - oy, d = Math.hypot(dx, dy) || 1;
      if (!gn) {
        const bend = (Math.random() - .5) * d * .7;           // swirl off the straight line
        cx[i] = ox + dx * .5 - dy / d * bend; cy[i] = oy + dy * .5 + dx / d * bend;
      }
      dl[i] = gn ? Math.random() * .1 + d / far * .3 : .04 + d / far * .6 + Math.random() * .2;
      du[i] = .7 + Math.random() * .5;
      sz[i] = 1.2 + Math.random() * 1.1;
      arrive[ni].push(dl[i] + du[i]);
      const key = `${r >> 4},${g >> 4},${b >> 4}`;
      if (!groups.has(key)) groups.set(key, { colour: `rgb(${r},${g},${b})`, list: [] });
      groups.get(key).list.push(i);
    }
    const reveal = arrive.map(list => { if (!list.length) return 0; list.sort((a, b) => a - b); return list[Math.floor(list.length * .85)]; });
    nodes.forEach((node, ni) => setTimeout(() => node.classList.add('formed'), reveal[ni] * 1000));

    // Drawn at 1× (the dust is tiny; retina pixels would quadruple the fill cost), and batched:
    // one fill per colour and opacity step, not one per grain.
    const c = document.createElement('canvas');
    c.className = 'assemble';
    c.width = W; c.height = H;
    document.body.append(c);
    const x = c.getContext('2d');
    const t0 = performance.now(), FADE = .45, STEPS = 5;
    const end = Math.max(...reveal) + FADE + .1;
    const ease = u => 1 - Math.pow(1 - u, 3);
    const buckets = Array.from({ length: STEPS }, () => []);
    const hot = Array.from({ length: STEPS }, () => []);   // grains still over the dark: drawn as the hand's white
    const frameReady = window.makeFrameGate();
    const step = now => {
      if (!frameReady(now)) { requestAnimationFrame(step); return; }
      const t = (now - t0) / 1000;
      x.clearRect(0, 0, W, H);
      for (const h of hot) h.length = 0;
      const lit2 = hole && hole.r > 60 ? (hole.r - 60) ** 2 : -1;
      for (const { colour, list } of groups.values()) {
        for (const bk of buckets) bk.length = 0;
        for (const i of list) {
          if (t < dl[i]) continue;
          const u = ease(Math.min(1, (t - dl[i]) / du[i]));
          const fade = Math.min(1, Math.max(0, (t - reveal[owner[i]]) / FADE));
          const a = (1 - fade) * (u < 1 ? .55 + .45 * u : 1);
          if (a <= .02) continue;
          buckets[Math.min(STEPS - 1, (a * STEPS) | 0)].push(i, u);
        }
        x.fillStyle = colour;
        for (let b = 0; b < STEPS; b++) {
          const bk = buckets[b];
          if (!bk.length) continue;
          x.globalAlpha = (b + .5) / STEPS;
          x.beginPath();
          for (let k = 0; k < bk.length; k += 2) {
            const i = bk[k], u = bk[k + 1], v = 1 - u;
            const px = v * v * sx0[i] + 2 * v * u * cx[i] + u * u * tx[i];
            const py = v * v * sy0[i] + 2 * v * u * cy[i] + u * u * ty[i];
            const s = sz[i] * (1 + v * .8);
            if (hole && (px - ox) ** 2 + (py - oy) ** 2 > lit2) { hot[b].push(px, py, s); continue; }
            x.rect(px - s / 2, py - s / 2, s, s);
          }
          x.fill();
        }
      }
      x.fillStyle = '#f3f1ec';
      for (let b = 0; b < STEPS; b++) {
        const h = hot[b];
        if (!h.length) continue;
        x.globalAlpha = (b + .5) / STEPS;
        x.beginPath();
        for (let k = 0; k < h.length; k += 3) x.rect(h[k] - h[k + 2] / 2, h[k + 1] - h[k + 2] / 2, h[k + 2], h[k + 2]);
        x.fill();
      }
      x.globalAlpha = 1;
      if (t < end) requestAnimationFrame(step); else c.remove();
    };
    requestAnimationFrame(step);
  }

  // The embers, in two layers:
  //  - sparks: fast streaks, white-hot at first, cooling through silver to grey;
  //  - embers: slower glowing motes that flicker and float upward.
  // While a mote is still over the dark it glows (additive). Once the light has opened past it,
  // on the light theme it turns to ash, drawn dark, so the blast doesn't vanish into the paper.
  // Drawn at 1× and batched by colour; the buckets are reused frame to frame.
  function burst(ox, oy, hole) {
    const c = document.createElement('canvas');
    c.className = 'burst';
    const W = innerWidth, H = innerHeight;
    c.width = W; c.height = H;
    document.body.append(c);
    const x = c.getContext('2d');
    x.lineCap = 'round';
    const small = W < 821;
    const DRAG = 2.1, far = Math.hypot(W, H);
    const light = root.dataset.theme !== 'dark';
    // Monochrome, like the rest of the site: white-hot, cooling through silver to grey.
    const HEAT = ['255,255,255', '238,238,236', '214,214,212', '186,186,184', '150,150,148', '112,112,110'];
    const ASH = '38,38,36';
    const NB = HEAT.length;
    const N = (small ? 1300 : 2700) + (small ? 160 : 380), SPARKS = small ? 1300 : 2700;
    const px = new Float32Array(N), py = new Float32Array(N), qx = new Float32Array(N), qy = new Float32Array(N);
    const vx = new Float32Array(N), vy = new Float32Array(N), life = new Float32Array(N), sz = new Float32Array(N), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const spark = i < SPARKS, a = Math.random() * Math.PI * 2;
      const sp = spark ? far * DRAG * (.1 + 1.05 * Math.pow(Math.random(), .55)) : far * DRAG * (.04 + .32 * Math.random());
      px[i] = qx[i] = ox; py[i] = qy[i] = oy; vx[i] = Math.cos(a) * sp; vy[i] = Math.sin(a) * sp;
      life[i] = spark ? .7 + Math.random() * 1.4 : 1.8 + Math.random() * 2.4;
      sz[i] = spark ? .6 + Math.random() * 2 : 1.3 + Math.random() * 2.4; seed[i] = Math.random() * 40;
    }
    // Reused lists: glowing sparks per heat step (thin, wide), glowing embers per step, ash.
    const gThin = Array.from({ length: NB }, () => []), gWide = Array.from({ length: NB }, () => []), gEmb = Array.from({ length: NB }, () => []);
    const aThin = [], aWide = [], aEmb = [];
    const start = performance.now();
    const frameReady = window.makeFrameGate();
    let last = start;
    const step = now => {
      if (!frameReady(now)) { requestAnimationFrame(step); return; }
      const age = Math.max(0, (now - start) / 1000);
      const dt = Math.min(.04, Math.max(0, (now - last) / 1000)); last = now;
      x.clearRect(0, 0, W, H);
      const drag = Math.exp(-DRAG * dt), dragE = Math.exp(-1.6 * dt);
      const paperR = light && hole.r > 60 ? (hole.r - 60) * (hole.r - 60) : -1;
      for (let b = 0; b < NB; b++) { gThin[b].length = gWide[b].length = gEmb[b].length = 0; }
      aThin.length = aWide.length = aEmb.length = 0;
      let alive = 0;
      for (let i = 0; i < N; i++) {
        if (age > life[i]) continue;
        alive++;
        qx[i] = px[i]; qy[i] = py[i];
        if (i < SPARKS) { vx[i] *= drag; vy[i] = vy[i] * drag + 70 * dt; }
        else { vx[i] = vx[i] * dragE + Math.sin(age * 3 + seed[i]) * 20 * dt; vy[i] = vy[i] * dragE - 26 * dt; }  // embers rise and sway
        px[i] += vx[i] * dt; py[i] += vy[i] * dt;
        if ((px[i] < -6 && qx[i] < -6) || (px[i] > W + 6 && qx[i] > W + 6) ||
            (py[i] < -6 && qy[i] < -6) || (py[i] > H + 6 && qy[i] > H + 6)) continue;
        const dx = px[i] - ox, dy = py[i] - oy;
        const onPaper = dx * dx + dy * dy < paperR;
        const b = Math.min(NB - 1, (age / life[i] * NB) | 0);
        if (i < SPARKS) (onPaper ? (sz[i] > 1.6 ? aWide : aThin) : (sz[i] > 1.6 ? gWide[b] : gThin[b])).push(i);
        else (onPaper ? aEmb : gEmb[b]).push(i);
      }
      const strokes = (list, width, alpha) => {
        if (!list.length) return;
        x.lineWidth = width; x.globalAlpha = alpha;
        x.beginPath();
        for (const i of list) { x.moveTo(qx[i], qy[i]); x.lineTo(px[i], py[i]); }
        x.stroke();
      };
      const dots = (list, alpha) => {
        if (!list.length) return;
        x.globalAlpha = alpha;
        x.beginPath();
        for (const i of list) {
          const s = sz[i] * (1 - age / life[i] * .5) * (.75 + .25 * Math.sin(age * 22 + seed[i]));  // flicker
          x.rect(px[i] - s, py[i] - s, s * 2, s * 2);
        }
        x.fill();
      };
      x.globalCompositeOperation = 'lighter';
      for (let b = 0; b < NB; b++) {
        const a = 1 - b / NB;
        x.strokeStyle = x.fillStyle = `rgb(${HEAT[b]})`;
        strokes(gThin[b], 1, a);
        strokes(gWide[b], 2.2, a);
        dots(gEmb[b], Math.min(1, a + .25));
      }
      x.globalCompositeOperation = 'source-over';
      x.strokeStyle = x.fillStyle = `rgb(${ASH})`;
      strokes(aThin, .8, .35);
      strokes(aWide, 1.6, .35);
      dots(aEmb, .5);
      x.globalAlpha = 1;
      if (alive) requestAnimationFrame(step); else c.remove();
    };
    requestAnimationFrame(step);
  }

})();
