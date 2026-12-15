// Atmosphēr glass (my own library, atmospher.dev) for the command palette and the media charts.
// AtmospherUI.live bends the real page behind an element: text, images, scrolling content and the
// grid and plant canvases. Chromium only; elsewhere it reports live: false and the element keeps
// its own frosted CSS. No colour fringe (dispersion: 0): it more than halved the frame rate over the
// palette. That path is a local patch to liquid-glass-ui.js, marked there.
const V = 3;   // the library files' version
let libs;
function load(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = fail;
    document.head.append(s);
  });
}
function ready() {
  libs ??= load('/next/atmospher/liquid-glass.js?v=' + V)
    .then(() => load('/next/atmospher/liquid-glass-dom.js?v=' + V))
    .then(() => load('/next/atmospher/liquid-glass-ui.js?v=' + V));
  return libs;
}

const finish = () => 'smoke';   // always Smoke, in both themes

// Puts live glass on `element`, following the theme. Adds .atmo-live while it's on, so CSS can drop
// the element's fallback frost.
export async function glass(element) {
  await ready();
  let g = AtmospherUI.live(element, { finish: finish(), dispersion: 0 });
  element.classList.toggle('atmo-live', g.live);
  const theme = new MutationObserver(() => {
    g.destroy();
    g = AtmospherUI.live(element, { finish: finish(), dispersion: 0 });
  });
  if (g.live) theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return {
    live: g.live,
    destroy() { theme.disconnect(); g.destroy(); element.classList.remove('atmo-live'); },
  };
}
