// Page transitions (cross-document View Transitions; the CSS is in home.css). Between the home
// page and the media page, the record and the "media" title morph into each other: the small
// spinning disc in the home page's media band becomes the big record on the Listening card,
// and the nav word becomes the page title. A drafting line wipes the rest away (home.css).
// Names are only handed out to elements that are on screen at the moment of the switch, so
// nothing flies in from off the page. Browsers without the API just load the page.
(() => {
  const PAGES = {
    '/': { disc: '#media-band .mb-disc', title: '.chrome-nav a[href="/next/media/"]' },
    '/next/media/': { disc: '.np-disc', title: '#media-title', sleeve: '.np-cover' },
  };
  const page = url => { try { return PAGES[new URL(url, location.href).pathname] ? new URL(url, location.href).pathname : null; } catch { return null; } };
  const visible = el => { const r = el.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const root = document.documentElement;

  // Heavy start-up (WebGPU renderers, shader compiles) waits for this, so it doesn't stall the
  // transition's frames. Resolves straight away on a normal load; capped in case nothing fires.
  let settle;
  window.pageSettled = new Promise(r => { settle = r; });
  if (!('onpagereveal' in window)) settle();
  setTimeout(() => settle(), 2000);

  function name(here, there, transition, arriving) {
    if (!here || !there || here === there) return;
    const named = [];
    // The sleeve gets a layer too, so the record morphs in under its cover instead of over it
    // (named layers stack in page order, and the sleeve comes after the disc).
    for (const [key, vt] of [['disc', 'media-disc'], ['title', 'media-title'], ['sleeve', 'media-sleeve']]) {
      if (key === 'sleeve' && !arriving) continue;
      const sel = PAGES[here][key], el = sel && document.querySelector(sel);
      if (el && visible(el)) { el.style.viewTransitionName = vt; named.push(el); }
    }
    root.classList.add('vt-morph');
    const clear = () => { named.forEach(el => { el.style.viewTransitionName = ''; }); root.classList.remove('vt-morph'); };
    transition.ready.catch(() => {});
    transition.finished.then(clear, clear);   // an aborted transition rejects; just tidy up
  }

  // Leaving this page: name what's on screen before the browser takes its snapshot.
  addEventListener('pageswap', e => {
    if (!e.viewTransition) return;
    // The drafting line that wipes this page away.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const line = document.createElement('i');
      line.className = 'vt-line'; line.style.viewTransitionName = 'vt-line';
      let to = ''; try { to = new URL(e.activation?.entry?.url || '', location.href).pathname; } catch {}
      const read = document.createElement('b');
      read.className = 'vt-read';
      read.textContent = '→ ' + ({ '/': '01/05, Home', '/next/media/': '04/05, Media', '/next/hardware/': '05/05, Hardware', '/next/about/': '03/05, About' }[to] || 'next sheet');
      line.append(read);
      document.body.append(line);
      e.viewTransition.finished.then(() => line.remove(), () => line.remove());
    }
    name(page(location.href), page(e.activation?.entry?.url || ''), e.viewTransition);
  });
  // Arriving: name the matching elements before the first frame is drawn.
  addEventListener('pagereveal', e => {
    if (!e.viewTransition) { settle(); return; }
    e.viewTransition.finished.then(settle, settle);
    const from = window.navigation?.activation?.from?.url || document.referrer;
    name(page(location.href), page(from || ''), e.viewTransition, true);
  });
})();
