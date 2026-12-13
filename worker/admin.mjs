// The admin console's API (next/sudo/). Every /api/admin route needs the ADMIN_KEY secret as a
// bearer token; the public side is only /api/settings (read) and /api/tally (counts).
import {authorized} from './cider.mjs';

const json = (data, status = 200, cache = 'no-store') => Response.json(data, {status, headers: {'Cache-Control': cache}});
const today = () => Math.floor(Date.now() / 86400000);
const THEMES = ['', 'usual', 'jolly', 'spring', 'summer'];
const WEATHERS = ['', 'clear', 'cloudy', 'rain', 'snow', 'fog', 'storm', 'off'];
const TALLY_THEMES = ['auto', 'usual', 'jolly', 'spring', 'summer'];
const NOTICE_MAX = 160;

async function body(request, max = 4096) {
  const raw = await request.text();
  if (raw.length > max) throw Error('too big');
  return JSON.parse(raw);
}

export async function tally(env, kind, value) {
  await env.VISITORS.prepare('INSERT INTO tallies (kind, value, day, n) VALUES (?, ?, ?, 1) ON CONFLICT(kind, value, day) DO UPDATE SET n = n + 1')
    .bind(kind, value, today()).run();
}

// Public: the palette counts theme picks and searches. Sent as text/plain so it needs no preflight.
export async function publicTally({request, env}) {
  if (!env.VISITORS) return json({error: 'not_configured'}, 503);
  let data;
  try { data = await body(request, 512); } catch { return json({error: 'invalid'}, 400); }
  let {kind, value} = data || {};
  if (kind === 'theme') { if (!TALLY_THEMES.includes(value)) return json({error: 'invalid'}, 400); }
  else if (kind === 'search') {
    value = typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 32) : '';
    if (value.length < 2) return json({error: 'invalid'}, 400);
  } else return json({error: 'invalid'}, 400);
  try { await tally(env, kind, value); return json({ok: true}); } catch { return json({error: 'unavailable'}, 503); }
}

async function readSettings(env) {
  const {results} = await env.VISITORS.prepare('SELECT key, value FROM settings').all();
  const s = Object.fromEntries(results.map(r => [r.key, r.value]));
  return {notice: s.notice || '', theme: s.theme || '', weather: s.weather || '', guestbookLocked: s.guestbook_locked === '1'};
}
export const guestbookLocked = async env => {
  try { return (await env.VISITORS.prepare("SELECT value FROM settings WHERE key = 'guestbook_locked'").first())?.value === '1'; } catch { return false; }
};

// Public: what every visitor's page should show. Cached a minute at the edge and in browsers.
export async function publicSettings({env}) {
  if (!env.VISITORS) return json({error: 'not_configured'}, 503);
  try {
    const {notice, theme, weather} = await readSettings(env);
    return json({notice, theme, weather}, 200, 'public, max-age=60');
  } catch { return json({notice: '', theme: '', weather: ''}, 200, 'public, max-age=60'); }
}

export async function admin({request, env, path}) {
  if (!env.VISITORS) return json({error: 'not_configured'}, 503);
  if (!(await authorized(request, env.ADMIN_KEY))) return json({error: 'unauthorized'}, 401);
  const db = env.VISITORS, method = request.method;
  try {
    if (path === '/api/admin/check' && method === 'GET') return json({ok: true});

    if (path === '/api/admin/stats' && method === 'GET') {
      const since = today() - 29;
      const [views, byDay, book, themes, searches] = await db.batch([
        db.prepare("SELECT n FROM counters WHERE name = 'views'"),
        db.prepare("SELECT day, n FROM tallies WHERE kind = 'view' AND day >= ? ORDER BY day").bind(since),
        db.prepare('SELECT COUNT(*) AS total, SUM(hidden) AS hidden, SUM(created_at >= ?) AS week FROM guestbook').bind(Math.floor(Date.now() / 1000) - 7 * 86400),
        db.prepare("SELECT value, SUM(n) AS n FROM tallies WHERE kind = 'theme' AND day >= ? GROUP BY value ORDER BY n DESC").bind(since),
        db.prepare("SELECT value, SUM(n) AS n FROM tallies WHERE kind = 'search' AND day >= ? GROUP BY value ORDER BY n DESC LIMIT 20").bind(since),
      ]);
      const days = new Map(byDay.results.map(r => [r.day, r.n]));
      return json({
        views: views.results[0]?.n ?? 0,
        viewsByDay: Array.from({length: 30}, (_, i) => ({day: since + i, n: days.get(since + i) || 0})),
        guestbook: {total: book.results[0]?.total || 0, hidden: book.results[0]?.hidden || 0, week: book.results[0]?.week || 0},
        themes: themes.results, searches: searches.results,
      });
    }

    if (path === '/api/admin/guestbook' && method === 'GET') {
      const {results} = await db.prepare('SELECT id, name, message, created_at, hidden FROM guestbook ORDER BY id DESC LIMIT 200').all();
      return json({entries: results.map(r => ({id: r.id, name: r.name, message: r.message, createdAt: r.created_at, hidden: !!r.hidden}))});
    }
    if (path === '/api/admin/guestbook' && method === 'POST') {
      const data = await body(request);
      const id = Number(data?.id);
      if (!Number.isSafeInteger(id) || id < 1 || typeof data?.hidden !== 'boolean') return json({error: 'invalid'}, 400);
      const result = await db.prepare('UPDATE guestbook SET hidden = ? WHERE id = ?').bind(data.hidden ? 1 : 0, id).run();
      return json({ok: result.meta.changes === 1});
    }

    if (path === '/api/admin/settings' && method === 'GET') return json(await readSettings(env));
    if (path === '/api/admin/settings' && method === 'POST') {
      const data = await body(request);
      const now = Math.floor(Date.now() / 1000), set = [];
      if ('notice' in data) {
        const notice = typeof data.notice === 'string' ? data.notice.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : null;
        if (notice === null || [...notice].length > NOTICE_MAX) return json({error: 'invalid'}, 400);
        set.push(['notice', notice]);
      }
      if ('theme' in data) { if (!THEMES.includes(data.theme)) return json({error: 'invalid'}, 400); set.push(['theme', data.theme]); }
      if ('weather' in data) { if (!WEATHERS.includes(data.weather)) return json({error: 'invalid'}, 400); set.push(['weather', data.weather]); }
      if ('guestbookLocked' in data) { if (typeof data.guestbookLocked !== 'boolean') return json({error: 'invalid'}, 400); set.push(['guestbook_locked', data.guestbookLocked ? '1' : '0']); }
      if (set.length) await db.batch(set.map(([k, v]) => db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(k, v, now)));
      return json(await readSettings(env));
    }
    return json({error: 'not_found'}, 404);
  } catch {
    return json({error: 'invalid'}, 400);
  }
}
