// A measuring rule for the page and for shorter scrollable panels.
(() => {
  if (matchMedia('(pointer: coarse)').matches) return;
  const root = document.documentElement;

  const SCRATCH = 3131;
  function attach(scroller) {
    const page = scroller === window;
    const viewport = page ? root : scroller;
    const host = page ? document.body : viewport.parentElement;
    const pad = page ? 14 : 8;
    const el = document.createElement('div');
    el.className = 'ruler';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<canvas></canvas><div class="ruler-thumb"><span class="ruler-read"></span></div>';
    const canvas = el.querySelector('canvas');
    const pen = canvas.getContext('2d');
    if (!pen) return;

    const thumb = el.querySelector('.ruler-thumb');
    const read = el.querySelector('.ruler-read');
    host.append(el);
    viewport.classList.add('has-ruler');

    const height = () => page ? innerHeight : viewport.clientHeight;
    const current = () => page ? scrollY : viewport.scrollTop;
    let viewHeight, contentHeight, track, thumbHeight;
    let raf = 0, hideTimer = 0, grab = null;

    const max = () => Math.max(0, contentHeight - viewHeight);
    const go = (position, smooth = false) => {
      const top = Math.max(0, Math.min(max(), position));
      if (page && window.siteLenis) {
        window.siteLenis.scrollTo(top, smooth ? { duration: 1 } : { immediate: true });
      } else {
        scroller.scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' });
      }
    };

    function place() {
      raf = 0;
      if (el.hidden) return;
      const position = current();
      const progress = Math.max(0, Math.min(1, position / (max() || 1)));
      thumb.style.transform = `translateY(${pad + (track - thumbHeight) * progress}px)`;
      // A secret: the page ruler has a scratch at y 3131. Stop right on it and the reading changes.
      const scratched = page && Math.abs(position - SCRATCH) < 12;
      if (scratched) window.foundEgg?.('ruler');
      read.textContent = scratched ? `y ${SCRATCH} · jamie was here` : `y ${Math.round(position)}`;
    }

    function draw() {
      viewHeight = height();
      contentHeight = viewport.scrollHeight;
      track = Math.max(1, viewHeight - pad * 2);
      if (!page) el.hidden = track < 18 || max() < 1;
      if (el.hidden) return;

      const dpr = Math.min(2, devicePixelRatio || 1);
      const width = el.clientWidth;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(viewHeight * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${viewHeight}px`;
      pen.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cs = getComputedStyle(root);
      const line = width - 10.5;
      pen.strokeStyle = cs.getPropertyValue('--muted').trim() || '#888';
      pen.lineWidth = 1;
      pen.globalAlpha = .55;
      pen.beginPath(); pen.moveTo(line, pad); pen.lineTo(line, viewHeight - pad); pen.stroke();

      const divisions = page ? 40 : 20;
      for (let i = 0; i <= divisions; i++) {
        const y = Math.round(pad + track * i / divisions) + .5;
        const major = i % (divisions / 10) === 0;
        pen.globalAlpha = major ? .7 : .4;
        pen.beginPath(); pen.moveTo(line - (major ? 7 : 3.5), y); pen.lineTo(line, y); pen.stroke();
      }

      if (page) {
        // Section starts are marked by a short ink tick and their initial.
        pen.globalAlpha = .85;
        pen.fillStyle = pen.strokeStyle = cs.getPropertyValue('--ink').trim();
        pen.font = '500 8px "Geist Mono", ui-monospace, monospace';
        pen.textAlign = 'right';
        pen.textBaseline = 'middle';
        for (const section of document.querySelectorAll('[data-where]')) {
          const top = section.getBoundingClientRect().top + scrollY;
          const y = Math.round(pad + track * Math.min(1, top / contentHeight)) + .5;
          pen.beginPath(); pen.moveTo(line - 10, y); pen.lineTo(line + 4, y); pen.stroke();
          pen.fillText(section.dataset.where[0], line - 12, y);
        }
        // The scratch: a short nick across the rule, as if someone marked it with a knife.
        if (max() > SCRATCH) {
          const y = pad + track * SCRATCH / contentHeight;
          pen.globalAlpha = .5;
          pen.strokeStyle = cs.getPropertyValue('--muted').trim() || '#888';
          pen.beginPath(); pen.moveTo(line - 5, y + 2.5); pen.lineTo(line + 2.5, y - 1.5); pen.stroke();
        }
      }

      thumbHeight = Math.min(track, Math.max(18, track * viewHeight / Math.max(1, contentHeight)));
      thumb.style.height = `${thumbHeight}px`;
      place();
    }

    scroller.addEventListener('scroll', () => {
      if (el.hidden) return;
      if (!raf) raf = requestAnimationFrame(place);
      el.classList.add('live');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => el.classList.remove('live'), 900);
    }, { passive: true });
    addEventListener('resize', draw);
    new ResizeObserver(() => {
      if (height() !== viewHeight || viewport.scrollHeight !== contentHeight) draw();
    }).observe(page ? host : viewport);
    new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    if (!page) new MutationObserver(draw).observe(viewport, { childList: true });
    document.fonts?.ready.then(draw);
    draw();

    thumb.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      grab = { y: event.clientY, position: current() };
      thumb.setPointerCapture(event.pointerId);
      el.classList.add('held');
      event.preventDefault();
    });
    thumb.addEventListener('pointermove', event => {
      if (!grab || track <= thumbHeight) return;
      go(grab.position + (event.clientY - grab.y) * max() / (track - thumbHeight));
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      thumb.addEventListener(type, () => { grab = null; el.classList.remove('held'); });
    }
    el.addEventListener('pointerdown', event => {
      if (event.button !== 0 || thumb.contains(event.target)) return;
      const y = event.clientY - el.getBoundingClientRect().top - pad;
      go(y / track * contentHeight - viewHeight / 2, !matchMedia('(prefers-reduced-motion: reduce)').matches);
      event.preventDefault();
    });
    if (!page) {
      el.addEventListener('wheel', event => {
        if (event.ctrlKey) return;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewHeight : 1;
        viewport.scrollTop += event.deltaY * unit;
        event.preventDefault();
      }, { passive: false });
    }
  }

  window.attachScrollRuler = attach;
  attach(window);
})();
