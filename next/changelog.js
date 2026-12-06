// The changelog in the command palette: the site's recent commits, straight from GitHub, told
// in plain words. Each commit's line comes from, in order:
//  1. a "Changelog:" trailer in its message ("Changelog: skip" hides it),
//  2. changelog-notes.json, for older commits (null hides one),
//  3. the Worker, which has a model write the line once and stores it (worker/changelog.mjs).
// A commit still without a line stays hidden. Grouped by day, each linking to its commit.
// Cached for the session so reopening it doesn't spend GitHub's rate limit.
const REPO = 'Lunarion31/personal-website';
const KEY = 'jamie-changelog-3';
const API = window.LUNARION_API_BASE;
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function commits() {
  const [r, notes] = await Promise.all([
    fetch(`https://api.github.com/repos/${REPO}/commits?per_page=60`, { headers: { Accept: 'application/vnd.github+json' } }),
    fetch('/next/changelog-notes.json?v=1').then(n => n.ok ? n.json() : {}).catch(() => ({})),
  ]);
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).map(c => {
    const trailer = c.commit.message.match(/^Changelog:[ \t]*(.+)$/mi)?.[1].trim();
    const short = c.sha.slice(0, 7);
    const known = trailer !== undefined || short in notes;
    const note = trailer ?? notes[short];
    return { sha: c.sha, at: c.commit.author.date, msg: known && note && !/^skip$/i.test(note) ? note : '', ask: !known };
  });
}

// Lines the Worker has (or now writes) for commits that came without one.
async function fill(all) {
  const shas = all.filter(c => c.ask).map(c => c.sha);
  if (!API || !shas.length) return false;
  const r = await fetch(API + '/api/changelog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shas }) });
  if (!r.ok) return false;
  const { lines = {} } = await r.json();
  for (const c of all) if (c.sha in lines) { c.msg = lines[c.sha]; c.ask = false; }
  return true;
}

export function mountMonitor(el, status) {
  let alive = true;
  const draw = all => {
    if (!alive) return;
    const list = all.filter(c => c.msg);
    const day = d => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    let html = '', last = '';
    for (const c of list) {
      const d = day(c.at);
      if (d !== last) { html += `${last ? '</ol></section>' : ''}<section class="log-day"><h3 class="mono">${d}</h3><ol>`; last = d; }
      html += `<li><a href="https://github.com/${REPO}/commit/${c.sha}" target="_blank" rel="noopener">${esc(c.msg)}<span class="mono">${c.sha.slice(0, 7)}</span></a></li>`;
    }
    const top = el.scrollTop;
    el.innerHTML = (html ? html + '</ol></section>' : '<p>Nothing yet.</p>') +
      `<p class="log-more"><a href="https://github.com/${REPO}/commits/main" target="_blank" rel="noopener">Full history on GitHub ↗</a></p>`;
    el.scrollTop = top;
    status.textContent = `${list.length} recent ${list.length === 1 ? 'change' : 'changes'}`;
  };

  let cached = null;
  try { const hit = JSON.parse(sessionStorage.getItem(KEY)); if (hit && Date.now() - hit.at < 15 * 60e3) cached = hit.all; } catch {}
  (cached ? Promise.resolve(cached) : commits()).then(async all => {
    draw(all);
    if (all.some(c => c.ask)) { try { if (await fill(all)) draw(all); } catch {} }
    // Keep it for the session once nothing is waiting on the model.
    if (!all.some(c => c.ask)) try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), all })); } catch {}
  }).catch(() => { if (alive) el.textContent = 'GitHub didn’t answer. Try again in a bit.'; });
  return () => { alive = false; };
}
