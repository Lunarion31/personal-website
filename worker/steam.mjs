// Steam play time for the media page's games list. GET /api/steam-hours?apps=553850,548430
// returns {hours: {"553850": 212, ...}} for just the games asked about, so the rest of the
// library stays private. Needs two secrets: STEAM_KEY (steamcommunity.com/dev/apikey) and
// STEAM_ID (the 17-digit SteamID64). The profile's "Game details" must be public.
export async function steamHours({request, env, ctx}) {
  if (!env.STEAM_KEY || !/^\d{17}$/.test(env.STEAM_ID || '')) return Response.json({error: 'not_configured'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  const apps = [...new Set((new URL(request.url).searchParams.get('apps') || '').split(',').filter(id => /^\d{1,10}$/.test(id)))].slice(0, 30).sort();
  if (!apps.length) return Response.json({error: 'invalid'}, {status: 400});

  const cache = globalThis.caches?.default;
  const key = new Request(new URL('/api/steam-hours?apps=' + apps.join(','), request.url), {method: 'GET'});
  const cached = await cache?.match(key);
  if (cached) return cached;
  try {
    const url = new URL('https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/');
    url.search = new URLSearchParams({key: env.STEAM_KEY, steamid: env.STEAM_ID, include_played_free_games: '1', format: 'json'});
    const response = await fetch(url, {signal: AbortSignal.timeout(8000)});
    const data = await response.json();
    if (!response.ok || !data.response) throw new Error('Steam unavailable');
    const games = data.response.games;
    if (!Array.isArray(games)) return Response.json({error: 'private'}, {status: 502, headers: {'Cache-Control': 'no-store'}});
    const hours = {};
    for (const g of games) if (apps.includes(String(g.appid)) && Number.isSafeInteger(g.playtime_forever)) hours[g.appid] = Math.round(g.playtime_forever / 60);
    const result = Response.json({hours}, {headers: {'Cache-Control': 'public, max-age=3600'}});
    if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(key, result.clone()));
    return result;
  } catch {
    return Response.json({error: 'unavailable'}, {status: 502, headers: {'Cache-Control': 'no-store'}});
  }
}
