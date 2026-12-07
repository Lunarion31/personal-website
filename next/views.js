// The view count. Counts once per browser session; page-to-page moves only read it.
// The number shows as a row in the command palette (palette.js reads window.jamieViews).
(() => {
  const API = window.LUNARION_API_BASE;
  if (!API) return;
  const KEY = 'jamie-viewed';
  let counted = false;
  try { counted = sessionStorage.getItem(KEY) === '1'; } catch {}
  fetch(API + '/api/views', { method: counted ? 'GET' : 'POST', cache: 'no-store' })
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(({ views }) => {
      if (!Number.isSafeInteger(views) || views < 1) return;
      try { sessionStorage.setItem(KEY, '1'); } catch {}
      window.jamieViews = views;
      dispatchEvent(new CustomEvent('jamie-views', { detail: views }));
    }).catch(() => {});
})();
