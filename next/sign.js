// A secret: hover the "jamie" wordmark and it signs itself. The type lifts away and a pen writes
// the name in one stroke (then dots the j and the i). Move off and the type comes back.
(() => {
  const mark = document.querySelector('.chrome-home');
  if (!mark) return;
  const NS = 'http://www.w3.org/2000/svg';
  const STROKE = 'M6 15C9 13 12 13 13 15L11 30C10 37 3 37 4 32C5 28 11 26 16 24C18 20 20 15 24 15C20 13 15 18 16 22C17 25 21 23 24 17L23 23C23 25 26 25 28 22C29 19 30 15 31 15L30 24C31 18 34 14 36 15C38 16 36 22 36 24C37 18 40 14 42 15C44 16 42 22 43 24C44 25 46 24 48 21C49 19 50 16 51 15L50 23C50 25 53 25 55 22C57 20 62 18 61 15C60 13 56 14 55 18C54 23 58 26 63 22C65 20 67 19 69 19';
  const DOTS = ['M13.6 9.2l1 .5', 'M51.6 9.6l1 .5'];
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'signature');
  svg.setAttribute('viewBox', '0 4 72 36');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = [STROKE, ...DOTS].map(d => `<path d="${d}"/>`).join('');
  mark.append(svg);
  const paths = [...svg.querySelectorAll('path')];
  let leaveTimer = 0, signed = false;

  // Hover and the pen writes; it stays signed while you're on it and lifts when you leave.
  function sign() {
    clearTimeout(leaveTimer);
    if (signed && mark.classList.contains('signing')) return;   // still up: keep it
    paths.forEach(p => p.getAnimations().forEach(a => a.cancel()));   // back mid-fade: write it fresh
    signed = true;
    const calm = document.documentElement.classList.contains('calm-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    mark.classList.add('signing');
    paths.forEach((p, i) => {
      const len = p.getTotalLength();
      p.style.strokeDasharray = len;
      // The name takes most of the time; each dot is a quick tap after.
      p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
        duration: calm ? 1 : i ? 90 : 1300, delay: calm ? 0 : i ? 1350 + (i - 1) * 160 : 80,
        easing: i ? 'ease-out' : 'cubic-bezier(.45,.05,.55,.95)', fill: 'both',
      });
    });
  }
  function unsign() {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => {
      mark.classList.remove('signing');
      leaveTimer = setTimeout(() => { paths.forEach(p => p.getAnimations().forEach(a => a.cancel())); signed = false; }, 450);
    }, 600);   // a little grace, so brushing past doesn't flicker it
  }
  mark.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') sign(); });
  mark.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') unsign(); });
  mark.addEventListener('focus', () => { if (mark.matches(':focus-visible')) sign(); });
  mark.addEventListener('blur', unsign);
})();
