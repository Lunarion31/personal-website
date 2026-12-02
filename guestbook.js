(() => {
// The public guestbook: read the latest signatures from the widget Worker, and sign it.
const api = () => (window.LUNARION_API_BASE || '').replace(/\/+$/, '');
const relative = new Intl.RelativeTimeFormat('en', {numeric: 'auto'});
function ago(seconds) {
  const diff = seconds - Date.now() / 1000;
  for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (Math.abs(diff) >= size) return relative.format(Math.round(diff / size), unit);
  }
  return 'just now';
}
const messages = {
  invalid: 'Add a name and a message first.',
  no_links: 'No links in the book, sorry. Spam bots love them.',
  slow_down: 'Lots of ink flowing right now. Try again in a few minutes.',
  closed: 'The guestbook is closed for the moment.'
};

function mount() {
  const book = document.querySelector('.guestbook');
  if (!book || book.dataset.ready) return;
  book.dataset.ready = 'true';
  const list = book.querySelector('#guestbook-entries');
  const count = book.querySelector('#guestbook-count');
  const form = book.querySelector('#guestbook-form');
  const status = book.querySelector('#guestbook-status');
  const left = book.querySelector('#guestbook-left');
  const message = form.elements.message;
  let total = 0;

  function item(entry, fresh = false) {
    const li = document.createElement('li');
    if (fresh) li.className = 'is-fresh';
    const text = document.createElement('p');
    text.className = 'guestbook-message';
    text.textContent = entry.message;
    const meta = document.createElement('p');
    meta.className = 'guestbook-meta';
    const who = document.createElement('span');
    who.textContent = entry.name;
    const when = document.createElement('time');
    when.dateTime = new Date(entry.createdAt * 1000).toISOString();
    when.textContent = ago(entry.createdAt);
    meta.append('— ', who, ' · ', when);
    li.append(text, meta);
    return li;
  }
  function tally() {
    count.textContent = total ? `${total} ${total === 1 ? 'signature' : 'signatures'}` : 'No signatures yet. Be the first!';
  }

  async function load() {
    if (!api()) { count.textContent = 'The guestbook is closed for the moment.'; form.hidden = true; return; }
    try {
      const response = await fetch(api() + '/api/guestbook', {signal: AbortSignal.timeout(10000)});
      const data = await response.json();
      if (!response.ok) throw Error();
      list.replaceChildren(...data.entries.map(entry => item(entry)));
      total = data.total;
      tally();
      form.hidden = !data.open;
    } catch {
      count.textContent = 'The book won’t open right now. Try again later.';
      form.hidden = true;
    }
  }

  message.addEventListener('input', () => { left.textContent = 280 - [...message.value].length; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    const body = {name: form.elements.name.value.trim(), message: message.value.trim(), website: form.elements.website.value};
    if (!body.name || !body.message) { status.textContent = messages.invalid; return; }
    button.disabled = true;
    status.textContent = 'Signing…';
    try {
      const response = await fetch(api() + '/api/guestbook', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { status.textContent = messages[data.error] || 'That didn’t go through. Try again in a bit.'; return; }
      if (data.entry?.id) { list.prepend(item(data.entry, true)); list.scrollTop = 0; total += 1; tally(); }
      form.reset();
      left.textContent = '280';
      status.textContent = `Thanks for signing, ${body.name}!`;
    } catch {
      status.textContent = 'That didn’t go through. Try again in a bit.';
    } finally {
      button.disabled = false;
    }
  });

  window.lunarionGuestbook = {reload: load};
  load();
}

mount();
addEventListener('garden-route-mounted', mount);
})();
