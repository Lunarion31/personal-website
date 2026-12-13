// Seasonal themes. Loaded in <head>, before anything draws, so the html class is set from the first frame.
// Jolly (html.december): weather.js snows when the sky is otherwise dry, plants.js grows a fir wood and
// turns the fairy lights red, green and white, and media.css frosts the record sleeve and the lyrics.
// Spring and summer (html.season-spring / -summer, window.season) swap the plants in plants.js.
// The theme follows the calendar (Auto):
//   Jolly   Dec 1 – Jan 6 (through Twelfth Night)
//   Spring  Mar 20 – Jun 20
//   Summer  Jun 21 – Sep 22
//   the usual plants the rest of the year.
// Visitors can pin one in the command palette's Theme row (kept in localStorage as jamie-season:
// usual, jolly, spring or summer; none means Auto). Testing: ?season=jolly / spring / summer / usual,
// or ?season=auto, wins for the rest of the tab's visit.
(() => {
  const root = document.documentElement;
  const THEMES = ['usual', 'jolly', 'spring', 'summer'];
  const now = new Date(), md = (now.getMonth() + 1) * 100 + now.getDate();
  const auto = md >= 1201 || md <= 106 ? 'jolly' : md >= 320 && md <= 620 ? 'spring' : md >= 621 && md <= 922 ? 'summer' : 'usual';
  let pinned = null;
  try {
    const ask = new URLSearchParams(location.search).get('season');
    if (ask !== null) sessionStorage.setItem('jamie-season', ask === 'off' ? 'usual' : ask);
    pinned = sessionStorage.getItem('jamie-season') || localStorage.getItem('jamie-season');
    // Older visitors who switched jolly mode off: keep it off while it would be on.
    if (!pinned && auto === 'jolly' && localStorage.getItem('jamie-jolly') === 'off') pinned = 'usual';
  } catch {}
  if (!THEMES.includes(pinned)) pinned = null;
  // A theme forced from the admin console (settings.js) stands in for Auto; a visitor's own pick still wins.
  const forced = THEMES.includes(window.siteSettings?.theme) ? window.siteSettings.theme : null;
  const theme = pinned || forced || auto;
  window.themeAuto = auto; window.themePinned = pinned; window.theme = theme;
  const season = theme === 'spring' || theme === 'summer' ? theme : null;
  window.season = season;
  if (season) root.classList.add('season-' + season);
  const on = theme === 'jolly';
  window.december = on;
  if (!on) return;
  root.classList.add('december');

  // Snow piling up on the footer: the longer you stay on the page, the deeper it gets. Starts
  // bare on every load. On the home page it sits on the footer's top edge, where the plants come
  // up; on the other pages it lies along the bottom, round the roots of the footer bed.
  // banks(): the same snow, already settled, along the roots of every band of plants between sections.
  function drift(foot = document.querySelector('[data-drift]'), bank = 0) {
    if (!foot) return;
    const canvas = document.createElement('canvas');
    canvas.className = bank ? 'drift drift-bank' : 'drift drift-' + foot.dataset.drift;
    canvas.setAttribute('aria-hidden', 'true');
    if (bank) {
      if (getComputedStyle(foot).position === 'static') foot.style.position = 'relative';
      // Plants root 10px above the bed's top edge, less its sink (plants.js); the bank sits there.
      canvas.style.setProperty('--root', (10 - (Number(foot.dataset.plantsSink) || 0)) + 'px');
    }
    foot.append(canvas);
    const pen = canvas.getContext('2d');
    const MAX = bank || 38, TAU = bank ? 1e-3 : 260, TALL = 64;   // px deep at most; seconds to get most of the way there
    const seed = Array.from({ length: 6 }, () => [Math.random() * 6.283, .6 + Math.random() * 1.4]);
    const mounds = Array.from({ length: 9 }, () => [Math.random(), 50 + Math.random() * 150, .25 + Math.random() * .45]);
    let shown = 0, start = performance.now(), hiddenFor = 0, hiddenAt = 0, W = 0, dpr = 1;
    // How high the snow is at x (0..1 across), as a share of the drift's depth.
    const lump = x => {
      let n = 0;
      for (const [p, f] of seed) n += Math.sin(x * 6.283 * f * 3 + p) / seed.length;
      let m = 0;
      for (const [c, w, h] of mounds) { const d = (x - c) * W / w; m += h * Math.exp(-d * d); }
      return Math.min(1.5, Math.max(.2, .62 + n * .3 + m));   // capped, so stacked mounds never hit the canvas top
    };
    function size() {
      dpr = Math.min(2, devicePixelRatio || 1);
      W = foot.clientWidth || innerWidth;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(TALL * dpr);
      shown = -1;
    }
    function draw() {
      if (document.hidden) return;
      const age = (performance.now() - start - hiddenFor) / 1000;
      const depth = MAX * (1 - Math.exp(-age / TAU));
      if (Math.abs(depth - shown) < .25) return;
      shown = depth;
      const dark = root.dataset.theme === 'dark';
      pen.setTransform(dpr, 0, 0, dpr, 0, 0);
      pen.clearRect(0, 0, W, TALL);
      if (depth < .5) return;
      pen.beginPath();
      pen.moveTo(-4, TALL);
      for (let x = -4; x <= W + 4; x += 6) pen.lineTo(x, TALL - depth * lump(x / W));
      pen.lineTo(W + 4, TALL);
      pen.closePath();
      const fill = pen.createLinearGradient(0, TALL - depth * 1.4, 0, TALL);
      // Snow in the shade after dark: blue-grey, brightest where the top catches the light.
      if (dark) { fill.addColorStop(0, '#b9c4d0'); fill.addColorStop(.5, '#7f8c9b'); fill.addColorStop(1, '#4a5461'); }
      else { fill.addColorStop(0, '#ffffff'); fill.addColorStop(.6, '#e6edf4'); fill.addColorStop(1, '#c9d5e1'); }
      pen.filter = 'blur(1.4px)';   // a soft top, no hard edge
      pen.globalAlpha = dark && !bank ? .82 : 1;   // banks stay solid, so the plants behind don't show through
      pen.fillStyle = fill;
      pen.fill();
      pen.filter = 'none';
      pen.globalAlpha = 1;
      // The base fades out into whatever it's lying on.
      const base = pen.createLinearGradient(0, TALL - 18, 0, TALL);
      base.addColorStop(0, 'rgba(0,0,0,0)'); base.addColorStop(1, 'rgba(0,0,0,1)');
      pen.globalCompositeOperation = 'destination-out';
      pen.fillStyle = base;
      pen.fillRect(0, TALL - 18, W, 18);
      if (bank) {
        // And a bank thins away at both ends instead of stopping square.
        const ends = pen.createLinearGradient(0, 0, W, 0), f = Math.min(.25, 90 / W);
        ends.addColorStop(0, 'rgba(0,0,0,1)'); ends.addColorStop(f, 'rgba(0,0,0,0)');
        ends.addColorStop(1 - f, 'rgba(0,0,0,0)'); ends.addColorStop(1, 'rgba(0,0,0,1)');
        pen.fillStyle = ends;
        pen.fillRect(0, 0, W, TALL);
      }
      pen.globalCompositeOperation = 'source-over';
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hiddenAt = performance.now();
      else if (hiddenAt) { hiddenFor += performance.now() - hiddenAt; hiddenAt = 0; }
    });
    new ResizeObserver(() => { size(); draw(); }).observe(foot);
    new MutationObserver(() => { shown = -1; draw(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    size();
    setInterval(draw, 1500);
  }
  function banks() {
    for (const el of document.querySelectorAll('[data-plants="band"]')) if (!el.closest('footer, [data-drift]')) drift(el, 16);
  }

  // The bands' banks are 3D now (plants.js lays a snow embankment along them); banks() stays for reference.
  const start = () => { drift(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
