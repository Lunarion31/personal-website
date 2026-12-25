// Media page: the "Listening" card. Reads /api/listening (Last.fm, or Cider when it's publishing)
// and /api/music-stats, the same endpoints the home page uses. The record slides out of its
// sleeve and spins while something is playing; with Cider there's a live position too.
(() => {
  const api = (window.LUNARION_API_BASE || '').replace(/\/+$/, '');
  const $ = id => document.getElementById(id);
  const np = $('np'), stateText = $('np-state-text'), trackEl = $('np-track'), artist = $('np-artist'), album = $('np-album');
  const art = $('np-art'), cover = $('np-cover'), link = $('np-link'), label = $('np-label');
  const time = $('np-time'), pos = $('np-pos'), dur = $('np-dur'), fill = $('np-fill');
  if (!np) return;
  if (!api) { stateText.textContent = 'Not connected right now.'; return; }

  const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const ago = s => {
    const diff = s - Date.now() / 1000;
    for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(diff) >= size) return relative.format(Math.round(diff / size), unit);
    return 'just now';
  };
  const num = n => Number.isSafeInteger(n) ? n.toLocaleString('en-US') : null;
  const clock = v => { v = Math.floor(Math.max(0, v)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
  const safe = (url, fallback) => { try { const u = new URL(url); return u.protocol === 'https:' ? u.href : fallback; } catch { return fallback; } };
  const artOk = url => { try { const u = new URL(url); return u.protocol === 'https:' && (['lastfm.freetls.fastly.net', 'lastfm-img.freetls.fastly.net'].includes(u.hostname) || u.hostname.endsWith('.mzstatic.com')); } catch { return false; } };
  const setRoll = (el, text) => { const r = el.querySelector('.roll'); if (r) r.querySelectorAll('span').forEach(s => { s.textContent = text; }); else el.textContent = text; };

  let playback = null;    // { position, duration, updatedAt, playing } when the source reports them
  // The tonearm: parked off to the side unless a song is playing, then on the record and moving
  // from the outer groove to the label with the song. The pivot never moves; the angle is worked
  // out from where the record sits, so when the record slides further out on hover, the arm
  // swings with it and the stylus stays in its groove. All lengths are in % of the sleeve (--s),
  // matching media.css: pivot at (136, 4); with the arm straight down, the stylus (under the
  // angled headshell) sits at (-2.87, 67.7) from the pivot. Record centre is 50% down, slid out
  // by 44% of its 94% width (50% on hover); grooves run from radius 44 in to the label at 17.
  const arm = np.querySelector('.np-arm'), visual = np.querySelector('.np-visual');
  let armHover = false, armFollow = 0;
  function armAngle(radius) {
    const cx = 3 + 47 + (armHover ? .5 : .44) * 94, cy = 50;
    let lo = -20, hi = 60;                       // the stylus moves inward as the angle grows
    const tx = -2.87, ty = 67.7;
    for (let k = 0; k < 28; k++) {
      const mid = (lo + hi) / 2, t = mid * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t);
      const d = Math.hypot(136 + tx * c - ty * sn - cx, 4 + tx * sn + ty * c - cy);
      if (d > radius) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }
  // On a song change the arm holds still while the record shuffles, then swings slowly to the new
  // song's spot (or back to rest if nothing's playing) before it starts tracking again.
  let armHeld = false, armSettle = 0;
  function paintArm(at) {
    if (!arm) return;
    if (np.classList.contains('is-swapping')) { armHeld = true; clearTimeout(armSettle); np.classList.remove('arm-tracking', 'arm-settle'); return; }
    let lead = 0;
    if (armHeld) {
      // Aim the swing at where the song will be when it lands (2.4s on), then leave that target
      // alone; retargeting every tick would restart the slow swing and make it stutter.
      armHeld = false;
      np.classList.add('arm-settle');
      lead = 2.4;
      armSettle = setTimeout(() => { np.classList.remove('arm-settle'); paintArm(songAt()); }, 2600);
    } else if (np.classList.contains('arm-settle')) return;
    if (at !== null && playback) at = Math.min(playback.duration, at + (playback.playing ? lead : 0));
    const on = !!playback?.playing && at !== null && np.classList.contains('is-loaded');
    if (on && !np.classList.contains('arm-tracking') && !np.classList.contains('arm-settle')) setTimeout(() => { if (!np.classList.contains('arm-settle')) np.classList.add('arm-tracking'); }, 1400);   // drop on first, then track
    if (!on) np.classList.remove('arm-tracking');
    arm.style.setProperty('--arm', on ? armAngle(44 - 27 * at / playback.duration).toFixed(2) + 'deg' : '-14deg');
  }
  // Hovering slides the record out (media.css, 1.1s). Swing the arm with the same timing.
  const armSync = over => {
    armHover = over;
    np.classList.add('arm-follow');
    clearTimeout(armFollow);
    armFollow = setTimeout(() => np.classList.remove('arm-follow'), 1150);
    paintArm(songAt());
  };
  visual?.addEventListener('pointerenter', () => armSync(true));
  visual?.addEventListener('pointerleave', () => armSync(false));
  function paintTime() {
    if (!playback) { time.hidden = true; paintArm(null); return; }
    time.hidden = false;
    const extra = playback.playing ? Math.min(600, Math.max(0, Date.now() / 1000 - playback.updatedAt)) : 0;
    const at = Math.max(0, Math.min(playback.duration, playback.position + extra + scratch));
    pos.textContent = clock(at); dur.textContent = clock(playback.duration);
    fill.style.width = (at / playback.duration * 100).toFixed(2) + '%';
    paintArm(at);
  }
  // Where the song is right now, in seconds (null when the source doesn't report it).
  const songAt = () => {
    if (!playback) return null;
    const extra = playback.playing ? Math.min(600, Math.max(0, Date.now() / 1000 - playback.updatedAt)) : 0;
    return Math.max(0, Math.min(playback.duration, playback.position + extra + scratch));
  };
  setInterval(() => { if (!document.hidden) paintTime(); }, 1000);

  // The record is a real one: grab the bare vinyl and turn it. It follows your hand, the time
  // scrubs with it (one turn is 10 s of song, so you can feel it), and when you let go it coasts on
  // what you gave it, then finds its speed again and the time slides back to where the song is.
  { const foot = document.querySelector('.media-foot');
    if (foot) new IntersectionObserver(([e]) => document.documentElement.classList.toggle('at-foot', e.isIntersecting), { rootMargin: '0px 0px -40px 0px' }).observe(foot); }

  let scratch = 0;
  {
    const disc = np.querySelector('.np-disc'), grooves = np.querySelector('.np-grooves');
    const TURN = 1.8, reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let angle = 0, speed = 0, hand = null, last = 0, raf = 0;
    const cruise = () => np.classList.contains('is-playing') && !reduce.matches ? 360 / TURN : 0;   // deg/s
    const center = () => { const r = grooves.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const at = e => { const [cx, cy] = center(); return Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI; };
    const turn = deg => { angle += deg; grooves.style.transform = `rotate(${angle}deg)`; };
    function frame(now) {
      const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
      if (!hand) {
        speed += (cruise() - speed) * Math.min(1, dt * 2.2);          // coast, then back to speed
        turn(speed * dt);
        if (scratch) { scratch *= Math.pow(.02, dt); if (Math.abs(scratch) < .05) scratch = 0; paintTime(); }
      }
      const idle = !hand && !scratch && Math.abs(speed - cruise()) < .5 && !cruise();
      raf = idle || document.hidden ? 0 : requestAnimationFrame(frame);
    }
    const wake = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
    grooves.style.animation = 'none';
    new MutationObserver(wake).observe(np, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', wake);
    wake();

    disc.addEventListener('pointerdown', e => {
      if (e.button) return;
      hand = { a: at(e), t: performance.now() };
      disc.setPointerCapture(e.pointerId);
      np.classList.add('is-scratching');
      e.preventDefault();
    });
    disc.addEventListener('pointermove', e => {
      if (!hand) return;
      const a = at(e), now = performance.now();
      let d = a - hand.a; if (d > 180) d -= 360; if (d < -180) d += 360;
      turn(d);
      speed = Math.max(-1080, Math.min(1080, speed * .6 + d / Math.max(.016, (now - hand.t) / 1000) * .4));   // what it'll coast on
      if (playback) { scratch += d / 360 * 10; paintTime(); }
      hand = { a, t: now };
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      disc.addEventListener(type, () => { if (!hand) return; if (Math.abs(scratch) > 2) window.foundEgg?.('record'); if (performance.now() - hand.t > 80) speed = 0; hand = null; np.classList.remove('is-scratching'); wake(); });
    }
  }

  // The last track that loaded is kept in this browser, so if the music can't be reached the
  // card still shows what was last playing instead of an empty sleeve.
  const KEEP = 'jamie-last-track';
  const remember = track => { try { localStorage.setItem(KEEP, JSON.stringify(track)); } catch {} };
  const recall = () => { try { return JSON.parse(localStorage.getItem(KEEP)); } catch { return null; } };

  async function listening() {
    let track;
    try {
      const response = await fetch(api + '/api/listening', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error();
      ({ track } = await response.json());
      if (track) remember(track);
    } catch {
      track = recall();
      if (!track) { stateText.textContent = 'Can’t reach the music right now.'; return; }
      track = { ...track, nowPlaying: false, position: null };   // old news: don't spin or tick
    }
    swap(track);
  }

  // A new song: the record slides back into its sleeve, the sleeve changes, and the new record
  // slides out. The same song (or the first load) just repaints.
  let shown = null;
  let last = null, swapping = 0;
  function swap(track, force = false) {
    last = track;
    const key = track ? `${track.name}\n${track.artist}` : '';
    const changed = force || (shown !== null && key !== shown);
    shown = key;
    if (swapping) return;   // mid-shuffle already: it paints whatever is newest when it lands
    if (!changed || matchMedia('(prefers-reduced-motion: reduce)').matches) return paint(track);
    np.classList.add('is-swapping');
    swapping = setTimeout(() => {
      swapping = 0;
      paint(last);
      np.classList.remove('is-swapping');
      np.classList.add('is-new');
      setTimeout(() => np.classList.remove('is-new'), 1200);
    }, 650);
  }

  function paint(track) {
      np.classList.add('is-loaded');
      if (!track) {
        stateText.textContent = 'Nothing played lately.'; np.classList.remove('is-playing');
        nowTrack = playback = null; showLyrics(false); paintTime(); return;
      }
      np.classList.toggle('is-playing', !!track.nowPlaying);
      const when = Number.isSafeInteger(track.scrobbledAt) && track.scrobbledAt > 0 ? ` · ${ago(track.scrobbledAt)}` : '';
      stateText.textContent = track.nowPlaying ? 'Playing now' : `Last listened to${when}`;
      trackEl.textContent = track.name || '';
      artist.textContent = track.artist || '';
      album.textContent = track.album || '';
      const href = safe(track.url, 'https://www.last.fm/user/LunaClient');
      cover.href = href;
      cover.setAttribute('aria-label', `${track.name} by ${track.artist}`);
      link.href = href;
      setRoll(link, /music\.apple\.com/.test(href) ? 'Open in Apple Music' : 'Open on Last.fm');
      if (track.image && artOk(track.image)) {
        if (art.getAttribute('src') !== track.image) art.src = track.image;
        art.alt = track.album ? `${track.album} cover` : 'Album cover';
        art.hidden = false;
        label.style.backgroundImage = `url("${track.image}")`;
        const top = $('pl-top'); if (top && !$('pl')?.classList.contains('has-pick')) { top.style.backgroundImage = `url("${track.image}")`; top.classList.add('has-art'); }
      } else { art.hidden = true; label.style.backgroundImage = ''; }
      // Heartbeats repaint the same song every few seconds; only a different song resets the lyrics.
      const sameSong = nowTrack && nowTrack.name === track.name && nowTrack.artist === track.artist;
      nowTrack = track;
      if (!sameSong) { lyricLines = null; lyricFor = ''; if (np.classList.contains('show-lyrics')) showLyrics(false); }
      playback = Number.isFinite(track.duration) && track.duration > 0 && Number.isFinite(track.position)
        ? { position: track.position, duration: track.duration, updatedAt: track.updatedAt || Date.now() / 1000, playing: !!track.nowPlaying } : null;
      paintTime();
      if (!track.nowPlaying || !playback) { if (np.classList.contains('show-lyrics')) showLyrics(false); }
      else if (wantLyrics && !np.classList.contains('show-lyrics')) lyricsOn();   // still hovering: pick the new song's lyrics up
  }

  // Hover (or focus) the cover while a song is playing and the title turns into the line being
  // sung right now, following the song. Synced lyrics come from LRCLIB through the Worker.
  // One line at a time; songs without synced lyrics just keep their title.
  let nowTrack = null, lyricLines = null, lyricFor = '', lyricTimer = 0;
  const lyricEl = document.createElement('p');
  lyricEl.className = 'np-lyric';
  lyricEl.setAttribute('aria-hidden', 'true');
  const stack = document.createElement('div');
  stack.className = 'np-title-stack';
  trackEl.replaceWith(stack);
  stack.append(trackEl, lyricEl);
  // The title slot's height changes with what's in it (a longer lyric wraps to more lines). The
  // column is bottom-aligned, so animate that height and everything above it glides instead of jumping.
  let glideEnd = 0;
  // Call with the slot's height from before the content changed.
  function glideStack(from) {
    stack.style.height = '';
    const to = stack.getBoundingClientRect().height;
    if (Math.abs(to - from) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    stack.style.height = from + 'px';
    void stack.offsetHeight;
    stack.style.height = to + 'px';
    clearTimeout(glideEnd);
    glideEnd = setTimeout(() => { stack.style.height = ''; }, 520);
  }
  addEventListener('resize', () => { stack.style.height = ''; });
  async function loadLyrics() {
    const t = nowTrack, key = t ? `${t.artist}\u0000${t.name}` : '';
    if (!t || !api || key === lyricFor) return lyricLines;
    lyricFor = key; lyricLines = null;
    try {
      const q = new URLSearchParams({ artist: t.artist || '', track: t.name || '', album: t.album || '', duration: Math.round(t.duration || 0) });
      const r = await fetch(api + '/api/lyrics?' + q, { signal: AbortSignal.timeout(10000) });
      const { lines } = r.ok ? await r.json() : { lines: [] };
      if (lyricFor === key) lyricLines = Array.isArray(lines) ? lines : [];
    } catch { if (lyricFor === key) lyricLines = []; }
    return lyricLines;
  }
  // Each word's start and end inside a line. Word-stamped lyrics give them exactly; otherwise the
  // line's time (up to the next line, or roughly singing pace) is shared out by word length.
  let lineAt = -2, words = [];
  function wordTimes(i) {
    const line = lyricLines[i], next = lyricLines[i + 1];
    const parts = line.words?.length ? line.words.map(x => x.w) : (line.text || '').split(/\s+/).filter(Boolean);
    if (!parts.length) return [];
    const stop = Math.min(next ? next.t : line.t + 6, line.e ?? Infinity);   // Apple's timing gives each line an end
    if (line.words?.length) {
      return line.words.map((x, k) => {
        const end = x.e ?? (k + 1 < line.words.length ? line.words[k + 1].t : Math.min(stop, x.t + Math.max(.35, x.w.length * .09)));
        return { w: x.w, s: x.t, e: Math.max(x.t + .08, end) };
      });
    }
    const chars = parts.reduce((n, w) => n + w.length + 1, 0);
    const span = Math.max(.6, Math.min(stop - line.t - .1, chars * .075 + .3));
    let s = line.t;
    return parts.map(w => { const e = s + span * (w.length + 1) / chars; const out = { w, s, e }; s = e; return out; });
  }
  function lyricTick() {
    const at = songAt();
    if (at === null || !lyricLines?.length) return showLyrics(false);
    let i = -1;
    while (i + 1 < lyricLines.length && lyricLines[i + 1].t <= at + .15) i++;
    // A long gap after a timed line has ended (an instrumental break): rest instead of holding it.
    const cur = lyricLines[i], nxt = lyricLines[i + 1];
    if (cur?.e !== undefined && at > cur.e + 1.5 && (!nxt || nxt.t - cur.e > 4)) i = -1 - i - 1;
    if (i !== lineAt) {
      const before = stack.getBoundingClientRect().height;
      lineAt = i;
      // Negative i: before the first line, or resting in a gap. Lines without real word timing
      // (no karaoke stamps from Apple or LRCLIB) show whole, in full white, instead of a guessed fill.
      const text = i < 0 ? '' : (lyricLines[i].text || '').trim();
      const timed = i >= 0 && lyricLines[i].words?.length > 0;
      words = timed ? wordTimes(i) : [];
      lyricEl.replaceChildren(...(words.length ? words.flatMap((x, k) => {
        const el = document.createElement('span');
        el.className = 'w'; el.textContent = x.w; x.el = el;
        return k ? [document.createTextNode(' '), el] : [el];
      }) : [document.createTextNode(text || '♪')]));
      lyricEl.classList.toggle('rest', !words.length && !text);
      lyricEl.classList.remove('line-in'); void lyricEl.offsetWidth; lyricEl.classList.add('line-in');
      glideStack(before);
    }
    for (const x of words) x.el.style.setProperty('--p', Math.max(0, Math.min(1, (at - x.s) / (x.e - x.s))).toFixed(3));
  }
  function showLyrics(on) {
    cancelAnimationFrame(lyricTimer);
    np.classList.toggle('show-lyrics', on);
    if (!on) { const before = stack.getBoundingClientRect().height; lineAt = -2; lyricEl.textContent = ''; glideStack(before); return; }
    const loop = () => { if (!np.classList.contains('show-lyrics')) return; lyricTick(); lyricTimer = requestAnimationFrame(loop); };
    loop();
  }
  let wantLyrics = false;
  async function lyricsOn() {
    wantLyrics = true;
    if (!nowTrack?.nowPlaying || !playback) return;
    const lines = await loadLyrics();
    if (wantLyrics && lines?.length && nowTrack?.nowPlaying) showLyrics(true);
  }
  function lyricsOff() { wantLyrics = false; showLyrics(false); }
  cover.addEventListener('pointerenter', lyricsOn);
  cover.addEventListener('pointerleave', lyricsOff);
  cover.addEventListener('focus', lyricsOn);
  cover.addEventListener('blur', lyricsOff);

  async function stats() {
    try {
      const response = await fetch(api + '/api/music-stats', { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error();
      const d = await response.json();
      $('st-total').textContent = num(d.scrobbles) ?? '—';
      $('st-since').textContent = Number.isSafeInteger(d.registeredAt) && d.registeredAt > 0 ? String(new Date(d.registeredAt * 1000).getUTCFullYear()) : '—';
      for (const [key, v] of [['artist', d.topArtist], ['track', d.topTrack]]) {
        const a = $('st-' + key), n = $(`st-${key}-n`);
        a.textContent = v?.name || 'Nothing this week';
        if (v?.url) a.href = safe(v.url, '#'); else a.removeAttribute('href');
        const plays = num(v?.plays);
        n.textContent = v ? [key === 'track' && v.artist ? v.artist : '', plays ? `${plays} ${v.plays === 1 ? 'play' : 'plays'}` : ''].filter(Boolean).join(' · ') : '';
      }
      $('np-stats').hidden = false;
    } catch {}
  }

  // Playlist card. playlist.json comes from scripts/build-playlist.py (song, artist, album, year
  // only). It fills in the totals, then "Pull a record" drops a random song onto the stack.
  const pl = $('pl'), count = $('pl-n');
  const still = (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion'));
  function rollCount() {
    const target = Number(count.dataset.n) || 0;
    if (still || !('IntersectionObserver' in window)) { count.textContent = target.toLocaleString('en-US'); return; }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now(), D = 1400;
      const step = now => {
        const k = Math.min(1, (now - t0) / D);
        count.textContent = Math.round(target * (1 - Math.pow(1 - k, 4))).toLocaleString('en-US');
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: .4 });
    io.observe(count);
  }
  if (pl) {
    let tracks = [], covers = [], last = -1, busy = false, current = null;
    const back = ['s1', 's2', 's3', 's4', 's5'].map(c => pl.querySelector('.' + c));  // back to front
    const cover = (t, size = 300) => {
      const p = covers[t?.[4]];
      return typeof p === 'string' && /^[a-z0-9-]+\.mzstatic\.com\/image\/thumb\/[^\s"'()]+$/.test(p) ? `https://${p}/${size}x${size}bb.jpg` : '';
    };
    const wear = (el, url) => { el.style.backgroundImage = url ? `url("${url}")` : ''; el.classList.toggle('has-art', !!url); };
    const load = url => new Promise(done => { if (!url) return done(); const im = new Image(); im.onload = im.onerror = done; im.src = url; setTimeout(done, 1500); });
    const result = $('pl-result'), pick = $('pl-pick');
    const list = a => a.map(([n]) => n).join(', ');
    fetch('/next/media/playlist.json').then(r => r.ok ? r.json() : Promise.reject()).then(d => {
      tracks = Array.isArray(d.tracks) ? d.tracks : [];
      covers = Array.isArray(d.art) ? d.art : [];
      // The back four sleeves get random covers from the playlist.
      const withArt = tracks.filter(t => cover(t));
      for (let k = 0; k < 4 && withArt.length; k++) wear(back[k], cover(withArt.splice(Math.floor(Math.random() * withArt.length), 1)[0]));
      if (Number.isSafeInteger(d.count)) count.dataset.n = d.count;
      if (Number.isSafeInteger(d.artists)) $('pl-artists').textContent = d.artists.toLocaleString('en-US');
      if (Number.isSafeInteger(d.hours)) $('pl-hours').textContent = d.hours.toLocaleString('en-US');
      if (d.topArtists?.length) $('pl-top-artists').textContent = list(d.topArtists);
      if (d.topGenres?.length) $('pl-genres').textContent = list(d.topGenres);
      result.firstElementChild.textContent = `Pull one of the ${(d.count || tracks.length).toLocaleString('en-US')} at random.`;
    }).catch(() => {}).finally(rollCount);

    function pull() {
      if (!tracks.length || busy) return;
      let i; do { i = Math.floor(Math.random() * tracks.length); } while (tracks.length > 1 && i === last);
      last = i;
      const track = tracks[i], [name, artist, album, year] = track, art = cover(track, 600);
      const show = () => {
        // The last record you pulled goes onto the stack, and everything behind it moves back one.
        if (current) {
          for (let k = 0; k < 4; k++) wear(back[k], back[k + 1].classList.contains('has-art') ? back[k + 1].style.backgroundImage.slice(5, -2) : '');
          wear(back[4], current);
        }
        current = art;
        $('pl-pick-name').textContent = name;
        $('pl-pick-by').textContent = [artist, year || ''].filter(Boolean).join(', ');
        pick.className = 'pl-sleeve pl-pick v' + (i % 4);
        wear(pick, art);
        pl.style.setProperty('--tilt', (Math.random() * 8 - 4).toFixed(1) + 'deg');
        const a = document.createElement('a');
        a.href = 'https://music.apple.com/us/search?term=' + encodeURIComponent(`${name} ${artist}`);
        a.target = '_blank'; a.rel = 'noopener';
        a.textContent = name;
        const by = document.createElement('span');
        by.className = 'mono';
        by.textContent = ` by ${artist}${album ? `, from ${album}` : ''}`;
        result.replaceChildren(a, by);
        pl.classList.remove('is-pulling');
        pl.classList.add('has-pick');
        busy = false;
      };
      busy = true;
      const ready = load(art);
      if (pl.classList.contains('has-pick') && !still) { pl.classList.add('is-pulling'); Promise.all([ready, new Promise(r => setTimeout(r, 200))]).then(show); }
      else ready.then(show);
    }
    $('pl-pull').addEventListener('click', pull);
    $('pl-pull-btn').addEventListener('click', pull);
  }

  // Games: Steam art per row. Mouse: one card follows the pointer, eased, tilting with its speed.
  // The list in the HTML is a fallback: the Worker's /api/steam-recent replaces it with the ten
  // games last played on Steam (with hours), and if that fails the hand-picked list stays and only
  // its hours are fetched.
  const games = $('game-list'), peek = $('game-peek');
  if (games) {
    const steam = (li, kind) => (!kind && li.dataset.src) || `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${li.dataset.app}/${kind || li.dataset.art || 'library_600x900'}.jpg`;
    const showHours = (li, h) => { if (Number.isSafeInteger(h) && h > 0) li.querySelector('.game-hrs').textContent = `${h.toLocaleString('en-US')} h`; };
    // Not every game has the tall library cover; fall back to the wide store header, then to no art.
    // Probed with a plain Image (the row thumbnails are hidden on desktop, where a lazy <img> would
    // never load), which also warms the cache for the hover card.
    const dress = li => {
      showHours(li, Number(li.dataset.hours));
      const im = document.createElement('img');
      im.className = 'game-thumb'; im.alt = '';
      li.insertBefore(im, li.children[1]);
      const probe = new Image();
      probe.onerror = () => {
        // The Worker names the real header image for newer games, whose art sits under hashed paths.
        if (li.dataset.header && probe.src !== li.dataset.header) { probe.src = li.dataset.header; return; }
        if (!li.dataset.art && !li.dataset.header) { li.dataset.art = 'header'; probe.src = steam(li); }
        else { li.dataset.art = 'none'; im.remove(); }
      };
      probe.onload = () => { im.src = probe.src; if (probe.src === li.dataset.header) li.dataset.src = probe.src; };
      probe.src = steam(li);
    };
    const row = (g, i) => {
      const li = document.createElement('li');
      li.dataset.app = g.app; li.dataset.hours = g.hours || '';
      if (typeof g.art === 'string' && /^https:\/\/[a-z.]*steamstatic\.com\//.test(g.art)) li.dataset.header = g.art;
      const num = document.createElement('span'); num.className = 'mono'; num.textContent = String(i + 1).padStart(2, '0');
      const name = document.createElement('span'); name.className = 'game-name'; name.textContent = g.name;
      const hrs = document.createElement('span'); hrs.className = 'game-hrs mono';
      li.append(num, name, hrs);
      return li;
    };
    for (const li of games.children) dress(li);
    fetch(`${api}/api/steam-recent`, { signal: AbortSignal.timeout(10000) })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(({ games: recent }) => {
        const valid = (Array.isArray(recent) ? recent : []).filter(g => Number.isSafeInteger(g?.app) && typeof g.name === 'string');
        if (valid.length < 3) return Promise.reject();
        games.replaceChildren(...valid.map(row));
        for (const li of games.children) dress(li);
        games.dataset.live = '';
      })
      .catch(() => {
        // Fall back to the hand-picked list, with live hours where the Worker has them.
        const rows = [...games.children];
        return fetch(`${api}/api/steam-hours?apps=${rows.map(li => li.dataset.app).join(',')}`, { signal: AbortSignal.timeout(10000) })
          .then(r => r.ok ? r.json() : Promise.reject())
          .then(({ hours }) => { for (const li of rows) showHours(li, hours?.[li.dataset.app]); });
      }).catch(() => {});
    const fine = matchMedia('(hover: hover) and (pointer: fine)');
    if (peek && fine.matches) {
      const img = peek.querySelector('img');
      let x = 0, y = 0, tx = 0, ty = 0, raf = 0, active = null;
      const tick = () => {
        const dx = tx - x; x += dx * .18; y += (ty - y) * .18;
        const tilt = still ? 0 : Math.max(-14, Math.min(14, dx * .12));
        peek.style.transform = `translate(${x}px, ${y - peek.offsetHeight / 2}px) rotate(${tilt}deg)`;
        raf = (active || Math.abs(dx) > .5) ? requestAnimationFrame(tick) : 0;
      };
      games.addEventListener('pointermove', e => {
        const li = e.target.closest('li');
        // Sit just past the end of the name so it never covers what you're pointing at.
        const end = li ? li.querySelector('.game-name').getBoundingClientRect().right + 32 : 0;
        tx = Math.min(Math.max(e.clientX + 28, end), innerWidth - peek.offsetWidth - 16); ty = e.clientY;
        if (li && li.dataset.art === 'none') { active = null; peek.classList.remove('on'); return; }
        if (li && li !== active) {
          if (!active) { x = tx; y = ty; }
          active = li;
          const src = steam(li);
          if (img.getAttribute('src') !== src) {
            img.classList.add('swap');
            setTimeout(() => { img.src = src; img.classList.remove('swap'); }, peek.classList.contains('on') ? 90 : 0);
          }
          peek.classList.add('on');
        }
        if (!raf) raf = requestAnimationFrame(tick);
      });
      games.addEventListener('pointerleave', () => { active = null; peek.classList.remove('on'); });
      addEventListener('scroll', () => { if (active) { active = null; peek.classList.remove('on'); } }, { passive: true });
    }
  }

  // Local testing only: replay the song-change animation.
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    const b = Object.assign(document.createElement('button'), { textContent: 'Replay song change', className: 'pill ghost mono' });
    b.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:9999';
    b.onclick = () => { if (last) swap(last, true); };
    document.body.append(b);
  }

  window.lunarionListening ={ reload: () => Promise.all([listening(), stats()]) };
  listening(); stats();
  // Check again just after the song should end (or every 30 s when there's no clock), and as
  // soon as the tab comes back, so a page left open follows along.
  let poll = 0;
  function next() {
    clearTimeout(poll);
    let wait = 30000;
    if (playback?.playing) {
      const left = playback.duration - (playback.position + Date.now() / 1000 - playback.updatedAt);
      wait = Math.max(4000, Math.min(60000, left * 1000 + 3000));
    }
    poll = setTimeout(async () => { if (!document.hidden) await listening(); next(); }, wait);
  }
  next();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) listening().then(next); });

  // Live updates: the Worker pushes the moment the Cider plugin reports a change (worker/live.mjs),
  // so skips and pauses show up right away. Polling above keeps running as the fallback.
  let live = null, liveRetry = 1000;
  function connectLive() {
    if (!api || live || document.hidden || !('WebSocket' in window)) return;
    let ws, ping = 0;
    try { ws = new WebSocket(api.replace(/^http/, 'ws') + '/api/listening/live'); } catch { return; }
    live = ws;
    ws.addEventListener('open', () => {
      liveRetry = 1000;
      ping = setInterval(() => { try { ws.send('ping'); } catch {} }, 45000);
    });
    ws.addEventListener('message', e => {
      if (e.data === 'pong' || live !== ws) return;
      try {
        const { track } = JSON.parse(e.data);
        if (track === undefined) return;
        if (track) remember(track);
        swap(track);
        next();
      } catch {}
    });
    ws.addEventListener('close', () => {
      clearInterval(ping);
      if (live !== ws) return;   // closed by us, or already replaced
      live = null;
      if (!document.hidden) setTimeout(connectLive, liveRetry);
      liveRetry = Math.min(60000, liveRetry * 2);
    });
  }
  connectLive();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { try { live?.close(1000); } catch {} live = null; }
    else connectLive();
  });
})();
