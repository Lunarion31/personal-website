// The changelog in the command palette: the site's recent commits, straight from GitHub.
// Only subject lines, grouped by day, each linking to its commit. Cached for the session
// so reopening it doesn't spend the API's rate limit.
const REPO = 'Lunarion31/personal-website';
const KEY = 'jamie-changelog';
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function load() {
  try { const hit = JSON.parse(sessionStorage.getItem(KEY)); if (hit && Date.now() - hit.at < 15 * 60e3) return hit.list; } catch {}
  const r = await fetch(`https://api.github.com/repos/${REPO}/commits?per_page=40`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(r.status);
  const list = (await r.json())
    .map(c => ({ sha: c.sha, msg: c.commit.message.split('\n')[0].trim(), at: c.commit.author.date }))
    .filter(c => c.msg && !/^merge /i.test(c.msg));
  try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list })); } catch {}
  return list;
}

export function mountMonitor(el, status) {
  let alive = true;
  load().then(list => {
    if (!alive) return;
    const day = d => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    let html = '', last = '';
    for (const c of list) {
      const d = day(c.at);
      if (d !== last) { html += `${last ? '</ol></section>' : ''}<section class="log-day"><h3 class="mono">${d}</h3><ol>`; last = d; }
      html += `<li><a href="https://github.com/${REPO}/commit/${c.sha}" target="_blank" rel="noopener">${esc(c.msg)}<span class="mono">${c.sha.slice(0, 7)}</span></a></li>`;
    }
    el.innerHTML = (html ? html + '</ol></section>' : '<p>Nothing yet.</p>') +
      `<p class="log-more"><a href="https://github.com/${REPO}/commits/main" target="_blank" rel="noopener">Full history on GitHub ↗</a></p>`;
    status.textContent = `${list.length} recent changes`;
  }).catch(() => { if (alive) el.textContent = 'GitHub didn’t answer. Try again in a bit.'; });
  return () => { alive = false; };
}
