// The site is load-bearing on a coconut (assets/plants/coconut.png), like a certain hat game's
// coconut.jpg. Nothing shows it. But if it ever goes missing, the site notices and refuses,
// politely, to carry on. Checked once per session.
(() => {
  const URL_ = '/assets/plants/coconut.png';
  try { if (sessionStorage.getItem('jamie-coconut') === 'ok') return; } catch {}
  fetch(URL_, { method: 'HEAD', cache: 'no-store' }).then(r => {
    if (r.ok) { try { sessionStorage.setItem('jamie-coconut', 'ok'); } catch {} return; }
    if (r.status !== 404) return;   // only a coconut that is truly gone, not a flaky network
    const d = document.createElement('dialog');
    d.className = 'coconut-error';
    d.setAttribute('aria-labelledby', 'coconut-title');
    d.innerHTML = `<h2 id="coconut-title" class="mono">Fatal error</h2>
      <p>Couldn't load <code>${URL_}</code>.</p>
      <p>This site can't run without the coconut. Nobody knows why. Please put it back.</p>
      <form method="dialog"><button class="mono" autofocus>OK</button></form>`;
    const css = document.createElement('style');
    css.textContent = `.coconut-error{max-width:min(440px,calc(100vw - 32px));padding:22px 24px;border:1px solid var(--rule,#8884);border-radius:14px;
      background:var(--paper,#1a1815);color:var(--ink,#eee);font:15px/1.5 'Geist',system-ui,sans-serif;box-shadow:0 24px 60px -20px #000a}
      .coconut-error::backdrop{background:#0008}
      .coconut-error h2{margin:0 0 10px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#e8919e}
      .coconut-error p{margin:0 0 8px}.coconut-error code{font-size:13px;color:var(--muted,#aaa)}
      .coconut-error form{display:flex;justify-content:flex-end;margin-top:14px}
      .coconut-error button{padding:6px 18px;border:1px solid var(--rule,#8886);border-radius:999px;background:none;color:inherit;font-size:12px;cursor:pointer}`;
    document.head.append(css);
    document.body.append(d);
    d.showModal();
  }).catch(() => {});
})();
