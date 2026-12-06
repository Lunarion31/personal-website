// "Viewed N times" in the footer. Counts once per browser session; page-to-page moves only read it.
(() => {
  const API = window.LUNARION_API_BASE;
  const line = document.querySelector('footer .mono');
  if (!API || !line) return;
  const KEY = 'jamie-viewed';
  let counted = false;
  try { counted = sessionStorage.getItem(KEY) === '1'; } catch {}
  fetch(API + '/api/views', { method: counted ? 'GET' : 'POST', cache: 'no-store' })
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(({ views }) => {
      if (!Number.isSafeInteger(views) || views < 1) return;
      try { sessionStorage.setItem(KEY, '1'); } catch {}
      const span = document.createElement('span');
      span.className = 'views';
      span.textContent = `Viewed ${views.toLocaleString('en-US')} ${views === 1 ? 'time' : 'times'}`;
      line.append(span);
    }).catch(() => {});
})();
