// The easter egg count. Each secret calls window.foundEgg(id) when someone finds it; found ones are
// kept in this browser. A note under the nav says how many there are (once, on the home page, a
// while after the intro), and finding a new one brings the note back for a moment with the count.
(() => {
  const EGGS = ['board', 'measure', 'ruler', 'screw', 'record', 'notfound', 'garden', 'turbo'];
  const SEEN = 'jamie-eggs-note', FOUND = 'jamie-eggs-found';
  const root = document.documentElement;
  const read = () => { try { return JSON.parse(localStorage.getItem(FOUND)) || []; } catch { return []; } };
  const count = () => read().filter(id => EGGS.includes(id)).length;
  const tally = () => `${count()} of ${EGGS.length} found`;

  let note = null, hideTimer = 0;
  function open(text, { sticky } = {}) {
    if (!note) {
      note = document.createElement('aside');
      note.className = 'eggs-note';
      note.setAttribute('role', 'status');
      note.innerHTML = '<p></p><button type="button" aria-label="Close">×</button>';
      note.querySelector('button').addEventListener('click', close);
      document.body.append(note);
    }
    note.querySelector('p').innerHTML = text;
    clearTimeout(hideTimer);
    requestAnimationFrame(() => requestAnimationFrame(() => note.classList.add('on')));
    if (!sticky) hideTimer = setTimeout(close, 4200);
  }
  function close() {
    if (!note) return;
    try { localStorage.setItem(SEEN, '1'); } catch {}
    note.classList.remove('on');
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && note?.classList.contains('on')) close(); });

  window.foundEgg = id => {
    const found = read();
    if (!EGGS.includes(id) || found.includes(id)) return;
    found.push(id);
    try { localStorage.setItem(FOUND, JSON.stringify(found)); } catch { return; }
    const all = count() === EGGS.length;
    open(all ? `That's all of them. ${tally()}.` : `Found one. <span class="eggs-tally">${tally()}</span>`);
  };

  // The first-visit note, on the home page only.
  let seen = true;
  try { seen = !!localStorage.getItem(SEEN); } catch {}
  if (seen || !document.getElementById('flap-board')) return;
  function wait() {
    if (root.matches('.pre, .forming') || document.querySelector('.plants-note')) return setTimeout(wait, 500);   // after the plants question, if it's up
    setTimeout(() => open(`There are a few easter eggs hidden around here. <span class="eggs-tally">${tally()}</span>`, { sticky: true }), 9000);
  }
  wait();
})();
