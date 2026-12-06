// "Most played": all-time play totals from the playlist export (scripts/build-playlist.py puts
// them in playlist.json as totals only, never per song). Top artists as dimensioned bars, and a
// heatmap of genre against release years. Both draw themselves in when scrolled into view.
(() => {
  const section = document.getElementById('most');
  if (!section) return;
  const bars = document.getElementById('most-artists');
  const heat = document.getElementById('most-heat');
  const read = document.getElementById('heat-read');
  const total = document.getElementById('most-total');
  const fmt = n => n.toLocaleString('en-US');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  fetch('/next/media/playlist.json').then(r => r.ok ? r.json() : Promise.reject()).then(({ plays }) => {
    if (!plays) { section.hidden = true; return; }
    total.textContent = fmt(plays.total);

    // Top artists: a bar per artist, its length against the most played, with the count at the end.
    const top = plays.artists[0][1];
    bars.innerHTML = plays.artists.map(([name, n], i) =>
      `<li style="--w:${(n / top).toFixed(4)};--i:${i}"><span class="bar-name">${esc(name)}</span>` +
      `<span class="bar-track"><i class="bar"></i></span><span class="bar-n mono">${fmt(n)}</span></li>`).join('');

    // Heatmap: rows are genres, columns release years. Shade by square root so the quieter cells still read.
    const { rows, cols, cells } = plays.heat;
    const max = Math.max(...cells.flat());
    heat.style.setProperty('--cols', cols.length);
    let html = '<span></span>' + cols.map(c => `<span class="heat-col mono">${esc(c)}</span>`).join('');
    rows.forEach((g, r) => {
      html += `<span class="heat-row mono">${esc(g)}</span>`;
      cells[r].forEach((n, c) => {
        html += `<b class="cell" style="--a:${n ? (.08 + .92 * Math.sqrt(n / max)).toFixed(3) : 0};--d:${r + c}" data-r="${r}" data-c="${c}" data-n="${n}"></b>`;
      });
    });
    heat.innerHTML = html;
    const say = cell => {
      if (!cell) { read.innerHTML = '&nbsp;'; return; }
      const n = +cell.dataset.n;
      read.textContent = `${rows[cell.dataset.r]}, ${cols[cell.dataset.c]}: ${n ? fmt(n) + (n === 1 ? ' play' : ' plays') : 'nothing'}`;
    };
    heat.addEventListener('pointerover', e => say(e.target.closest('.cell')));
    heat.addEventListener('pointerleave', () => say(null));

    new IntersectionObserver(([e], io) => {
      if (!e.isIntersecting) return;
      section.classList.add('drawn');
      io.disconnect();
    }, { threshold: .25 }).observe(section);

    // Liquid glass behind each chart: the same Glisse material as the command palette, which
    // bends what's behind it at the bevel like the lens over the project cards. Loaded when the
    // section comes near; the frosted CSS panel stands in until then (and for reduced transparency).
    const solid = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
    new IntersectionObserver(([e], io) => {
      if (!e.isIntersecting || solid.matches) return;
      io.disconnect();
      Promise.all([
        import('https://esm.sh/glisse@1.0.2?deps=react@19.3.1&exports=Glass'),
        import('https://esm.sh/react@19.3.1'),
        import('https://esm.sh/react-dom@19.3.1/client?deps=react@19.3.1'),
      ]).then(([{ Glass }, { createElement }, { createRoot }]) => {
        for (const panel of section.querySelectorAll('.most-bars, .most-heat')) {
          const material = document.createElement('div');
          material.className = 'most-material';
          material.setAttribute('aria-hidden', 'true');
          panel.prepend(material);
          createRoot(material).render(createElement(Glass, { variant: 'regular' }));
          panel.classList.add('glassy');
        }
      }).catch(() => {});
    }, { rootMargin: '400px 0px' }).observe(section);
  }).catch(() => { section.hidden = true; });
})();
