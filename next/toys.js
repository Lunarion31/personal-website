// Little things to poke at: a pull cord for the theme, a record to scratch,
// a rubber stamp when the email is copied, and the friends' 88×31 buttons pinned to a map.
(() => {
  const root = document.documentElement;
  const reduced = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- Pull cord → light / dark ---------- */
  const cord = document.getElementById('cord');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  function setTheme(dark) {
    if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
    try { localStorage.setItem('jamie-theme', dark ? 'dark' : 'light'); } catch {}
    syncCord();
    // Switching on, the bulb flickers like a filament catching; switching off it just cools.
    if (cord) { cord.classList.remove('flick'); if (dark) { void cord.offsetWidth; cord.classList.add('flick'); } }
  }
  function syncCord() {
    const dark = root.dataset.theme === 'dark';
    cord.setAttribute('aria-pressed', String(dark));
    cord.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    themeMeta?.setAttribute('content', dark ? '#161512' : '#f3f1ec');
  }
  if (cord) {
    syncCord();
    let pull = 0, vel = 0, sway = 0, swayVel = 0, dragging = false, moved = false, sx = 0, sy = 0, fromPointer = false, raf = 0;
    // The string is drawn as a curve so it bends while it swings: the bulb's weight lags behind the
    // top, so the middle bows against the direction of travel. It's straight when it's at rest.
    const line = cord.querySelector('.cord-line');
    line.innerHTML = '<svg aria-hidden="true"><path/></svg>';
    const svg = line.firstChild, path = svg.firstChild;
    const paint = () => {
      cord.style.setProperty('--pull', pull.toFixed(1) + 'px');
      cord.style.setProperty('--sway', sway.toFixed(2) + 'deg');
      cord.style.setProperty('--tilt', clamp(-swayVel * 2.2, -20, 20).toFixed(2) + 'deg');
      const w = line.offsetWidth, h = line.offsetHeight, mid = w / 2;
      const bow = clamp(swayVel * 3.2 + vel * (sway / 40) * .6, -w * .45, w * .45);
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      path.setAttribute('d', `M${mid} 0 Q${(mid + bow).toFixed(2)} ${(h * .55).toFixed(1)} ${mid} ${h}`);
    };
    const spring = () => {
      raf = 0;
      if (!dragging) {
        vel += -.09 * pull - .1 * vel; pull += vel;
        swayVel += -.035 * sway - .035 * swayVel; sway = clamp(sway + swayVel, -75, 75);
      }
      paint();
      if (dragging || Math.abs(pull) > .2 || Math.abs(vel) > .2 || Math.abs(sway) > .05 || Math.abs(swayVel) > .02) raf = requestAnimationFrame(spring);
      else { pull = vel = sway = swayVel = 0; paint(); }
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(spring); };
    paint();
    cord.addEventListener('pointerdown', e => {
      if (e.button) return;
      dragging = true; moved = false; sx = e.clientX; sy = e.clientY;
      cord.setPointerCapture(e.pointerId); kick();
    });
    cord.addEventListener('pointermove', e => {
      if (!dragging) return;
      const raw = Math.max(0, e.clientY - sy);
      pull = raw < 90 ? raw : 90 + (raw - 90) * .25;
      const next = clamp((sx - e.clientX) * .3, -60, 60);
      swayVel = clamp(next - sway, -5, 5); sway = next;   // keep the speed, so letting go mid-swing carries on
      if (raw > 4 || Math.abs(e.clientX - sx) > 4) moved = true;
    });
    const release = () => {
      if (!dragging) return;
      dragging = false; fromPointer = true;
      if (pull > 44 || !moved) setTheme(root.dataset.theme !== 'dark');
      if (!moved) { vel = 9; swayVel += (Math.random() - .5) * 2.4; } // a tap still gives it a tug
      kick();
    };
    cord.addEventListener('pointerup', release);
    cord.addEventListener('pointercancel', () => { dragging = false; kick(); });
    cord.addEventListener('click', e => {
      const handled = fromPointer && e.detail;   // detail is 0 from the keyboard and the palette
      fromPointer = false;
      if (handled) return;
      setTheme(root.dataset.theme !== 'dark'); vel = 9; swayVel += (Math.random() - .5) * 2.4; kick(); // keyboard
    });
  }

  /* ---------- Record: drag to scratch, tap to spin ---------- */
  const record = document.getElementById('record');
  const label = document.getElementById('record-label');
  if (record) {
    let rot = 0, spin = 0, playing = false, dragging = false, moved = false, last = 0, raf = 0, fromPointer = false;
    const base = () => (playing && !reduced ? 3.3 : 0); // ~33 rpm
    const angleOf = e => { const r = record.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; };
    const step = () => {
      raf = 0;
      if (!dragging) { spin += (base() - spin) * .02; rot += spin; }
      record.style.setProperty('--rot', (rot % 360).toFixed(2) + 'deg');
      if (dragging || Math.abs(spin - base()) > .02 || base()) raf = requestAnimationFrame(step);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
    record.addEventListener('pointerdown', e => { if (e.button) return; dragging = true; moved = false; last = angleOf(e); spin = 0; record.setPointerCapture(e.pointerId); kick(); });
    record.addEventListener('pointermove', e => {
      if (!dragging) return;
      const a = angleOf(e); let d = a - last; last = a;
      if (d > 180) d -= 360; if (d < -180) d += 360;
      if (Math.abs(d) > .5) moved = true;
      rot += d; spin = spin * .5 + d * .5;
    });
    const up = () => { if (!dragging) return; dragging = false; fromPointer = true; if (!moved) spin += 24; kick(); };
    record.addEventListener('pointerup', up);
    record.addEventListener('pointercancel', up);
    record.addEventListener('click', e => { const handled = fromPointer && e.detail; fromPointer = false; if (handled) return; spin += 24; kick(); });

    // home.js tells us what's playing.
    addEventListener('listening', e => {
      const t = e.detail;
      playing = !!t?.nowPlaying;
      record.setAttribute('aria-label', playing ? 'Spin the record. Playing now.' : 'Spin the record');
      let image = '';
      try {
        const u = new URL(t.image);
        if (u.protocol === 'https:' && (['lastfm.freetls.fastly.net', 'lastfm-img.freetls.fastly.net'].includes(u.hostname) || u.hostname.endsWith('.mzstatic.com')))
          image = `url("${u.href}")`;
      } catch {}
      label.style.backgroundImage = image;
      kick();
    });
  }

  /* ---------- Rubber stamp on copy ---------- */
  const email = document.getElementById('email');
  const status = document.getElementById('email-status');
  if (email && navigator.clipboard) {
    email.addEventListener('click', async e => {
      e.preventDefault();
      try { await navigator.clipboard.writeText(email.dataset.copy); }
      catch { location.href = email.href; return; }
      let x = e.clientX, y = e.clientY;
      if (!x && !y) { const r = email.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
      const s = document.createElement('div');
      s.className = 'stamp';
      s.setAttribute('aria-hidden', 'true');
      s.style.left = x + 'px'; s.style.top = y + 'px';
      s.style.setProperty('--r', (Math.random() * 16 - 8).toFixed(1) + 'deg');
      if (reduced) s.style.transform = 'translate(-50%, -50%) rotate(var(--r))';
      const date = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      s.innerHTML = 'Copied<small></small>';
      s.querySelector('small').textContent = date;
      document.body.append(s);
      setTimeout(() => s.remove(), 3600);
      status.textContent = 'Copied to your clipboard';
      clearTimeout(status._t); status._t = setTimeout(() => { status.textContent = 'Click to copy'; }, 3200);
    });
  }

  /* ---------- Button map ---------- */
  // The friends' buttons pinned to the drafting grid like a hand-drawn site map: each sits on
  // whole 24px cells with crop marks at its corners and its cell reference underneath, and a
  // dashed construction line runs from one to the next, in order, like a webring. Hover or
  // focus a button and the line out of it is drawn in solid ink, all the way to the next site.
  const list = document.querySelector('.badges');
  if (list) {
    const items = [...list.children];
    document.querySelectorAll('.badges img, .mine img').forEach(img => { img.draggable = false; });
    const CELL = 24, BW = 88, BH = 31;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.classList.add('map-lines'); svg.setAttribute('aria-hidden', 'true');
    list.classList.add('map');
    list.prepend(svg);
    const hash = i => { let h = (i * 374761393 + 668265263) ^ 0x5bf03635; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const col = n => String.fromCharCode(65 + n % 26);
    let paths = [];

    function layout() {
      const w = list.clientWidth;
      const slot = BW + CELL * 3;                         // a button plus three cells of air
      const cols = Math.max(1, Math.floor((w + CELL * 3) / slot));
      const rows = Math.ceil(items.length / cols);
      const pos = items.map((li, i) => {
        const r = Math.floor(i / cols);
        const c = r % 2 ? cols - 1 - (i % cols) : i % cols;   // snake, so the line never jumps back
        const jx = Math.round(hash(i) * 2) - 1, jy = Math.round(hash(i + 50) * 2);   // a cell of wobble
        const x = Math.max(0, Math.min(w - BW, (c * slot / CELL + jx) * CELL));
        const y = (r * 4 + jy + 1) * CELL;
        return { x: Math.round(x / CELL) * CELL, y };
      });
      list.style.height = (rows * 4 + 2) * CELL + 'px';
      items.forEach((li, i) => {
        li.style.transform = `translate(${pos[i].x}px, ${pos[i].y}px)`;
        let tag = li.querySelector('.map-ref');
        if (!tag) { tag = document.createElement('span'); tag.className = 'map-ref mono'; tag.setAttribute('aria-hidden', 'true'); li.append(tag); }
        tag.textContent = `${col(pos[i].x / CELL / 4 | 0)}${(pos[i].y / CELL / 4 | 0) + 1}`;
      });
      // Elbow lines, ruled along the grid: out of the right (or left) edge, along, then into the next.
      svg.setAttribute('width', w); svg.setAttribute('height', list.clientHeight);
      svg.replaceChildren();
      paths = [];
      for (let i = 0; i < items.length - 1; i++) {
        const a = pos[i], b = pos[i + 1];
        const ay = a.y + BH / 2, by = b.y + BH / 2;
        let d;
        if (Math.abs(ay - by) < 1) {
          const [x1, x2] = b.x > a.x ? [a.x + BW, b.x] : [a.x, b.x + BW];
          d = `M${x1} ${ay}H${x2}`;
        } else {
          // Down from the bottom-middle, across, and into the top of the next.
          const x1 = a.x + BW / 2, x2 = b.x + BW / 2, mid = Math.round((a.y + BH + b.y) / 2 / CELL) * CELL;
          d = `M${x1} ${a.y + BH}V${mid}H${x2}V${b.y}`;
        }
        const g = document.createElementNS(NS, 'path'); g.setAttribute('d', d); g.classList.add('map-dash');
        const ink = document.createElementNS(NS, 'path'); ink.setAttribute('d', d); ink.classList.add('map-ink');
        svg.append(g, ink);
        const len = ink.getTotalLength();
        ink.style.strokeDasharray = ink.style.strokeDashoffset = len;
        paths.push(ink);
      }
      // A crop mark at each button's four corners.
      pos.forEach(({ x, y }) => {
        const m = document.createElementNS(NS, 'path');
        const k = 5, o = 3;
        m.setAttribute('d', [[x - o, y, -1, -1], [x + BW + o, y, 1, -1], [x - o, y + BH, -1, 1], [x + BW + o, y + BH, 1, 1]]
          .map(([cx, cy, sx, sy]) => `M${cx} ${cy + sy * o}v${sy * -k}M${cx + sx * -o} ${cy}h${sx * k}`).join(''));
        m.classList.add('map-crop');
        svg.append(m);
      });
    }
    layout();
    let rt = 0;
    addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(layout, 150); });

    items.forEach((li, i) => {
      const on = () => { list.classList.add('tracing'); li.classList.add('on'); paths[i]?.classList.add('on'); items[i + 1]?.classList.add('next'); };
      const off = () => { list.classList.remove('tracing'); li.classList.remove('on'); paths[i]?.classList.remove('on'); items[i + 1]?.classList.remove('next'); };
      li.addEventListener('pointerenter', on); li.addEventListener('pointerleave', off);
      li.addEventListener('focusin', on); li.addEventListener('focusout', off);
    });
  }
})();
