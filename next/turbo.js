// The turbo switch: a little rocker on the side of the split-flap board, like the turbo button on
// an old PC case. Flipping it on switches the plants to GPU mode (after the same warning the palette
// shows) and reloads; flipping it off goes back to the level you had before. Easter egg #8.
(() => {
  const board = document.getElementById('flap-board');
  if (!board) return;
  const KEY = 'jamie-plant-quality', BEFORE = 'jamie-plant-before-turbo';
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const on = get(KEY) === 'gpu';

  const sw = document.createElement('button');
  sw.type = 'button';
  sw.className = 'turbo';
  sw.setAttribute('aria-label', 'Turbo');
  sw.setAttribute('aria-pressed', String(on));
  sw.innerHTML = '<span class="turbo-led"></span><span class="turbo-rocker"></span><span class="turbo-label">turbo</span>';
  board.append(sw);   // on the h1 itself, not inside the aria-hidden .board

  let note = null;
  function ask() {
    if (note) return;
    note = document.createElement('aside');
    note.className = 'eggs-note plants-note turbo-note';
    note.setAttribute('role', 'dialog');
    note.setAttribute('aria-label', 'Turbo');
    note.innerHTML = '<div><p>Turbo puts the plants in GPU mode. Only do this on a device you are absolutely sure can handle a heavy graphical load: it renders far past your screen’s resolution and can make slower machines stutter, heat up or drain the battery.</p>'
      + '<div class="plants-note-choices"><button type="button" data-keep>Turbo on</button><button type="button" data-no>Never mind</button></div></div>';
    document.body.append(note);
    note.querySelector('[data-keep]').addEventListener('click', () => {
      const was = get(KEY);
      if (was !== 'gpu') set(BEFORE, was || 'low');
      set(KEY, 'gpu');
      location.reload();
    });
    note.querySelector('[data-no]').addEventListener('click', dismiss);
    requestAnimationFrame(() => requestAnimationFrame(() => note.classList.add('on')));
    note.querySelector('[data-keep]').focus({ preventScroll: true });
  }
  function dismiss() {
    if (!note) return;
    const n = note; note = null;
    n.classList.remove('on'); sw.classList.remove('flipping');
    setTimeout(() => n.remove(), 500);
  }
  addEventListener('keydown', e => { if (e.key === 'Escape') dismiss(); });

  sw.addEventListener('click', e => {
    e.stopPropagation();
    window.foundEgg?.('turbo');
    if (on) { set(KEY, get(BEFORE) || 'low'); location.reload(); return; }
    sw.classList.add('flipping');
    ask();
  });
  // Don't let the board's own typing/focus handling grab the switch's keys.
  sw.addEventListener('keydown', e => e.stopPropagation());
})();
