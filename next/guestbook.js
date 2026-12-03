// Guestbook: the latest signatures from the widget Worker, and a form to sign. Same API as the
// old page (GET/POST /api/guestbook): entries come back newest first, 40 at most, with a total.
// Each signature is numbered on the sheet, oldest = 001. A new one is inked in at the top.
(() => {
  const book = document.getElementById('guestbook');
  if (!book) return;
  const api = () => (window.LUNARION_API_BASE || '').replace(/\/+$/, '');
  const list = book.querySelector('#gb-list'), count = book.querySelector('#gb-count');
  const more = book.querySelector('#gb-more'), form = book.querySelector('#gb-form');
  const status = book.querySelector('#gb-status'), left = book.querySelector('#gb-left');
  const message = form.elements.message;
  const FIRST = 6;
  let total = 0, showAll = false;

  const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  function ago(seconds) {
    const diff = seconds - Date.now() / 1000;
    for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
      if (Math.abs(diff) >= size) return relative.format(Math.round(diff / size), unit);
    }
    return 'just now';
  }
  const errors = {
    invalid: 'Add a name and a note first.',
    no_links: 'No links on the sheet, sorry. Spam bots love them.',
    slow_down: 'Lots of ink flowing right now. Try again in a few minutes.',
    closed: 'The guestbook is closed for the moment.',
  };

  // A secret: sign the book, and on your next visit there's a pressed leaf beside your entry,
  // kept from whatever the weather was in Rochester when you signed. Only you see it; it lives in
  // this browser (the ids of entries signed here).
  const KEEP = 'jamie-signed';
  const signed = (() => { try { return JSON.parse(localStorage.getItem(KEEP)) || {}; } catch { return {}; } })();
  const LEAVES = {   // leaf, vein, and what the weather left on it
    clear: ['#9cb862', '#6f8c44'], cloudy: ['#8fa577', '#687e56'], rain: ['#6f9455', '#4c6b3a', 'dew'],
    storm: ['#628450', '#435f36', 'dew'], snow: ['#b7c6bb', '#8b9d92', 'frost'], fog: ['#a3b09f', '#7b8977'],
  };
  function pressedLeaf(weather) {
    const [leaf, vein, extra] = LEAVES[weather] || LEAVES.clear;
    const span = document.createElement('span');
    span.className = 'gb-leaf';
    const word = { clear: 'clear', cloudy: 'cloudy', rain: 'rainy', storm: 'stormy', snow: 'snowy', fog: 'foggy' }[weather];
    span.title = word ? `Pressed on a ${word} day in Rochester, when you signed` : 'Pressed the day you signed';
    span.setAttribute('aria-label', span.title);
    span.innerHTML = `<svg viewBox="0 0 24 32" width="24" height="32"><path d="M12 30C12 24 12.4 17 12 4" stroke="${vein}" stroke-width="1" fill="none"/><path d="M12 3C4 9 3 19 12 27C21 19 20 9 12 3Z" fill="${leaf}" opacity=".88"/><path d="M12 6V26M12 12L7.5 9.5M12 12L16.5 9.5M12 17L6.5 14M12 17L17.5 14M12 22L8 19.5M12 22L16 19.5" stroke="${vein}" stroke-width=".7" fill="none" opacity=".8"/>${
      extra === 'dew' ? '<circle cx="9" cy="15" r="1.3" fill="#d8e6f0" opacity=".85"/><circle cx="15" cy="20" r=".9" fill="#d8e6f0" opacity=".8"/>' :
      extra === 'frost' ? '<path d="M12 3C4 9 3 19 12 27C21 19 20 9 12 3Z" fill="none" stroke="#f2f5f8" stroke-width="1.2" stroke-dasharray="1 1.6" opacity=".9"/>' : ''}</svg>`;
    return span;
  }

  function row(entry, n, fresh = false) {
    const li = document.createElement('li');
    li.className = 'gb-entry' + (fresh ? ' is-fresh' : '');
    const num = document.createElement('span');
    num.className = 'gb-num mono';
    num.textContent = String(n).padStart(3, '0');
    const text = document.createElement('p');
    text.className = 'gb-message';
    text.textContent = entry.message;
    const meta = document.createElement('p');
    meta.className = 'gb-meta mono';
    const who = document.createElement('span');
    who.className = 'gb-name';
    who.textContent = entry.name;
    const when = document.createElement('time');
    when.dateTime = new Date(entry.createdAt * 1000).toISOString();
    when.textContent = ago(entry.createdAt);
    meta.append(who, ' · ', when);
    li.append(num, text, meta);
    if (!fresh && entry.id != null && signed[entry.id]) li.append(pressedLeaf(signed[entry.id]));
    return li;
  }
  function tally() {
    count.textContent = total ? `${total} ${total === 1 ? 'signature' : 'signatures'}` : 'No signatures yet. Be the first.';
  }
  function fold() {
    const rows = [...list.children];
    rows.forEach((li, i) => { li.hidden = !showAll && i >= FIRST; });
    more.hidden = showAll || rows.length <= FIRST;
  }
  more.addEventListener('click', () => { showAll = true; fold(); });

  async function load() {
    if (!api()) { count.textContent = errors.closed; return; }
    try {
      const response = await fetch(api() + '/api/guestbook', { signal: AbortSignal.timeout(10000) });
      const data = await response.json();
      if (!response.ok) throw Error();
      total = data.total;
      list.replaceChildren(...data.entries.map((e, i) => row(e, total - i)));
      tally(); fold();
      form.hidden = !data.open;
    } catch {
      count.textContent = 'The book won’t open right now. Try again later.';
    }
  }

  message.addEventListener('input', () => { left.textContent = `${280 - [...message.value].length} left`; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    const body = { name: form.elements.name.value.trim(), message: message.value.trim(), website: form.elements.website.value };
    if (!body.name || !body.message) { status.textContent = errors.invalid; return; }
    button.disabled = true;
    status.textContent = 'Signing…';
    try {
      const response = await fetch(api() + '/api/guestbook', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { status.textContent = errors[data.error] || 'That didn’t go through. Try again in a bit.'; return; }
      if (data.entry?.id != null) {
        signed[data.entry.id] = window.siteWeather?.kind || 'clear';
        try { localStorage.setItem(KEEP, JSON.stringify(signed)); } catch {}
      }
      if (data.entry?.id) { total += 1; list.prepend(row(data.entry, total, true)); tally(); fold(); }
      form.reset();
      left.textContent = '280 left';
      status.textContent = `Thanks for signing, ${body.name}.`;
    } catch {
      status.textContent = 'That didn’t go through. Try again in a bit.';
    } finally {
      button.disabled = false;
    }
  });

  // Only fetch once the section is near, so the landing doesn't pay for it.
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '600px 0px' });
    io.observe(book);
  } else load();
})();
