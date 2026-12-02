// Home motion: smooth scroll, pinned hero, moving type, tile depth, word reveal,
// rolling link text, a cursor label over the work, and the live "listening" line.
(() => {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wide = matchMedia('(min-width: 821px)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  // Rolling text: double each label so hover can slide the copy into place.
  for (const el of document.querySelectorAll('[data-roll]')) {
    const text = el.dataset.roll;
    const wrap = document.createElement('span');
    wrap.className = 'roll';
    const a = document.createElement('span');
    const b = document.createElement('span');
    a.textContent = b.textContent = text;
    b.setAttribute('aria-hidden', 'true');
    wrap.append(a, b);
    el.replaceChildren(wrap);
  }

  // Word-by-word statement.
  const statement = document.getElementById('about-statement');
  let words = [];
  if (statement && !reduced) {
    // Text becomes one span per word; each inline chip counts as one word, so it lights (and its
    // glyph pops in) as a unit. Whitespace is kept as it was, so punctuation stays on the chip.
    for (const node of [...statement.childNodes]) {
      if (node.nodeType === 1) { node.classList.add('w'); continue; }
      const bits = node.textContent.split(/(\s+)/).filter(Boolean).map(t => {
        if (/^\s+$/.test(t)) return ' ';
        const s = document.createElement('span'); s.className = 'w'; s.textContent = t; return s;
      });
      node.replaceWith(...bits);
    }
    statement.classList.add('split');
    words = [...statement.querySelectorAll('.w')];
  }

  // Chip cards: hover or focus opens them on a mouse; a tap toggles them; Escape or a tap
  // elsewhere closes. Cards near the right edge shift left to stay on screen.
  const chips = [...document.querySelectorAll('.has-card')];
  const fit = chip => {
    const card = chip.querySelector('.chip-card');
    chip.style.setProperty('--card-x', '0px');
    const r = card.getBoundingClientRect(), over = r.right - (innerWidth - 16);
    if (over > 0) chip.style.setProperty('--card-x', -over + 'px');
  };
  const setOpen = (chip, on) => { chip.classList.toggle('open', on); chip.querySelector('.chip-btn').setAttribute('aria-expanded', String(on)); if (on) fit(chip); };
  for (const chip of chips) {
    chip.addEventListener('pointerenter', () => fit(chip));
    chip.querySelector('.chip-btn').addEventListener('click', () => {
      const on = !chip.classList.contains('open');
      chips.forEach(c => c !== chip && setOpen(c, false));
      setOpen(chip, on);
    });
    chip.addEventListener('focusin', () => fit(chip));
  }
  document.addEventListener('pointerdown', e => { for (const c of chips) if (!c.contains(e.target)) setOpen(c, false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') chips.forEach(c => { if (c.classList.contains('open') || c.contains(document.activeElement)) { setOpen(c, false); c.querySelector('.chip-btn').blur(); } }); });

  // Tiles wipe open once as they enter.
  const tiles = [...document.querySelectorAll('.tile')];
  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -12% 0px' });
    tiles.forEach(t => io.observe(t));
  } else tiles.forEach(t => t.classList.add('in'));

  // Section name in the corner.
  const where = document.getElementById('where');
  const sections = [...document.querySelectorAll('[data-where]')];

  // Smooth scroll, if the library loaded and motion is welcome.
  let lenis = null;
  if (!reduced && window.Lenis) {
    lenis = new Lenis({ lerp: .1, smoothWheel: true });
    window.siteLenis = lenis;  // creation.js holds the page still during the landing
    if (root.classList.contains('pre')) lenis.stop();
    for (const a of document.querySelectorAll('a[href^="#"]')) {
      a.addEventListener('click', e => {
        const target = document.querySelector(a.getAttribute('href'));
        if (!target) return;
        e.preventDefault();
        lenis.scrollTo(target, { offset: 0, duration: 1.4 });
        history.replaceState(null, '', a.getAttribute('href'));
      });
    }
  }

  // Pointer state for the painting drift and the cursor label.
  let mx = 0, my = 0, cx = -200, cy = -200, tx = -200, ty = -200, cursorOn = false;
  addEventListener('pointermove', e => {
    mx = e.clientX / innerWidth - .5;
    my = e.clientY / innerHeight - .5;
    tx = e.clientX; ty = e.clientY;
  }, { passive: true });

  const cursor = document.getElementById('cursor');
  const cursorLabel = document.getElementById('cursor-label');
  for (const el of document.querySelectorAll('[data-cursor]')) {
    el.addEventListener('pointerenter', () => { cursorOn = true; cursorLabel.textContent = el.dataset.cursor; });
    el.addEventListener('pointerleave', () => { cursorOn = false; });
  }

  const art = document.getElementById('hero-art');
  let smx = 0, smy = 0, scale = 0;

  function frame(time) {
    if (lenis) lenis.raf(time);
    const y = scrollY, vh = innerHeight;

    // Progress bar and section name.
    const max = root.scrollHeight - vh;
    root.style.setProperty('--scroll', max > 0 ? (y / max).toFixed(4) : 0);
    let name = 'Index';
    for (const s of sections) if (s.getBoundingClientRect().top < vh * .5) name = s.dataset.where;
    if (where.textContent !== name) where.textContent = name;

    if (!reduced) {
      // Hero background: drifts a little against the cursor and lags the scroll for depth.
      if (art && y < vh * 1.2) {
        smx += (mx - smx) * .05; smy += (my - smy) * .05;
        art.style.setProperty('--mx', (wide.matches ? -smx * 22 : 0).toFixed(2) + 'px');
        art.style.setProperty('--my', (wide.matches ? -smy * 16 : 0).toFixed(2) + 'px');
        art.style.setProperty('--sy', (y * .35).toFixed(1) + 'px');
      }

      // Tiles: different depths.
      if (wide.matches) for (const t of tiles) {
        const rect = t.getBoundingClientRect();
        if (rect.bottom < -300 || rect.top > vh + 300) continue;
        const off = rect.top + rect.height / 2 - vh / 2;
        t.style.setProperty('--ty', (off * Number(t.dataset.speed || 0)).toFixed(1) + 'px');
      }

      // Statement words light up as it rises through the screen.
      if (words.length) {
        const r = statement.getBoundingClientRect();
        const prog = clamp((vh * .85 - r.top) / (r.height + vh * .35));
        const lit = Math.round(prog * words.length);
        words.forEach((w, i) => w.classList.toggle('on', i < lit));
      }

      // Cursor label eases after the pointer.
      if (finePointer.matches) {
        cx += (tx - cx) * .2; cy += (ty - cy) * .2;
        scale += ((cursorOn ? 1 : 0) - scale) * .18;
        cursor.style.setProperty('--cx', cx.toFixed(1) + 'px');
        cursor.style.setProperty('--cy', cy.toFixed(1) + 'px');
        cursor.style.setProperty('--cs', scale.toFixed(3));
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // One small "listening" line from the existing widget API.
  const slot = document.getElementById('now-listening');
  const api = window.LUNARION_API_BASE;
  if (!slot || !api) return;
  const safe = url => { try { const u = new URL(url); return u.protocol === 'https:' ? u.href : null; } catch { return null; } };
  // The band above the guestbook: the current track, leading to the media page.
  function band(track) {
    const state = document.getElementById('mb-state'), title = document.getElementById('mb-title'), art = document.getElementById('mb-art');
    const el = document.getElementById('media-band');
    if (!el) return;
    state.textContent = track.nowPlaying ? 'Listening now' : 'Last played';
    title.textContent = `${track.name}, ${track.artist}`;
    el.classList.toggle('is-playing', !!track.nowPlaying);
    try {
      const u = new URL(track.image);
      if (u.protocol === 'https:' && (u.hostname.endsWith('.mzstatic.com') || u.hostname.endsWith('fastly.net'))) art.style.backgroundImage = `url("${u.href}")`;
    } catch {}
  }
  fetch(api + '/api/listening', { signal: AbortSignal.timeout(8000) })
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(({ track }) => {
      dispatchEvent(new CustomEvent('listening', { detail: track || null }));
      if (!track?.name) return;
      band(track);
      const link = document.createElement('a');
      link.href = '/next/media/';
      link.textContent = track.name;
      const by = document.createElement('small');
      by.textContent = (track.nowPlaying ? 'Playing now, ' : '') + (track.artist || '');
      slot.replaceChildren(link, by);
    })
    .catch(() => {});
})();
