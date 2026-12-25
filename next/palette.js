(() => {
  const trigger = document.querySelector('.palette-trigger');
  if (!trigger || typeof window.HTMLDialogElement?.prototype.showModal !== 'function') return;

  const root = document.documentElement;
  const onMedia = Boolean(document.getElementById('media-title'));
  const shortcut = /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  trigger.querySelector('kbd').textContent = shortcut;
  trigger.title = `Open command palette (${shortcut} or /)`;

  const dialog = document.createElement('dialog');
  dialog.className = 'command-palette';
  dialog.id = 'command-palette';
  dialog.setAttribute('aria-label', 'Command palette');
  dialog.innerHTML = `
    <div class="palette-material" aria-hidden="true"></div>
    <div class="palette-search">
      <kbd aria-hidden="true">/</kbd>
      <input type="text" role="combobox" aria-label="Search commands" aria-autocomplete="list"
        aria-controls="palette-results" aria-expanded="true" placeholder="Search commands…"
        autocomplete="off" spellcheck="false" autofocus>
      <button class="palette-close" type="button" aria-label="Close command palette">esc</button>
    </div>
    <div class="palette-monitor-head" role="group" aria-labelledby="palette-monitor-title" tabindex="-1" hidden>
      <button class="palette-close" data-monitor-back type="button">← Commands</button>
      <h2 id="palette-monitor-title">Performance Monitor</h2>
      <button class="palette-close" data-monitor-close type="button" aria-label="Close command palette">×</button>
    </div>
    <div class="palette-result-area" data-lenis-prevent>
      <div class="palette-results" id="palette-results" role="listbox" aria-label="Commands"></div>
    </div>
    <p class="palette-status" role="status"></p>`;
  document.body.append(dialog);
  trigger.setAttribute('aria-controls', dialog.id);
  trigger.hidden = false;

  const input = dialog.querySelector('input');
  const search = dialog.querySelector('.palette-search');
  const monitorHead = dialog.querySelector('.palette-monitor-head');
  const monitorBack = dialog.querySelector('[data-monitor-back]');
  const results = dialog.querySelector('.palette-results');
  const resultArea = results.parentElement;
  window.attachScrollRuler?.(results);
  const status = dialog.querySelector('.palette-status');
  const material = dialog.querySelector('.palette-material');
  const solidPanel = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let glassRoot;
  let matches = [];
  let options = [];
  let active = -1;
  let monitorOpen = false;
  let stopMonitor;
  let commandScroll = 0;
  let viewAnimations = [];

  function stopViewAnimations() {
    for (const animation of viewAnimations) animation.cancel();
    viewAnimations = [];
  }

  function capturePanel() {
    const before = dialog.getBoundingClientRect();
    stopViewAnimations();
    return before;
  }

  function animateView(before, header, direction) {
    if (!before || !dialog.open || reducedMotion.matches || root.classList.contains('calm-motion')) return;
    const after = dialog.getBoundingClientRect();
    const panel = rect => ({ top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, maxHeight: `${rect.height}px` });
    const timing = { duration: 270, easing: 'cubic-bezier(.2, .75, .25, 1)' };
    viewAnimations = [
      dialog.animate([panel(before), panel(after)], timing),
      ...[header, resultArea].map(element => element.animate([
        { opacity: 0, transform: `translateY(${direction * 7}px)` },
        { opacity: 1, transform: 'translateY(0)' },
      ], { ...timing, duration: 220, delay: 30, fill: 'backwards' })),
    ];
    return viewAnimations[0];
  }

  async function showMonitor(kind = 'perf') {
    const log = kind === 'log', credits = kind === 'credits';
    const name = credits ? 'Credits' : log ? 'Changelog' : 'Performance Monitor';
    dialog.querySelector('#palette-monitor-title').textContent = name;
    const before = capturePanel();
    monitorOpen = true;
    monitorHead.hidden = false;
    search.hidden = true;
    status.textContent = '';
    dialog.classList.add('show-monitor');
    dialog.setAttribute('aria-label', name);
    results.classList.add('palette-monitor');
    results.setAttribute('role', 'region');
    results.setAttribute('aria-label', credits ? 'Credits' : log ? 'Recent changes' : 'Performance metrics');
    results.textContent = credits ? 'Loading credits…' : log ? 'Loading changes…' : 'Loading performance metrics…';
    results.scrollTop = 0;
    monitorHead.focus({ preventScroll: true });
    animateView(before, monitorHead, 1);
    try {
      const { mountMonitor } = await import(credits ? '/next/credits.js?v=15' : log ? '/next/changelog.js?v=3' : '/next/performance-monitor.js?v=3');
      if (monitorOpen && dialog.open && !stopMonitor) stopMonitor = mountMonitor(results, status);
    } catch {
      if (monitorOpen && dialog.open) results.textContent = credits ? 'The credits could not load.' : log ? 'The changelog could not load.' : 'Performance metrics could not load.';
    }
  }

  function leaveMonitor(restoreFocus) {
    if (!monitorOpen) return;
    const before = restoreFocus ? capturePanel() : null;
    monitorOpen = false;
    stopMonitor?.();
    stopMonitor = undefined;
    dialog.classList.remove('show-monitor');
    dialog.setAttribute('aria-label', 'Command palette');
    results.classList.remove('palette-monitor');
    results.setAttribute('role', 'listbox');
    results.setAttribute('aria-label', 'Commands');
    search.hidden = false;
    if (restoreFocus) {
      const scrollTop = commandScroll;
      status.textContent = '';
      render(active, scrollTop);
      input.focus({ preventScroll: true });
    }
    monitorHead.hidden = true;
    const animation = animateView(before, search, -1);
    if (animation && commandScroll > results.scrollTop) {
      const query = input.value;
      animation.finished.then(() => {
        if (dialog.open && !monitorOpen && input.value === query) results.scrollTop = commandScroll;
      }, () => {});
    }
  }

  function mountGlass() {
    if (solidPanel.matches || glassRoot) return;
    // Atmosphēr supplies the material (next/atmo.js). The native dialog owns the search and focus.
    const pending = glassRoot = import('/next/atmo.js?v=14')
      .then(({ glass }) => glass(dialog))
      .then(p => {
        if (glassRoot !== pending || !dialog.open || solidPanel.matches) { p.destroy(); if (glassRoot === pending) glassRoot = null; return null; }
        return p;
      })
      .catch(() => { if (glassRoot === pending) glassRoot = null; return null; });
  }

  function unmountGlass() {
    const p = glassRoot;
    glassRoot = null;
    p?.then(g => g?.destroy());
  }

  function navigate(href) {
    dialog.close();
    if (!href.startsWith('#')) {
      location.assign(href);
      return;
    }

    const target = document.getElementById(href.slice(1));
    if (!target) { location.assign('/' + href); return; }   // not on this page: it's on the home page
    const heading = target.querySelector('h1, h2') || target;
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });

    const link = [...document.links].find(link => link.getAttribute('href') === href);
    if (link) {
      link.click();
    } else {
      if (window.siteLenis) window.siteLenis.scrollTo(target, { duration: 1.4 });
      else target.scrollIntoView();
      history.replaceState(null, '', href);
    }
  }

  const page = (label, href, keywords = '') => ({ label, keywords, run: () => navigate(href) });
  const homeSection = (label, id, keywords) => page(label, `${location.pathname !== '/' ? '/' : ''}#${id}`, keywords);

  function toggle(selector, labels, details, keywords, closes = false) {
    const control = document.querySelector(selector);
    if (!control || control.hidden) return [];
    const enabled = Number(control.getAttribute('aria-pressed') === 'true');
    return [{
      label: labels[enabled], detail: details[enabled], keywords,
      run: () => {
        if (closes) dialog.close();
        control.click();
        if (!closes) render(active, results.scrollTop);
      },
    }];
  }

  function commands() {
    return [
      ['go', [
        ...(location.pathname !== '/' ? [page('Home', '/', 'index jamie lunarion')] : []),
        homeSection('Work', 'work', 'projects portfolio'),
        ...(location.pathname !== '/next/about/' ? [page('About', '/next/about/', 'bio me story timeline tools')] : []),
        ...(onMedia ? [
          page('Playlist', '#playlist', 'music songs apple music'),
          page('Games', '#games', 'video games'),
        ] : [page('Media', '/next/media/', 'music listening playlist games')]),
        ...(location.pathname !== '/next/hardware/' ? [page('Hardware', '/next/hardware/', 'computers specs fastfetch neofetch pc mac')] : []),
        homeSection('Guestbook', 'guestbook', 'notes hello'),
        homeSection('Contact', 'contact', 'email socials'),
      ]],
      ['do', [
        {
          label: 'Copy email address', keywords: 'clipboard contact mail',
          run: async () => {
            const address = document.getElementById('email')?.dataset.copy || 'contact@lunarion31.dev';
            try {
              await navigator.clipboard.writeText(address);
              status.textContent = 'Email copied.';
            } catch {
              status.textContent = `Copy unavailable. ${address}`;
            }
          },
        },
        copySectionLink(),
        {
          label: 'Sign the guestbook', keywords: 'guestbook write note hello',
          run: () => {
            if (!document.getElementById('guestbook')) return navigate('/#guestbook');
            navigate('#guestbook');
            setTimeout(() => document.querySelector('#guestbook input[name="name"]')?.focus({ preventScroll: true }), 1500);
          },
        },
        nowPlaying(),
        ...(window.jamieViews ? [{ label: 'Views', detail: window.jamieViews.toLocaleString('en-US'), keywords: 'views visits count visitors hits', run: () => {} }] : []),
        {
          label: 'Performance Monitor', detail: '→', keywords: 'fps diagnostics frame rate timing graphics memory stats benchmark',
          run: () => { commandScroll = results.scrollTop; showMonitor(); },
        },
        {
          label: 'Changelog', detail: '→', keywords: 'changes updates commits history new whats new log',
          run: () => { commandScroll = results.scrollTop; showMonitor('log'); },
        },
        {
          label: 'Credits', detail: '→', keywords: 'credits thanks attribution licence license models assets authors cc by',
          run: () => { commandScroll = results.scrollTop; showMonitor('credits'); },
        },
        {
          label: 'Replay the intro', keywords: 'hands creation adam landing start again',
          run: () => {
            try { sessionStorage.removeItem('jamie-created'); } catch {}
            dialog.close();
            location.assign('/');
          },
        },
        { label: '404', hidden: true, run: () => { window.foundEgg?.('notfound'); dialog.close(); location.assign('/404.html'); } },
      ]],
      ['open', socials.map(([label, href, keywords]) => ({
        label, keywords, detail: '↗',
        run: () => { dialog.close(); href.startsWith('/') || href.startsWith('mailto:') ? location.assign(href) : window.open(href, '_blank', 'noopener'); },
      }))],
      ['settings', [
        ...toggle('#cord', ['Switch to dark mode', 'Switch to light mode'], ['Light', 'Dark'], 'theme appearance light dark', true),
        ...toggle('.flap-sound', ['Enable split-flap sound', 'Mute split-flap sound'], ['Off', 'On'], 'audio quiet sound on off'),
        {
          // One row: ‹ FULL ›. The arrows pick a level; Enter reloads the page with it.
          label: 'Plants', keywords: 'plants greenery quality performance slow resolution full-res gpu low off',
          cycle: PLANT_LEVELS, value: () => plantPick ?? plantLevel(), names: PLANT_NAMES,
          warn: value => value === 'gpu' ? GPU_WARNING : '',
          step: dir => {
            const i = PLANT_LEVELS.indexOf(plantPick ?? plantLevel());
            plantPick = PLANT_LEVELS[(i + dir + PLANT_LEVELS.length) % PLANT_LEVELS.length];
            return plantPick === plantLevel() ? 'Current plant quality.' : `Press Enter to reload the plants at “${PLANT_NAMES[plantPick] ?? plantPick}”.`;
          },
          apply: () => {
            if (!plantPick || plantPick === plantLevel()) return false;
            save('jamie-plant-quality', plantPick);
            location.reload();
            return true;
          },
        },
        ...(document.querySelector('[data-plants]') && plantLevel() !== 'off' ? [{
          // Plant night mode (plants.js): sun down, lights on. Applies at once, no reload.
          label: 'Night mode',
          detail: plantNight() ? 'On' : 'Off',
          keywords: 'plants night dark lights glow ssgi gi bounce moody',
          run: () => {
            const on = !plantNight();
            save('jamie-plant-night', on ? '1' : null);
            dispatchEvent(new CustomEvent('plants-night', { detail: on }));
            render(active, results.scrollTop);
          },
        }] : []),
        ...(window.siteWeather ? [{
          // One row: ‹ RAIN ›. Left and right arrows (or the chevrons) step through the
          // weathers; Enter steps forward. Each one applies at once.
          label: 'Weather', keywords: 'weather rochester live rain snow sun fog storm cloudy clear sky simulate preview',
          cycle: WEATHERS, value: () => window.siteWeather.mode,
          step: dir => {
            const i = WEATHERS.indexOf(window.siteWeather.mode);
            window.siteWeather.set(WEATHERS[(i + dir + WEATHERS.length) % WEATHERS.length]);
            return window.siteWeather?.text || 'Weather off.';
          },
        }] : []),
        {
          // Seasonal themes (december.js): one row, ‹ SPRING ›, like Plants. The arrows pick, Enter
          // applies (reloads), and the pick is kept until changed.
          label: 'Theme', keywords: 'theme season seasonal jolly christmas december holiday festive snow spring summer default cherry blossom palms beach',
          cycle: THEMES, value: () => themePick ?? themeNow(), names: THEME_NAMES,
          step: dir => {
            const i = THEMES.indexOf(themePick ?? themeNow());
            themePick = THEMES[(i + dir + THEMES.length) % THEMES.length];
            return themePick === themeNow() ? 'Current theme.' : `Press Enter to reload in “${THEME_NAMES[themePick] ?? themePick}”.`;
          },
          apply: () => {
            if (!themePick || themePick === themeNow()) return false;
            tally('theme', themePick);
            try { sessionStorage.removeItem('jamie-season'); } catch {}
            save('jamie-season', themePick === 'auto' ? null : themePick);
            save('jamie-jolly', null);   // the old jolly-mode switch; the theme covers it now
            location.reload();
            return true;
          },
        },
        {
          label: root.classList.contains('calm-motion') ? 'Turn off calm motion' : 'Turn on calm motion',
          detail: 'Reloads page', keywords: 'calm motion reduce animation still dust wind performance slow',
          run: () => {
            save('jamie-calm', root.classList.contains('calm-motion') ? null : '1');
            location.reload();
          },
        },
        {
          label: root.classList.contains('native-scroll') ? 'Use the ruler scrollbar' : 'Use the normal scrollbar',
          keywords: 'scrollbar ruler native scroll',
          run: () => {
            const native = root.classList.toggle('native-scroll');
            save('jamie-scrollbar', native ? 'native' : null);
            render(active, results.scrollTop);
          },
        },
      ]],
    ];
  }

  const WEATHERS = ['live', 'clear', 'cloudy', 'rain', 'snow', 'fog', 'storm', 'off'];
  const PLANT_LEVELS = ['off', 'low', 'full', 'gpu'];
  const PLANT_NAMES = { gpu: 'I paid for the GPU' };
  const plantNight = () => { try { return localStorage.getItem('jamie-plant-night') === '1'; } catch { return false; } };
  const GPU_WARNING = 'Only pick this on a device you are absolutely sure can handle a heavy graphical load. It renders the plants far past your screen’s resolution and can make slower machines stutter, heat up or drain the battery.';
  let plantPick = null;   // a level picked in the palette but not applied yet
  // Themes: the usual plants (December's in December), or spring or summer.
  // Jolly is December's dress (on by default in December; picking it turns it on in any month).
  // Auto follows the calendar (december.js); the others pin a theme.
  const THEMES = ['auto', 'usual', 'jolly', 'spring', 'summer'];
  const THEME_NAMES = { auto: 'Auto', usual: 'Default', jolly: 'Jolly', spring: 'Spring', summer: 'Summer' };
  const themeNow = () => window.themePinned || 'auto';
  let themePick = null;
  const socials = [
    ['X', 'https://x.com/Lunarion31', 'twitter x social'],
    ['Bluesky', 'https://bsky.app/profile/lunarion31.bsky.social', 'bluesky bsky social'],
    ['Matrix', 'https://matrix.to/#/@lnrin:matrix.org', 'matrix chat'],
    ['Signal', 'https://signal.me/#eu/27DSIxguyICM7_q32VJmRf4IYaS4UyNBkmRyg01xqWkO1--xjyZEY7Vt3T2XX25G', 'signal chat message'],
    ['PGP key', '/publickey.asc', 'pgp gpg public key encrypt'],
  ];

  function save(key, value) {
    try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {}
  }
  function plantLevel() {
    let level = null;
    try { level = localStorage.getItem('jamie-plant-quality'); } catch {}
    if (level === 'optimized') level = 'low';
    return PLANT_LEVELS.includes(level) ? level : 'low';
  }

  // The section in view: the last one whose top has passed a third of the way down.
  function currentSection() {
    let here = null;
    for (const section of document.querySelectorAll('[data-where]')) {
      if (section.getBoundingClientRect().top <= innerHeight / 3) here = section;
    }
    return here;
  }
  function copySectionLink() {
    const section = currentSection();
    const url = location.origin + location.pathname + (section?.id ? `#${section.id}` : '');
    return {
      label: 'Copy link to this section', detail: section?.dataset.where || 'Top', keywords: 'share url link copy',
      run: async () => {
        try {
          await navigator.clipboard.writeText(url);
          status.textContent = 'Link copied.';
        } catch {
          status.textContent = `Copy unavailable. ${url}`;
        }
      },
    };
  }

  addEventListener('jamie-views', () => { if (dialog.open && !monitorOpen) render(active, results.scrollTop); });

  // What's playing, from the same endpoint the media page uses. Fetched once per page.
  let listening, nowTrack = null;
  function nowPlaying() {
    const api = (window.LUNARION_API_BASE || '').replace(/\/+$/, '');
    if (!listening && api) {
      listening = fetch(api + '/api/listening', { signal: AbortSignal.timeout(8000) })
        .then(response => response.ok ? response.json() : null)
        .then(data => data?.track || null, () => null);
      listening.then(track => {
        nowTrack = track;
        if (dialog.open && !monitorOpen) render(active, results.scrollTop);
      });
    }
    const detail = nowTrack ? `${nowTrack.name} · ${nowTrack.artist}` : '';
    return {
      label: nowTrack && !nowTrack.nowPlaying ? 'Last played' : 'Now playing', detail,
      keywords: 'music listening song track now playing',
      run: () => navigate(onMedia ? '#now' : '/next/media/#now'),
    };
  }

  function select(index, scroll = false) {
    options[active]?.setAttribute('aria-selected', 'false');
    active = index;
    if (index < 0) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const option = options[index];
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    if (scroll) option.scrollIntoView({ block: 'nearest' });
  }

  function render(selection = 0, scrollTop = 0) {
    matches = [];
    options = [];
    results.replaceChildren();
    const terms = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    for (const [label, items] of commands()) {
      const filtered = items.filter(item => item.hidden ? terms.join(' ') === item.label : terms.every(term =>
        `${item.label} ${item.keywords}`.toLowerCase().includes(term)));
      if (!filtered.length) continue;

      const group = document.createElement('div');
      group.className = 'palette-group';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-labelledby', `palette-group-${label}`);
      group.innerHTML = `<div class="palette-group-label" id="palette-group-${label}">${label}</div>`;
      for (const item of filtered) {
        const option = document.createElement('div');
        option.className = 'palette-option';
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.dataset.index = matches.length;
        option.id = `palette-option-${matches.length}`;
        const title = document.createElement('span');
        title.textContent = item.label;
        option.append(title);
        if (item.cycle) {
          const pick = document.createElement('span');
          pick.className = 'palette-cycle';
          pick.innerHTML = '<button type="button" tabindex="-1" data-step="-1" aria-label="Previous">‹</button><span class="palette-cycle-value"></span><button type="button" tabindex="-1" data-step="1" aria-label="Next">›</button>';
          option.append(pick);
          item.run = () => { if (!item.apply?.()) step(item, 1); };
        } else if (item.detail) {
          const detail = document.createElement('span');
          detail.className = 'palette-detail';
          detail.textContent = item.detail;
          option.append(detail);
        }
        const enter = document.createElement('span');
        enter.className = 'palette-return';
        enter.setAttribute('aria-hidden', 'true');
        enter.textContent = '↵';
        option.append(enter);
        matches.push(item);
        options.push(option);
        group.append(option);
      }
      results.append(group);
    }
    if (!matches.length) results.innerHTML = '<div class="palette-empty" role="status">No matching commands.</div>';
    results.scrollTop = scrollTop;
    select(Math.min(selection, matches.length - 1));
    paintCycles();
  }

  // Selector rows show their current value; the option's label carries it for screen readers.
  function paintCycles() {
    matches.forEach((item, i) => {
      if (!item.cycle) return;
      const value = item.value();
      const name = value === 'live' ? 'live · ROC' : item.names?.[value] ?? value;
      options[i].querySelector('.palette-cycle-value').textContent = name;
      const warning = item.warn?.(value) || '';
      let note = options[i].querySelector('.palette-warning');
      if (warning && !note) {
        note = document.createElement('span');
        note.className = 'palette-warning';
        options[i].append(note);
      }
      if (note) { note.textContent = warning; note.hidden = !warning; }
      options[i].classList.toggle('has-warning', !!warning);
      options[i].setAttribute('aria-label', `${item.label}: ${name}. ${warning ? warning + ' ' : ''}Left and right arrows to change${item.apply ? ', Enter to apply' : ''}.`);
    });
  }
  function step(item, dir) {
    const said = item.step(dir);
    paintCycles();
    status.textContent = said || '';
  }

  function open() {
    if (root.matches('.pre, .forming') || document.querySelector('dialog[open]')) return;
    leaveMonitor(false);
    input.value = '';
    status.textContent = '';
    plantPick = null;
    themePick = null;
    render();
    dialog.showModal();
    mountGlass();
  }

  trigger.addEventListener('click', open);
  dialog.querySelector('.palette-close').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-monitor-close]').addEventListener('click', () => dialog.close());
  monitorBack.addEventListener('click', () => leaveMonitor(true));
  dialog.addEventListener('cancel', event => {
    if (!monitorOpen) return;
    event.preventDefault();
    leaveMonitor(true);
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    stopViewAnimations();
    leaveMonitor(false);
    unmountGlass();
  });
  solidPanel.addEventListener('change', () => {
    if (solidPanel.matches) unmountGlass();
    else if (dialog.open) mountGlass();
  });
  input.addEventListener('input', () => {
    status.textContent = '';
    render();
  });
  // Counts for the admin console: what was typed before running a command, and theme picks.
  // Plain text, so the request needs no preflight; failures are ignored.
  const tally = (kind, value) => {
    const api = window.LUNARION_API_BASE;
    if (api) fetch(api + '/api/tally', { method: 'POST', body: JSON.stringify({ kind, value }), keepalive: true }).catch(() => {});
  };
  const tallySearch = () => { const q = input.value.trim(); if (q.length >= 2) tally('search', q); };
  input.addEventListener('keydown', event => {
    // The hidden way in: type sudo and press Enter. Listed nowhere; the console has its own lock.
    if (event.key === 'Enter' && !event.isComposing && input.value.trim().toLowerCase() === 'sudo') {
      event.preventDefault();
      location.href = '/next/sudo/';
      return;
    }
    if (event.isComposing || !matches.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      select((active + step + matches.length) % matches.length, true);
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && matches[active]?.cycle) {
      event.preventDefault();
      step(matches[active], event.key === 'ArrowRight' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      tallySearch();
      matches[active].run();
    }
  });

  // Hover selects only when the mouse really moves. A resting cursor that the list scrolls under
  // (or that Chrome re-reports after a keypress) mustn't steal the row picked with the arrow keys,
  // or Enter runs the wrong command.
  let lastPointer = '';
  results.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    const at = event.screenX + ',' + event.screenY;
    if (at === lastPointer) return;
    lastPointer = at;
    const option = event.target.closest('.palette-option');
    if (option) select(Number(option.dataset.index));
  });
  results.addEventListener('mousedown', event => {
    if (event.target.closest('.palette-option')) event.preventDefault();
  });
  results.addEventListener('click', event => {
    const option = event.target.closest('.palette-option');
    if (!option) return;
    const item = matches[Number(option.dataset.index)];
    const chevron = event.target.closest('[data-step]');
    if (chevron && item.cycle) step(item, Number(chevron.dataset.step));
    else { tallySearch(); item.run(); }
  });

  let pressedOutside = false;
  dialog.addEventListener('pointerdown', event => { pressedOutside = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (pressedOutside && event.target === dialog) dialog.close();
    pressedOutside = false;
  });

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.shiftKey) return;
    if (root.matches('.pre, .forming')) return;
    const modifier = event.metaKey || event.ctrlKey;
    const shortcutPressed = modifier && event.key?.toLowerCase() === 'k';
    if (monitorOpen && !shortcutPressed) return;
    const editable = event.target.isContentEditable || event.target.closest?.('input, textarea, select, [role="textbox"]');
    if (!shortcutPressed && (modifier || event.key !== '/' || editable)) return;
    if (!dialog.open && document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (dialog.open) dialog.close();
    else open();
  });
})();

// Easter egg: type "whale" anywhere (outside a text field) to boot my old site.
{
  let typed = '';
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.key?.length !== 1) return;   // autofill sends keydowns with no key
    if (e.target.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]')) return;
    typed = (typed + e.key.toLowerCase()).slice(-5);
    if (typed !== 'whale') return;
    const fade = document.createElement('div');
    fade.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#000;opacity:0;transition:opacity .6s';
    document.body.append(fade);
    requestAnimationFrame(() => { fade.style.opacity = '1'; });
    setTimeout(() => { location.href = '/whale/'; }, 650);
    // Coming back restores this page as it was left, so take the black away again.
    addEventListener('pageshow', (p) => { if (p.persisted) fade.remove(); }, { once: true });
  });
}
