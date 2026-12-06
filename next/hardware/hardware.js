// The hardware page: each computer's fastfetch readout, drawn as it looks in Jamie's terminal.
// The machines post their own output to the Worker every minute (scripts/machine-report.*);
// this polls it. Until a machine has reported, it shows a saved snapshot instead, and a
// machine that has gone quiet dims and says when it was last seen.
(() => {
  const API = window.LUNARION_API_BASE;
  const LIVE_FOR = 5 * 60;   // seconds without a report before a machine counts as offline

  // Colours from Jamie's fastfetch config, by each group's symbol.
  const GROUP = { '⌘': '#f3b5ad', '▦': '#97c9c3', '◈': '#e8c17d', '◉': '#c6b2e4', '♪': '#b6cf93', '◇': '#e8919e' };
  const OUTPUT = '#e9dfcf', MUTED = '#a99d9a';
  const PALETTE = ['#3b3b3b', '#e8919e', '#b6cf93', '#e8c17d', '#4cc2ff', '#c6b2e4', '#97c9c3', '#e9dfcf'];

  // Saved snapshots for before a machine has reported. The PC's comes from its parts list.
  const SNAPSHOT = {
    mac: `toaster@oven
────────────
⌘ SYSTEM       → macOS 27.0 · arm64
├─ ⚙ Kernel    → Darwin 27.0.0
├─ ▤ Packages  → 227 (brew), 16 (brew-cask)
└─ › Shell     → zsh 5.9
▦ DESKTOP      → Quartz Compositor + Rectangle 0.98
├─ ▭ Display   → 3024×1964 · 120 Hz
└─ ◐ Theme     → Liquid Glass
◈ HARDWARE     → MacBook Pro (14-inch, M5 Pro, 2026)
├─ ▣ Chip      → Apple M5 Pro · 15 cores @ 4.61 GHz
├─ ▧ Graphics  → Apple M5 Pro · 16 cores
├─ ▥ RAM Type  → LPDDR5 · Samsung
└─ ϟ Charger   → 70W USB-C Power Adapter
◉ WI-FI        → 802.11ax (Wi-Fi 6) · 6 GHz
♪ SOUND        → MacBook Pro Speakers
● ● ● ● ● ● ● ●`,
    pc: `toaster@windows
───────────────
⌘ SYSTEM       → Windows 11 Pro · x86_64
◈ HARDWARE     → Custom build
├─ ▣ Chip      → Intel Core i9-12900K · 16 cores
├─ ▧ Graphics  → Gigabyte WINDFORCE OC RTX 4070 Ti · 12 GB
├─ ▥ Memory    → 32 GB G.Skill Ripjaws S5
├─ ▥ RAM Type  → DDR5-6000 CL36
├─ ▬ Storage   → Samsung 980 Pro · 2 TB NVMe
└─ ⌂ Board     → Asus PRIME Z790-V WIFI
● ● ● ● ● ● ● ●`,
  };
  // What fastfetch can't see: always shown under the PC.
  const PARTS = {
    pc: `◇ PARTS        → Fractal Design North
├─ ❄ Cooler    → Noctua NH-U12A chromax.black
├─ ϟ Power     → MSI MAG A750GL PCIE5 · 750 W · 80+ Gold
└─ ✣ Fan       → Noctua P12 redux-1700 PWM · 120 mm`,
  };

  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const span = (colour, text, cls = '') => `<span${cls ? ` class="${cls}"` : ''} style="color:${colour}">${esc(text)}</span>`;

  // A bar like "[ ━━━━─── ] 63%": the filled part coloured by how full it is (green, gold, red).
  function bars(value) {
    return esc(value).replace(/\[ (━*)(─*) \]/g, (_, done, left) => {
      const pct = done.length / Math.max(1, done.length + left.length);
      const tone = pct < .5 ? '#b6cf93' : pct < .8 ? '#e8c17d' : '#e8919e';
      return `<span style="color:${MUTED}">[ </span><span style="color:${tone}">${done}</span><span style="color:${MUTED}">${left} ]</span>`;
    });
  }

  function render(lines) {
    let colour = GROUP['⌘'];
    let out = [], first = true;
    for (const raw of lines) {
      const line = raw.trimEnd();
      if (!line) continue;
      if (first) {   // user@host, as fastfetch colours it
        first = false;
        const [user, host] = line.split('@');
        out.push(host ? span('#f3b5ad', user, 'b') + span(OUTPUT, '@') + span('#f3b5ad', host, 'b') : span(OUTPUT, line, 'b'));
        continue;
      }
      if (/^[─━]+$/.test(line)) { out.push(span(MUTED, line)); continue; }
      if (/^(● ?)+$/.test(line)) {
        out.push(PALETTE.map(c => span(c, '●')).join(' '));
        continue;
      }
      const at = line.indexOf(' → ');
      if (at < 0) { out.push(span(OUTPUT, line)); continue; }
      const key = line.slice(0, at), value = line.slice(at + 3);
      const branch = /^[├└]/.test(key);
      if (!branch) { colour = GROUP[key.trim()[0]] || colour; out.push(''); }
      out.push(span(colour, key, branch ? '' : 'b') + span(MUTED, ' → ') + `<span style="color:${OUTPUT}">${bars(value)}</span>`);
    }
    if (out[0] === '') out.shift();
    return out.join('\n').replace(/^\n+/, '');
  }

  const ago = s => s < 90 ? `${Math.max(1, Math.round(s))}s` : s < 5400 ? `${Math.round(s / 60)} min` : s < 129600 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} days`;

  const terms = [...document.querySelectorAll('.term[data-machine]')];
  const state = {};
  for (const fig of terms) {
    const id = fig.dataset.machine;
    fig.querySelector('.term-logo').innerHTML = window.HW_LOGOS?.[id] || '';
    state[id] = { fig, lines: null, at: 0, skew: 0 };
    show(id);
  }

  function show(id) {
    const s = state[id], { fig } = s;
    const lines = [...(s.lines || SNAPSHOT[id].split('\n'))];
    if (PARTS[id]) {   // the parts go in above the colour dots, if fastfetch printed them
      const dots = lines.findIndex(l => /^(● ?)+$/.test(l.trim()));
      lines.splice(dots < 0 ? lines.length : dots, 0, ...PARTS[id].split('\n'));
    }
    const html = render(lines);
    const info = fig.querySelector('.term-info');
    if (info.innerHTML !== html) info.innerHTML = html;
    const status = fig.querySelector('.term-status span');
    if (!s.lines) { fig.dataset.state = 'snapshot'; status.textContent = 'Saved snapshot. Live readout not reporting yet'; return; }
    const age = Date.now() / 1000 + s.skew - s.at;
    const live = age < LIVE_FOR;
    fig.dataset.state = live ? 'live' : 'offline';
    status.textContent = live ? `Live, updated ${ago(age)} ago` : `Offline, last seen ${ago(age)} ago`;
  }

  async function poll() {
    if (!API || document.hidden) return;
    try {
      const r = await fetch(API + '/api/machines', { cache: 'no-store' });
      if (!r.ok) return;
      const data = await r.json();
      const skew = data.now - Date.now() / 1000;   // trust the Worker's clock, not this one
      for (const m of data.machines || []) if (state[m.id] && Array.isArray(m.lines)) Object.assign(state[m.id], { lines: m.lines, at: m.updatedAt, skew });
      for (const id in state) show(id);
    } catch {}
  }
  poll();
  setInterval(poll, 30000);
  setInterval(() => { for (const id in state) if (state[id].lines) show(id); }, 5000);   // keep "updated Xs ago" honest
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
})();
