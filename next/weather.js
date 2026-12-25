// The weather in Rochester, NY, live from Open-Meteo (no key, no visitor data). It sets
// html[data-weather] (clear, cloudy, rain, snow, fog, storm), html.weather-night after dark there,
// and window.siteWeather, which plants.js reads for wet leaves, snow on the leaves, the light and
// the wind. This file draws what falls: rain or snow over the whole page, faint, and heavier
// where the plants are. Storms flash now and then. The readout beside the section name says what it is.
// The palette (palette.js) can preview any weather, or turn it off.
(() => {
  const root = document.documentElement;
  const KEY = 'jamie-weather', CACHE = 'jamie-weather-now', EVERY = 15 * 60 * 1000;
  const URL_ = 'https://api.open-meteo.com/v1/forecast?latitude=43.16&longitude=-77.61'
    + '&current=temperature_2m,weather_code,is_day,wind_speed_10m,cloud_cover&temperature_unit=fahrenheit&timezone=auto';
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || root.classList.contains('calm-motion');
  // December (december.js): a light snowfall whenever the sky is otherwise dry. Real rain, snow
  // and storms win, and turning the weather off in the palette turns this off too.
  const festive = () => !!window.december && ['clear', 'cloudy', 'fog'].includes(state.kind);
  // Spring (?season=spring): cherry petals drift down instead, the same way, whenever it's dry.
  const petals = () => window.season === 'spring' && ['clear', 'cloudy', 'fog'].includes(state.kind);
  const snowing = () => state.kind === 'snow' || festive() || petals();

  // WMO weather code → what the site shows, and how much of it (0..1).
  function read(code) {
    if (code <= 1) return ['clear', 0];
    if (code <= 3) return ['cloudy', 0];
    if (code === 45 || code === 48) return ['fog', 1];
    if (code >= 95) return ['storm', 1];
    if (code >= 71 && code <= 77 || code === 85 || code === 86) {
      return ['snow', { 71: .5, 73: .75, 75: 1, 77: .4, 85: .6, 86: 1 }[code] ?? .6];
    }
    if (code >= 51 && code <= 57) return ['rain', .35];
    return ['rain', { 61: .55, 63: .8, 65: 1, 66: .6, 67: .9, 80: .55, 81: .8, 82: 1 }[code] ?? .7];
  }
  const words = {
    0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog',
    51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 56: 'freezing drizzle', 57: 'freezing drizzle',
    61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain',
    71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'showers', 81: 'showers',
    82: 'heavy showers', 85: 'snow showers', 86: 'snow showers', 95: 'thunderstorm', 96: 'thunderstorm', 99: 'thunderstorm',
  };
  const previews = { clear: 0, cloudy: 3, rain: 63, snow: 73, fog: 45, storm: 95 };

  let live = null;       // the last real reading
  let mode = 'live';
  // A visitor's own pick, else a weather forced from the admin console (settings.js), else live.
  try { mode = localStorage.getItem(KEY) || window.siteSettings?.weather || 'live'; } catch {}

  const state = window.siteWeather = {
    kind: 'clear', amount: 0, night: false, wind: 10, temp: null, text: '', mode,
    set(next, keep = true) {          // keep: remember it for the next visit
      mode = state.mode = next;
      if (keep) try { next === 'live' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, next); } catch {}
      apply();
    },
  };

  function apply() {
    let code, night, wind, temp;
    if (mode === 'off') {
      Object.assign(state, { kind: 'off', amount: 0, night: false, wind: 10, text: '' });
    } else {
      if (mode === 'live') {
        if (!live) return paint();
        ({ code, night, wind, temp } = live);
      } else {
        code = previews[mode] ?? 0; night = live?.night ?? false; wind = mode === 'storm' ? 40 : 14; temp = live?.temp ?? null;
      }
      const [kind, amount] = read(code);
      const deg = temp == null ? '' : ` · ${Math.round(temp)}°F`;
      Object.assign(state, { kind, amount, night, wind, temp,
        text: `ROC 43.16°N${deg} · ${words[code] || kind}${mode === 'live' ? '' : ' (preview)'}` });
    }
    root.dataset.weather = state.kind;
    root.classList.toggle('weather-night', state.night);
    document.dispatchEvent(new CustomEvent('siteweather', { detail: state }));
    paint();
  }

  async function fetchLive() {
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
      if (cached && Date.now() - cached.at < EVERY - 60000) { live = cached; return apply(); }
    } catch {}
    try {
      const r = await fetch(URL_, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw Error();
      const { current: c } = await r.json();
      live = { at: Date.now(), code: c.weather_code, night: c.is_day === 0, wind: c.wind_speed_10m, temp: c.temperature_2m };
      try { sessionStorage.setItem(CACHE, JSON.stringify(live)); } catch {}
    } catch {
      if (!live) live = { at: Date.now(), code: 0, night: false, wind: 10, temp: null };   // can't reach it: fair weather
    }
    apply();
  }

  // The readout, in the fixed chrome next to the section name.
  const where = document.querySelector('.chrome-where');
  let readout = null;
  if (where) {
    readout = document.createElement('span');
    readout.className = 'chrome-weather';
    where.prepend(readout);
  }

  // What falls. One canvas over the page; drawn at 30 fps; nothing when there's nothing to draw.
  const canvas = document.createElement('canvas');
  canvas.className = 'weather-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const pen = canvas.getContext('2d');
  // Fog: a haze over the whole page, thickest low down (home.css shows it in fog).
  const haze = document.createElement('div');
  haze.className = 'weather-haze';
  haze.setAttribute('aria-hidden', 'true');
  haze.innerHTML = '<i></i><i></i>';
  document.body.append(haze);
  const flash = document.createElement('div');
  flash.className = 'weather-flash';
  flash.setAttribute('aria-hidden', 'true');
  let W = 0, H = 0, dpr = 1, drops = [], splashes = [], raf = 0, last = 0, nextFlash = 0, fallingSnow = false;
  const beds = [...document.querySelectorAll('[data-plants]')];
  const frameReady = window.makeFrameGate();

  function size() {
    dpr = Math.min(1.5, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  function spawn(d, top) {
    const snow = snowing();
    d.x = Math.random() * (W + 200) - 100;
    d.y = top ? -20 - Math.random() * 60 : Math.random() * H;
    d.z = .35 + Math.random() * .65;                    // nearness: speed, size and strength
    d.v = snow ? 22 + d.z * 46 : 900 + d.z * 700;        // px per second
    d.p = Math.random() * 6.28;                          // snow: sway phase, amplitude and pace
    d.sw = 8 + Math.random() * 18;
    d.f = .4 + Math.random() * .8;
    return d;
  }
  // A soft round flake, drawn once and stamped.
  const flake = document.createElement('canvas');
  flake.width = flake.height = 32;
  { const g = flake.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, '#fff'); r.addColorStop(.35, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 32, 32); }
  // A raindrop streak: a bright, slightly rounded head and a tail that fades out behind it,
  // soft at the sides. Drawn once per colour and stretched to each drop's speed and depth.
  const streaks = new Map();
  function streakIn(ink) {
    if (!streaks.has(ink)) {
      const c = document.createElement('canvas'); c.width = 16; c.height = 128;
      const g = c.getContext('2d');
      const along = g.createLinearGradient(0, 0, 0, 128);
      along.addColorStop(0, `rgb(${ink} / 0)`); along.addColorStop(.7, `rgb(${ink} / .55)`);
      along.addColorStop(.94, `rgb(${ink} / 1)`); along.addColorStop(1, `rgb(${ink} / 0)`);
      g.fillStyle = along; g.fillRect(0, 0, 16, 128);
      g.globalCompositeOperation = 'destination-in';
      const across = g.createLinearGradient(0, 0, 16, 0);
      across.addColorStop(0, 'rgba(0,0,0,0)'); across.addColorStop(.5, 'rgba(0,0,0,1)'); across.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = across; g.fillRect(0, 0, 16, 128);
      // A thin bright core, like light caught in the drop.
      g.globalCompositeOperation = 'source-over';
      const core = g.createLinearGradient(0, 40, 0, 124);
      core.addColorStop(0, 'rgba(255,255,255,0)'); core.addColorStop(1, 'rgba(255,255,255,.55)');
      g.fillStyle = core; g.fillRect(7, 40, 2, 84);
      streaks.set(ink, c);
    }
    return streaks.get(ink);
  }
  const tinted = new Map();
  function flakeIn(ink) {
    if (!tinted.has(ink)) {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'); g.drawImage(flake, 0, 0);
      g.globalCompositeOperation = 'source-in'; g.fillStyle = `rgb(${ink})`; g.fillRect(0, 0, 32, 32);
      tinted.set(ink, c);
    }
    return tinted.get(ink);
  }
  // A cherry petal: a rounded oval with a little notch at the tip, drawn once per colour and stamped.
  const petalSprites = new Map();
  function petalIn(ink) {
    if (!petalSprites.has(ink)) {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d');
      g.fillStyle = `rgb(${ink})`;
      g.beginPath(); g.moveTo(16, 30);
      g.bezierCurveTo(4, 22, 5, 6, 13, 3); g.lineTo(16, 7); g.lineTo(19, 3);
      g.bezierCurveTo(27, 6, 28, 22, 16, 30); g.fill();
      const shade = g.createLinearGradient(0, 30, 0, 2); shade.addColorStop(0, 'rgb(255 255 255 / .35)'); shade.addColorStop(1, 'rgb(0 0 0 / 0)');
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = shade; g.fillRect(0, 0, 32, 32);
      petalSprites.set(ink, c);
    }
    return petalSprites.get(ink);
  }
  function count() {
    const k = state.kind, a = state.amount;
    if (k === 'rain') return Math.round(70 + a * 150);
    if (k === 'storm') return 240;
    if (k === 'snow') return Math.round(45 + a * 70);
    if (festive()) return 38;
    if (petals()) return 30;
    return 0;
  }
  function paint() {
    if (readout) { readout.textContent = state.text; readout.hidden = !state.text; }
    const n = calm() ? 0 : count();
    if (!n) {
      cancelAnimationFrame(raf); raf = 0; drops = []; splashes = []; bits = []; rests = [];
      canvas.remove();
      return;
    }
    if (!canvas.isConnected) { document.body.append(canvas, flash); size(); }
    // Rain and snow fall at different speeds, so a change of sky starts them over.
    if (drops.length && fallingSnow !== snowing()) { drops = []; splashes = []; bits = []; rests = []; }
    fallingSnow = snowing();
    while (drops.length < n) drops.push(spawn({}, false));
    drops.length = n;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  function inPlants(x, y, rects) {
    for (const r of rects) if (x > r.left && x < r.right && y > r.top - 120 && y < r.bottom + 40) return true;
    return false;
  }
  // Things the rain lands on: the top edges of solid pieces of the page.
  const SURFACES = '[data-splash], .hero-planter, .board, .pill, .tile-media, .ch, .chip, .record, .gb-form, .gb-sheet, #contact, .mine button, .np-cover, .np, .media-band, .chrome-home';
  let surfaces = [], surfacesAt = 0;
  function edges(now) {
    if (now - surfacesAt < 250) return surfaces;
    surfacesAt = now;
    surfaces = [];
    if (root.classList.contains('pre')) return surfaces;
    for (const el of document.querySelectorAll(SURFACES)) {
      const r = el.getBoundingClientRect();
      if (r.width > 30 && r.top > 0 && r.top < H) surfaces.push(r);
    }
    return surfaces;
  }
  function landing(x, y0, y1, list) {
    for (const r of list) if (x > r.left && x < r.right && y1 >= r.top && y0 < r.top) return r;
    return null;
  }

  let bits = [], rests = [];
  function splash(x, r, ink) {
    splashes.push({ x, y: r.top, t: 0 });
    // Off an edge, the drops fly outward; in the middle, they scatter both ways.
    const edge = x - r.left < 14 ? -1 : r.right - x < 14 ? 1 : 0;
    for (let i = 0; i < 3; i++) {
      const dir = edge || (Math.random() < .5 ? -1 : 1);
      bits.push({ x, y: r.top - 1, vx: dir * (30 + Math.random() * (edge ? 110 : 60)), vy: -(70 + Math.random() * 110), t: 0, floor: edge ? H + 10 : r.top });
    }
    if (bits.length > 300) bits.splice(0, bits.length - 300);
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (document.hidden || !frameReady(now, 30)) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const snow = snowing(), storm = state.kind === 'storm';
    const slant = Math.min(.45, state.wind / 90) * (snow ? 1.6 : 1);   // wind leans the rain
    const rects = beds.map(b => b.getBoundingClientRect()).filter(r => r.bottom > -100 && r.top < H + 100 && r.width);
    const list = edges(now);
    const dark = root.dataset.theme === 'dark';
    const petal = snow && state.kind !== 'snow' && petals();
    const ink = petal ? (dark ? '244 196 210' : '222 140 164') : snow ? (dark ? '236 240 246' : '150 165 182') : (dark ? '206 220 236' : '92 108 126');
    const sprite = petal ? petalIn(ink) : snow ? flakeIn(ink) : null, rainSprite = snow ? null : streakIn(ink);

    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.clearRect(0, 0, W, H);
    pen.lineCap = 'round';
    for (const d of drops) {
      const fall = d.v * dt, y0 = d.y;
      if (snow) {
        d.p += dt * d.f;
        d.x += (Math.cos(d.p) * d.sw * d.f + slant * 40) * dt;
      } else d.x += fall * slant;
      d.y += fall;
      // Near drops land on things; far ones fall past, behind them.
      if (d.z > .5) {
        const r = landing(d.x, y0, d.y, list);
        if (r) {
          if (snow) { rests.push({ x: d.x, y: r.top, s: 1 + d.z * 2.4, t: 0 }); if (rests.length > 160) rests.shift(); }
          else if (Math.random() < .75) splash(d.x, r, ink);
          spawn(d, true); continue;
        }
      }
      if (d.y > H + 30 || d.x > W + 120 || d.x < -120) { spawn(d, true); continue; }
      const near = inPlants(d.x, d.y, rects);
      if (snow) {
        // Closer flakes are bigger and softer, like they're out of focus.
        const size = 3.5 + d.z * d.z * 10;
        pen.globalAlpha = (near ? .85 : .45) * (d.z > .85 ? .55 : .9);
        if (petal) {
          // Petals tumble as they fall: turning, and flipping edge-on and back.
          const s = (size + 3) * .9;
          pen.setTransform(dpr, 0, 0, dpr, d.x * dpr, d.y * dpr);
          pen.rotate(d.p * 1.7); pen.scale(Math.cos(d.p * 2.3) * .8 + .2 * Math.sign(Math.cos(d.p * 2.3)), 1);
          pen.drawImage(sprite, -s / 2, -s / 2, s, s);
          pen.setTransform(dpr, 0, 0, dpr, 0, 0);
        } else pen.drawImage(sprite, d.x - size / 2, d.y - size / 2, size, size);
      } else {
        // Three depths: far drops are hairlines, the middle ones crisp, and the nearest few wide,
        // long and faint, as if they're out of focus right in front of you.
        const front = d.z > .9;
        const len = (storm ? 34 : 24) * d.z * (front ? 1.9 : 1) * (.8 + d.f * .3);
        const wide = front ? 5 : .9 + d.z * 1.6;
        pen.globalAlpha = (near ? .8 : .32) * (front ? .35 : d.z);
        pen.setTransform(dpr, 0, 0, dpr, d.x * dpr, d.y * dpr);
        pen.rotate(-Math.atan(slant));
        pen.drawImage(rainSprite, -wide / 2, -len, wide, len);
        pen.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
    pen.globalAlpha = 1;
    // Snow that landed sits on the edge a moment, then melts.
    const stay = petal ? 4.5 : 2.4;   // petals lie where they land a little longer than snow does
    rests = rests.filter(f => (f.t += dt) < stay);
    for (const f of rests) {
      pen.globalAlpha = .8 * (1 - f.t / stay);
      pen.drawImage(sprite || flakeIn(ink), f.x - f.s, f.y - f.s * 1.4, f.s * 2, f.s * 2);
    }
    pen.globalAlpha = 1;
    // Splashes: a flat ring where it hit, and a few droplets thrown up that fall back.
    pen.lineWidth = .8;
    splashes = splashes.filter(s => (s.t += dt) < .22);
    for (const s of splashes) {
      const k = s.t / .22, r = 2 + k * 7;
      pen.strokeStyle = `rgb(${ink} / ${.5 * (1 - k)})`;
      pen.beginPath(); pen.ellipse(s.x, s.y, r, r * .3, 0, Math.PI, 0); pen.stroke();
    }
    pen.fillStyle = `rgb(${ink} / .6)`;
    bits = bits.filter(b => {
      b.t += dt; b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.t > 1.2 || (b.vy > 0 && b.y > b.floor)) return false;
      pen.globalAlpha = Math.max(0, 1 - b.t * 1.4);
      pen.fillRect(b.x - .7, b.y - .7, 1.4, 1.4);
      return true;
    });
    pen.globalAlpha = 1;
    // Storms: a soft flash every so often (never a strobe).
    if (storm && now > nextFlash) {
      if (nextFlash) {
        flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); state.flash = now;
        document.dispatchEvent(new Event('siteweatherflash'));
      }
      nextFlash = now + 9000 + Math.random() * 14000;
    }
  }

  addEventListener('resize', () => { if (canvas.isConnected) size(); });
  apply();
  fetchLive();
  setInterval(() => { if (!document.hidden) fetchLive(); }, EVERY);
})();
