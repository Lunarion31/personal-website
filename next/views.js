// The view count. Counts once per browser session; page-to-page moves only read it.
// On the home page it has its own section: a split-flap board (the same tiles as the hero's name)
// that flips up to the count when you scroll to it. Elsewhere it's a line in the footer.
(() => {
  const API = window.LUNARION_API_BASE;
  const board = document.getElementById('visit-board');
  const line = board ? null : document.querySelector('footer .mono');
  if (!API || (!board && !line)) return;
  const KEY = 'jamie-viewed';
  let counted = false;
  try { counted = sessionStorage.getItem(KEY) === '1'; } catch {}
  fetch(API + '/api/views', { method: counted ? 'GET' : 'POST', cache: 'no-store' })
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(({ views }) => {
      if (!Number.isSafeInteger(views) || views < 1) return;
      try { sessionStorage.setItem(KEY, '1'); } catch {}
      const words = `Viewed ${views.toLocaleString('en-US')} ${views === 1 ? 'time' : 'times'}`;
      if (board) return flapTo(board, views, words);
      const span = document.createElement('span');
      span.className = 'views';
      const n = document.createElement('b');
      n.textContent = views.toLocaleString('en-US');
      span.append('Viewed ', n, ` ${views === 1 ? 'time' : 'times'}`);
      line.append(span);
    }).catch(() => { if (board) board.querySelector('#visit-count').textContent = 'The view count is unavailable right now'; });

  function flapTo(board, views, words) {
    document.getElementById('visit-count').textContent = words;
    const digits = String(views), size = Math.max(5, digits.length);
    const target = digits.padStart(size, ' ');
    const housing = board.querySelector('.board');
    const paint = (node, ch) => { node.textContent = ch === ' ' ? '' : ch; };
    const cells = [...target].map(() => {
      const tile = document.createElement('span');
      tile.className = 'flap-tile';
      tile.innerHTML = '<b class="half top"><i></i></b><b class="half bottom"><i></i></b>';
      housing.append(tile);
      return { tile, top: tile.querySelector('.top i'), bottom: tile.querySelector('.bottom i'), current: ' ' };
    });
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion');
    const show = () => cells.forEach((c, i) => { paint(c.top, target[i]); paint(c.bottom, target[i]); c.current = target[i]; });
    if (calm) return show();
    const WHEEL = ' 0123456789', HALF = 70;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    // One flip: the old top falls away and the new bottom swings down (home.css animates .flap).
    function flip(c, next) {
      return new Promise(resolve => {
        const upper = document.createElement('b'), lower = document.createElement('b');
        upper.className = 'flap flap-top'; lower.className = 'flap flap-bottom';
        upper.append(document.createElement('i')); lower.append(document.createElement('i'));
        paint(upper.firstChild, c.current); paint(lower.firstChild, next);
        c.tile.style.setProperty('--flip-half', HALF + 'ms');
        paint(c.top, next);
        c.tile.append(upper, lower);
        setTimeout(() => { paint(c.bottom, next); upper.remove(); lower.remove(); c.current = next; resolve(); }, HALF * 2 + 20);
      });
    }
    // Every tile spins through the digits at least once and lands on its own, left to right.
    async function run(c, i) {
      await wait(i * 140);
      const end = WHEEL.indexOf(target[i]);
      const steps = target[i] === ' ' ? 0 : WHEEL.length - 1 + end;
      for (let k = 1; k <= steps; k++) await flip(c, WHEEL[1 + (k - 1) % (WHEEL.length - 1)]);
    }
    let started = false;
    new IntersectionObserver((entries, io) => {
      if (started || !entries.some(e => e.isIntersecting)) return;
      started = true; io.disconnect();
      cells.forEach(run);
    }, { threshold: .5 }).observe(housing);
  }
})();
