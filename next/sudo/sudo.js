// The admin console. The key lives only in this tab (sessionStorage); every request sends it to
// the Worker, which checks it against the ADMIN_KEY secret (worker/admin.mjs).
(() => {
  const API = window.LUNARION_API_BASE;
  const $ = id => document.getElementById(id);
  const login = $('login'), consoleEl = $('console'), loginNote = $('login-note');
  const KEY = 'jamie-sudo';
  let key = '';
  try { key = sessionStorage.getItem(KEY) || ''; } catch {}

  const call = async (path, body) => {
    const response = await fetch(API + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 401) { lock('That key didn’t work.'); throw Error('unauthorized'); }
    if (!response.ok) throw Error('failed');
    return response.json();
  };
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const fmt = n => Number(n || 0).toLocaleString();

  function lock(message = '') {
    key = '';
    try { sessionStorage.removeItem(KEY); } catch {}
    consoleEl.hidden = true; $('out').hidden = true; login.hidden = false;
    loginNote.textContent = message; loginNote.classList.toggle('bad', !!message);
  }

  async function unlock() {
    loginNote.textContent = 'Checking…'; loginNote.classList.remove('bad');
    await call('/api/admin/check');
    try { sessionStorage.setItem(KEY, key); } catch {}
    login.hidden = true; consoleEl.hidden = false; $('out').hidden = false;
    loginNote.textContent = '';
    await Promise.all([stats(), settings(), book()]);
  }

  // A wrong key locks the console itself (call(), above). Anything else is the connection.
  const failed = error => { if (error.message !== 'unauthorized') lock('Couldn’t reach the Worker.'); };
  login.addEventListener('submit', event => {
    event.preventDefault();
    key = $('key').value.trim();
    if (!API) { loginNote.textContent = 'No API configured.'; return; }
    unlock().catch(failed);
  });
  $('out').addEventListener('click', () => lock());

  async function stats() {
    const s = await call('/api/admin/stats');
    const week = s.viewsByDay.slice(-7).reduce((a, d) => a + d.n, 0);
    $('tiles').replaceChildren(...[
      ['views, all time', s.views], ['views, last 7 days', week],
      ['guestbook entries', s.guestbook.total], ['signed this week', s.guestbook.week], ['hidden entries', s.guestbook.hidden],
    ].map(([label, n]) => el('div', { className: 'tile' }, el('b', { textContent: fmt(n) }), el('span', { className: 'mono', textContent: label }))));
    const top = Math.max(1, ...s.viewsByDay.map(d => d.n));
    $('bars').replaceChildren(...s.viewsByDay.map(d => {
      const date = new Date(d.day * 86400000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const bar = el('i');
      bar.style.height = (d.n / top * 100) + '%';
      bar.dataset.tip = `${date} · ${fmt(d.n)}`;
      return bar;
    }));
    const names = { auto: 'Auto', usual: 'Default', jolly: 'Jolly', spring: 'Spring', summer: 'Summer' };
    const list = (id, rows, name = v => v) => $(id).replaceChildren(...(rows.length
      ? rows.map(r => el('li', {}, el('span', { textContent: name(r.value) }), el('span', { textContent: fmt(r.n) })))
      : [el('li', { className: 'empty', textContent: 'Nothing in the last 30 days.' })]));
    list('themes', s.themes, v => names[v] || v);
    list('searches', s.searches);
  }

  const notice = $('notice'), count = $('notice-count');
  const recount = () => { count.textContent = 160 - [...notice.value].length; };
  notice.addEventListener('input', recount);
  async function settings() {
    const s = await call('/api/admin/settings');
    notice.value = s.notice; $('theme').value = s.theme; $('weather').value = s.weather; $('locked').checked = s.guestbookLocked;
    recount();
  }
  $('controls').addEventListener('submit', async event => {
    event.preventDefault();
    const note = $('controls-note'), button = event.submitter;
    button.disabled = true; note.textContent = 'Saving…'; note.classList.remove('bad');
    try {
      await call('/api/admin/settings', { notice: notice.value, theme: $('theme').value, weather: $('weather').value, guestbookLocked: $('locked').checked });
      note.textContent = 'Saved.';
    } catch { note.textContent = 'Didn’t save.'; note.classList.add('bad'); }
    button.disabled = false;
  });

  async function book() {
    const { entries } = await call('/api/admin/guestbook');
    $('book').replaceChildren(...(entries.length ? entries.map(entry) : [el('li', { className: 'empty', textContent: 'No entries yet.' })]));
  }
  function entry(e) {
    const when = new Date(e.createdAt * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const button = el('button', { type: 'button', className: 'mono', textContent: e.hidden ? 'restore' : 'hide' });
    const li = el('li', { className: e.hidden ? 'hidden' : '' },
      el('span', { className: 'meta mono' }, el('b', { textContent: e.name }), `#${e.id} · ${when}`),
      el('p', { textContent: e.message }), button);
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await call('/api/admin/guestbook', { id: e.id, hidden: !e.hidden });
        e.hidden = !e.hidden;
        li.classList.toggle('hidden', e.hidden);
        button.textContent = e.hidden ? 'restore' : 'hide';
      } catch {}
      button.disabled = false;
    });
    return li;
  }

  if (key && API) unlock().catch(failed);
})();
