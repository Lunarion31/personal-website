// Time-synced lyrics for the media page's now-playing card. The text comes from LRCLIB (open,
// keyless), cached at the edge per song. When the Cider plugin has sent Apple's timing for the
// song (timing.mjs), LRCLIB's lines are laid onto that, so they follow what's actually playing.
// No synced lyrics → an empty list.
import {readTiming, align} from './timing.mjs';
const CACHE_FOR = 7 * 86400;

const stamp = (m, s, f) => +m * 60 + +s + (f ? +f.padEnd(3, '0') / 1000 : 0);

// Lines with their start time. Enhanced LRC also stamps each word (<mm:ss.xx>word); when it
// does, the words come along with their own times so the page can follow them exactly.
function parseLrc(lrc) {
  const lines = [];
  for (const raw of (lrc || '').split('\n')) {
    const stamps = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const body = raw.replace(/\[[^\]]*\]/g, '');
    const timed = [...body.matchAll(/<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>\s*([^<]*)/g)]
      .map(m => ({t: stamp(m[1], m[2], m[3]), w: m[4].trim()})).filter(x => x.w);
    const text = body.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    for (const s of stamps) lines.push({t: stamp(s[1], s[2], s[3]), text, ...(timed.length && {words: timed})});
  }
  return lines.sort((a, b) => a.t - b.t).slice(0, 400);
}

export async function lyrics({request, env, ctx}) {
  const q = new URL(request.url).searchParams;
  const artist = (q.get('artist') || '').slice(0, 200), track = (q.get('track') || '').slice(0, 200);
  const album = (q.get('album') || '').slice(0, 200), duration = Math.round(+q.get('duration') || 0);
  if (!artist || !track) return Response.json({error: 'invalid'}, {status: 400});
  const key = new Request(`https://lyrics.cache/v2/${encodeURIComponent(artist)}/${encodeURIComponent(track)}/${duration}`);
  const cache = caches.default;
  const hit = await cache.match(key);
  const finish = async lrc => {
    const timing = lrc.length ? await readTiming(env, artist, track) : null;
    const lines = timing ? align(lrc, timing) : lrc;
    // Short browser cache: the plugin's timing can arrive just after a song starts.
    return Response.json({lines, timed: timing ? 'apple' : 'lrclib'}, {headers: {'Cache-Control': 'public, max-age=60'}});
  };
  if (hit) return finish((await hit.json()).lines || []);
  let lines = [];
  try {
    const url = new URL('https://lrclib.net/api/get');
    url.search = new URLSearchParams({artist_name: artist, track_name: track, ...(album && {album_name: album}), ...(duration && {duration})});
    let r = await fetch(url, {headers: {'User-Agent': 'lunarion-widgets (personal now-playing card)'}, signal: AbortSignal.timeout(8000)});
    if (r.status === 404 && (album || duration)) {   // looser match: the album or length can differ between services
      const loose = new URL('https://lrclib.net/api/search');
      loose.search = new URLSearchParams({artist_name: artist, track_name: track});
      r = await fetch(loose, {headers: {'User-Agent': 'lunarion-widgets (personal now-playing card)'}, signal: AbortSignal.timeout(8000)});
      if (!r.ok) throw Error('LRCLIB unavailable');
      { const list = await r.json(); r = {ok: true, json: async () => list.find(x => x.syncedLyrics && (!duration || Math.abs(x.duration - duration) < 4)) || {}}; }
    }
    // Only "no such song" is worth remembering for a week, not LRCLIB being down or busy.
    if (!r.ok && r.status !== 404) throw Error('LRCLIB unavailable');
    if (r.ok) { const d = await r.json(); if (!d.instrumental) lines = parseLrc(d.syncedLyrics); }
  } catch {
    return Response.json({lines: []}, {headers: {'Cache-Control': 'no-store'}});
  }
  const stored = Response.json({lines}, {headers: {'Cache-Control': `public, max-age=${CACHE_FOR}`}});
  if (ctx?.waitUntil) ctx.waitUntil(cache.put(key, stored));
  return finish(lines);
}
