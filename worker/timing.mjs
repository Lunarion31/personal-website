// Lyric timing posted by the Cider plugin (cider-plugin/src/timing.js): when each line starts and
// ends, and each word where Apple times them. Numbers only. The lyrics route lays LRCLIB's text
// over these so the site follows exactly what's playing.
import {authorized} from './cider.mjs';

const json = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});
export const songKey = (artist, name) => `${String(artist).toLowerCase().trim()}\u0000${String(name).toLowerCase().replace(/\s*[([].*?(feat|with|ft\.).*?[)\]]/g, '').trim()}`;
const time = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 172800;

function cleanLines(lines) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 400) throw Error('Invalid lines');
  return lines.map(line => {
    if (!line || !time(line.t) || !time(line.e)) throw Error('Invalid line');
    const out = {t: line.t, e: Math.max(line.t, line.e)};
    if (line.w !== undefined) {
      if (!Array.isArray(line.w) || line.w.length > 80 || !line.w.every(w => Array.isArray(w) && w.length === 2 && time(w[0]) && time(w[1]))) throw Error('Invalid words');
      out.w = line.w.map(([s, e]) => [s, Math.max(s, e)]);
    }
    return out;
  });
}

export async function publishTiming({request, env}) {
  if (!env.CIDER_PUBLISH_TOKEN || !env.VISITORS) return json({error: 'not_configured'}, 503);
  if (!await authorized(request, env.CIDER_PUBLISH_TOKEN)) return json({error: 'unauthorized'}, 401);
  if (Number(request.headers.get('Content-Length')) > 131072) return json({error: 'too_large'}, 413);
  let key, lines;
  try {
    const data = JSON.parse(await request.text());
    if (typeof data.artist !== 'string' || typeof data.name !== 'string' || !data.artist || !data.name || data.artist.length > 256 || data.name.length > 256) throw Error();
    key = songKey(data.artist, data.name);
    lines = cleanLines(data.lines);
  } catch { return json({error: 'invalid'}, 400); }
  const now = Math.floor(Date.now() / 1000);
  await env.VISITORS.batch([
    env.VISITORS.prepare('INSERT INTO cider_timing (song_key, lines_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(song_key) DO UPDATE SET lines_json = excluded.lines_json, updated_at = excluded.updated_at').bind(key, JSON.stringify(lines), now),
    // Keep the newest 300 songs; older timing is fetched again if the song comes back round.
    env.VISITORS.prepare('DELETE FROM cider_timing WHERE song_key NOT IN (SELECT song_key FROM cider_timing ORDER BY updated_at DESC LIMIT 300)'),
  ]);
  return json({ok: true});
}

export async function readTiming(env, artist, name) {
  if (!env.VISITORS) return null;
  try {
    const row = await env.VISITORS.prepare('SELECT lines_json FROM cider_timing WHERE song_key = ?').bind(songKey(artist, name)).first();
    return row ? JSON.parse(row.lines_json) : null;
  } catch { return null; }
}

// Lay LRCLIB's lines onto Apple's timing. Same number of sung lines: pair them in order. Otherwise
// find the in-order pairing that fits best overall: each pair costs how far apart the two start
// times are (5 s at most), and each line left unpaired on either side costs a fixed amount. A
// first-come, nearest-line match went wrong when LRCLIB has a line Apple doesn't (an intro
// ad-lib): it took the next Apple line, and every line after it slid onto the wrong time.
// Words get Apple's word times when both sides split the line into the same number of words.
const MAX_GAP = 5, SKIP = 2;
export function align(lrc, apple) {
  const sung = lrc.filter(l => l.text);
  const pairs = new Map();
  if (sung.length === apple.length) sung.forEach((l, i) => pairs.set(l, apple[i]));
  else {
    const n = sung.length, m = apple.length, W = m + 1;
    const cost = new Float64Array((n + 1) * W), move = new Uint8Array((n + 1) * W);   // 1 pair, 2 skip LRCLIB, 3 skip Apple
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      if (!i && !j) continue;
      let best = Infinity, how = 0;
      if (i && j) {
        const d = Math.abs(apple[j - 1].t - sung[i - 1].t);
        if (d <= MAX_GAP && cost[(i - 1) * W + j - 1] + d < best) { best = cost[(i - 1) * W + j - 1] + d; how = 1; }
      }
      if (i && cost[(i - 1) * W + j] + SKIP < best) { best = cost[(i - 1) * W + j] + SKIP; how = 2; }
      if (j && cost[i * W + j - 1] + SKIP < best) { best = cost[i * W + j - 1] + SKIP; how = 3; }
      cost[i * W + j] = best; move[i * W + j] = how;
    }
    for (let i = n, j = m; i || j;) {
      const how = move[i * W + j];
      if (how === 1) pairs.set(sung[--i], apple[--j]);
      else if (how === 2) i--;
      else j--;
    }
  }
  const out = [];
  for (const l of lrc) {
    const a = pairs.get(l);
    if (!a) { if (l.text || !out.length) out.push(l); continue; }   // unmatched: keep LRCLIB's own timing
    const words = l.text.split(/\s+/).filter(Boolean);
    const line = {t: a.t, e: a.e, text: l.text};
    if (a.w && a.w.length === words.length) line.words = words.map((w, i) => ({t: a.w[i][0], e: a.w[i][1], w}));
    out.push(line);
  }
  return out.sort((a, b) => a.t - b.t);
}
