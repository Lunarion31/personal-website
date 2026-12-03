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
    <div class="palette-result-area" data-lenis-prevent>
      <div class="palette-results" id="palette-results" role="listbox" aria-label="Commands"></div>
    </div>
    <p class="palette-status" role="status"></p>`;
  document.body.append(dialog);
  trigger.setAttribute('aria-controls', dialog.id);
  trigger.hidden = false;

  const input = dialog.querySelector('input');
  const results = dialog.querySelector('.palette-results');
  window.attachScrollRuler?.(results);
  const status = dialog.querySelector('.palette-status');
  const material = dialog.querySelector('.palette-material');
  const solidPanel = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  let glassModules;
  let glassRoot;
  let matches = [];
  let options = [];
  let active = -1;

  function mountGlass() {
    if (solidPanel.matches) return;

    // Glisse supplies the material. The native dialog owns the search and focus.
    glassModules ??= Promise.all([
      import('https://esm.sh/glisse@1.0.2?deps=react@19.3.1&exports=Glass'),
      import('https://esm.sh/react@19.3.1'),
      import('https://esm.sh/react-dom@19.3.1/client?deps=react@19.3.1'),
    ]).catch(() => null);
    glassModules.then(modules => {
      if (!modules || !dialog.open || glassRoot || solidPanel.matches) return;
      const [{ Glass }, { createElement }, { createRoot }] = modules;
      glassRoot = createRoot(material);
      glassRoot.render(createElement(Glass, { variant: 'regular' }));
    });
  }

  function unmountGlass() {
    glassRoot?.unmount();
    glassRoot = null;
  }

  function navigate(href) {
    dialog.close();
    if (!href.startsWith('#')) {
      location.assign(href);
      return;
    }

    const target = document.getElementById(href.slice(1));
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
  const homeSection = (label, id, keywords) => page(label, `${onMedia ? '/' : ''}#${id}`, keywords);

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
        ...(onMedia ? [page('Home', '/', 'index jamie lunarion')] : []),
        homeSection('Work', 'work', 'projects portfolio'),
        homeSection('About', 'about', 'bio me'),
        ...(onMedia ? [
          page('Playlist', '#playlist', 'music songs apple music'),
          page('Games', '#games', 'video games'),
        ] : [page('Media', '/next/media/', 'music listening playlist games')]),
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
            if (onMedia) return navigate('/#guestbook');
            navigate('#guestbook');
            setTimeout(() => document.querySelector('#guestbook input[name="name"]')?.focus({ preventScroll: true }), 1500);
          },
        },
        nowPlaying(),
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
        ...['off', 'optimized', 'full'].map(level => ({
          label: `Plants: ${level}`, keywords: 'plants greenery quality performance slow resolution full-res',
          detail: plantLevel() === level ? 'Current' : 'Reloads page',
          run: () => {
            if (plantLevel() === level) return;
            save('jamie-plant-quality', level);
            location.reload();
          },
        })),
        ...(window.siteWeather ? [{
          // One row: ‹ RAIN ›. Left and right arrows (or the chevrons) step through the
          // weathers; Enter steps forward. Each one applies at once.
          label: 'Weather', keywords: 'weather rochester live rain snow sun fog storm cloudy clear sky simulate preview',
          cycle: WEATHERS, value: () => window.siteWeather.mode,
          step: dir => {
            const i = WEATHERS.indexOf(window.siteWeather.mode);
            window.siteWeather.set(WEATHERS[(i + dir + WEATHERS.length) % WEATHERS.length]);
          },
        }] : []),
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
    return level === 'off' || level === 'full' ? level : 'optimized';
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
        if (dialog.open) render(active, results.scrollTop);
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
          item.run = () => step(item, 1);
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
      options[i].querySelector('.palette-cycle-value').textContent = value === 'live' ? 'live · ROC' : value;
      options[i].setAttribute('aria-label', `${item.label}: ${value}. Left and right arrows to change.`);
    });
  }
  function step(item, dir) {
    item.step(dir);
    paintCycles();
    status.textContent = window.siteWeather?.text || 'Weather off.';
  }

  function open() {
    if (root.matches('.pre, .forming') || document.querySelector('dialog[open]')) return;
    input.value = '';
    status.textContent = '';
    render();
    dialog.showModal();
    mountGlass();
  }

  trigger.addEventListener('click', open);
  dialog.querySelector('.palette-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (!dialog.open) unmountGlass(); });
  solidPanel.addEventListener('change', () => {
    if (solidPanel.matches) unmountGlass();
    else if (dialog.open) mountGlass();
  });
  input.addEventListener('input', () => {
    status.textContent = '';
    render();
  });
  input.addEventListener('keydown', event => {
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
      matches[active].run();
    }
  });

  results.addEventListener('pointermove', event => {
    const option = event.target.closest('.palette-option');
    if (option && event.pointerType === 'mouse') select(Number(option.dataset.index));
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
    else item.run();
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
    const shortcutPressed = modifier && event.key.toLowerCase() === 'k';
    const editable = event.target.isContentEditable || event.target.closest?.('input, textarea, select, [role="textbox"]');
    if (!shortcutPressed && (modifier || event.key !== '/' || editable)) return;
    if (!dialog.open && document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (dialog.open) dialog.close();
    else open();
  });
})();
