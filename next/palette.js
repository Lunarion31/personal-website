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

  function toggle(selector, labels, details, keywords) {
    const control = document.querySelector(selector);
    if (!control || control.hidden) return [];
    const enabled = Number(control.getAttribute('aria-pressed') === 'true');
    return [{
      label: labels[enabled], detail: details[enabled], keywords,
      run: () => {
        control.click();
        render(active, results.scrollTop);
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
          page('Now playing', '#now', 'music listening song'),
          page('Playlist', '#playlist', 'music songs apple music'),
          page('Games', '#games', 'video games'),
        ] : [page('Media', '/next/media/', 'music listening playlist games')]),
        homeSection('Guestbook', 'guestbook', 'sign hello'),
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
        ...toggle('#cord', ['Switch to dark mode', 'Switch to light mode'], ['Light', 'Dark'], 'theme appearance light dark'),
        ...toggle('.flap-sound', ['Enable split-flap sound', 'Mute split-flap sound'], ['Off', 'On'], 'audio quiet sound on off'),
        ...toggle('#plants-quality', ['Enable full-res plants', 'Use optimized plants'], ['Reloads page', 'Reloads page'], 'resolution quality full-res optimized plants'),
      ]],
    ];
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
      const filtered = items.filter(item => terms.every(term =>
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
        if (item.detail) {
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
    if (option) matches[Number(option.dataset.index)].run();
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
