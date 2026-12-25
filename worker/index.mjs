import {publishCider,ciderListening,ciderStats} from './cider.mjs';
import {readGuestbook,signGuestbook,moderateGuestbook} from './guestbook.mjs';
import {steamHours, steamRecent} from './steam.mjs';
import {publishMachine, readMachines} from './machines.mjs';
import {changelogLines} from './changelog.mjs';
import {lyrics} from './lyrics.mjs';
import {openLive, broadcast} from './live.mjs';
import {publishTiming} from './timing.mjs';
import {admin, publicSettings, publicTally, tally} from './admin.mjs';
export {NowPlaying} from './live.mjs';

async function listening({env}) {
  const headers = {'Cache-Control': 'public, max-age=60'};
  if (!env.LASTFM_API_KEY) return Response.json({error: 'not_configured'}, {status: 503});
  try {
    const url = new URL('https://ws.audioscrobbler.com/2.0/');
    url.search = new URLSearchParams({method: 'user.getrecenttracks', user: 'LunaClient', api_key: env.LASTFM_API_KEY, format: 'json', limit: '1'});
    const response = await fetch(url, {signal: AbortSignal.timeout(8000)});
    const data = await response.json();
    if (!response.ok || data.error) throw new Error('Last.fm unavailable');
    const tracks = data.recenttracks?.track;
    const track = Array.isArray(tracks) ? tracks[0] : tracks;
    return Response.json({track: track ? {name: track.name, artist: track.artist?.['#text'] || '', url: track.url, album: track.album?.['#text'] || '', image: [...(track.image || [])].reverse().find(image => image['#text'])?.['#text'] || null, scrobbledAt: /^\d+$/.test(track.date?.uts || '') ? Number(track.date.uts) : null, nowPlaying: track['@attr']?.nowplaying === 'true'} : null}, {headers});
  } catch {
    return Response.json({error: 'unavailable'}, {status: 502, headers: {'Cache-Control': 'no-store'}});
  }
}

// Cache shared public music statistics for five minutes, independently of now-playing.
async function musicStats({request, env, ctx}) {
  if (!env.LASTFM_API_KEY) return Response.json({error:'not_configured'}, {status:503});
  const cache=globalThis.caches?.default;
  const cacheKey=new Request(new URL('/api/music-stats',request.url), {method:'GET'});
  const cached=await cache?.match(cacheKey);
  if(cached)return cached;
  async function call(method,params={}){
    const url=new URL('https://ws.audioscrobbler.com/2.0/');
    url.search=new URLSearchParams({method,user:'LunaClient',api_key:env.LASTFM_API_KEY,format:'json',...params});
    const response=await fetch(url,{signal:AbortSignal.timeout(8000)}),data=await response.json();
    if(!response.ok||data.error)throw new Error('Last.fm unavailable');
    return data;
  }
  const results=await Promise.allSettled([
    call('user.getinfo'),call('user.gettopartists',{period:'7day',limit:'1'}),call('user.gettoptracks',{period:'7day',limit:'1'})
  ]);
  const value=i=>results[i].status==='fulfilled'?results[i].value:null;
  const first=items=>Array.isArray(items)?items[0]:items;
  const integer=value=>value!==null&&value!==undefined&&/^\d+$/.test(String(value))&&Number.isSafeInteger(Number(value))?Number(value):null;
  const user=value(0)?.user,artist=first(value(1)?.topartists?.artist),track=first(value(2)?.toptracks?.track);
  if(results.every(result=>result.status==='rejected'))return Response.json({error:'unavailable'},{status:502,headers:{'Cache-Control':'no-store'}});
  const response=Response.json({
    scrobbles:integer(user?.playcount),registeredAt:integer(user?.registered?.unixtime),
    topArtist:artist?{name:artist.name,url:artist.url,plays:integer(artist.playcount)}:null,
    topTrack:track?{name:track.name,artist:track.artist?.name||'',url:track.url,plays:integer(track.playcount)}:null
  },{headers:{'Cache-Control':'public, max-age=300'}});
  if(cache&&ctx?.waitUntil)ctx.waitUntil(cache.put(cacheKey,response.clone()));
  return response;
}

async function visitor({request, env}) {
  const headers = {'Cache-Control': 'no-store'};
  if (!env.VISITORS) return Response.json({error: 'not_configured'}, {status: 503, headers});
  const token = request.headers.get('X-Visitor-ID');
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(token || '')) {
    return Response.json({error: 'invalid_visitor'}, {status: 400, headers});
  }
  try {
    const results = await env.VISITORS.batch([
      env.VISITORS.prepare('INSERT INTO visitors (token) VALUES (?) ON CONFLICT(token) DO NOTHING').bind(token),
      env.VISITORS.prepare('SELECT number FROM visitors WHERE token = ?').bind(token)
    ]);
    const number = results[1].results[0]?.number;
    if (!Number.isSafeInteger(number)) throw new Error('Invalid counter');
    return Response.json({number}, {headers});
  } catch {
    return Response.json({error: 'unavailable'}, {status: 503, headers});
  }
}

// How many times the site has been viewed. The page posts once per browser session (so moving
// between pages doesn't count again) and only reads the total otherwise.
async function views({request, env}) {
  const headers = {'Cache-Control': 'no-store'};
  if (!env.VISITORS) return Response.json({error: 'not_configured'}, {status: 503, headers});
  try {
    const row = request.method === 'POST'
      ? await env.VISITORS.prepare("UPDATE counters SET n = n + 1 WHERE name = 'views' RETURNING n").first()
      : await env.VISITORS.prepare("SELECT n FROM counters WHERE name = 'views'").first();
    if (!Number.isSafeInteger(row?.n)) throw new Error('Invalid counter');
    if (request.method === 'POST') await tally(env, 'view', '').catch(() => {});   // per-day count for the console
    return Response.json({views: row.n}, {headers});
  } catch {
    return Response.json({error: 'unavailable'}, {status: 503, headers});
  }
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    // The publisher is authenticated with a separate secret, never a website API key.
    // Cider runs under different local origins across platforms; CORS grants no write access.
    if(path==='/api/cider/publish'||path==='/api/cider/timing'){
      const origin=request.headers.get('Origin');
      const headers={'Access-Control-Allow-Origin':origin||'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin','Cache-Control':'no-store'};
      if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
      if(request.method!=='POST')return new Response('Method not allowed',{status:405,headers});
      // The plugin's lyric timing: numbers only, with the same publishing key.
      const timing=path==='/api/cider/timing';
      let response;
      try{response=timing?await publishTiming({request,env}):await publishCider({request,env})}
      catch{response=Response.json({error:'unavailable'},{status:503})}
      // Tell every open media page right away (live.mjs), without holding up the plugin.
      if(!timing&&response.ok&&env.MUSIC_SOURCE==='cider')ctx.waitUntil(ciderListening({env}).then(r=>r.ok?r.json():null).then(d=>d&&broadcast(env,d)).catch(()=>{}));
      const result=new Response(response.body,response);for(const [key,value] of Object.entries(headers))result.headers.set(key,value);return result;
    }
    // The computers' reporters post from a terminal too: token only, no browser origin.
    if(path==='/api/machines/publish'){
      if(request.method!=='POST')return new Response('Method not allowed',{status:405});
      return publishMachine({request,env});
    }
    // Moderation comes from a terminal with the guestbook key, so it has no browser origin.
    if(path==='/api/guestbook/moderate')return moderateGuestbook({request,env});
    const origin = request.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!origin || !allowed.includes(origin)) return new Response('Forbidden', {status: 403});
    // The live now-playing socket returns its own 101 response, so it skips the CORS wrapper below.
    if (path === '/api/listening/live') return openLive(request, env);
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Visitor-ID, Content-Type, Authorization',
      'Vary': 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
    let response;
    // Anything that throws still answers with the CORS headers below, so the page sees an error
    // it can read instead of a blocked request.
    try {
    if (path === '/api/listening' && request.method === 'GET') response = env.MUSIC_SOURCE==='cider'?await ciderListening({env}):await listening({env});
    else if (path === '/api/music-stats' && request.method === 'GET') response = env.MUSIC_SOURCE==='cider'?await ciderStats({env}):await musicStats({request, env, ctx});
    else if (path === '/api/steam-hours' && request.method === 'GET') response = await steamHours({request, env, ctx});
    else if (path === '/api/steam-recent' && request.method === 'GET') response = await steamRecent({request, env, ctx});
    else if (path === '/api/machines' && request.method === 'GET') response = await readMachines({env});
    else if (path === '/api/visitor' && request.method === 'POST') response = await visitor({request, env});
    else if (path === '/api/lyrics' && request.method === 'GET') response = await lyrics({request, env, ctx});
    else if (path === '/api/changelog' && request.method === 'POST') response = await changelogLines({request, env, ctx});
    else if (path === '/api/views' && (request.method === 'GET' || request.method === 'POST')) response = await views({request, env});
    else if (path === '/api/settings' && request.method === 'GET') response = await publicSettings({env});
    else if (path === '/api/tally' && request.method === 'POST') response = await publicTally({request, env});
    else if (path.startsWith('/api/admin/')) response = await admin({request, env, path});
    else if (path === '/api/guestbook' && request.method === 'GET') response = await readGuestbook({env});
    else if (path === '/api/guestbook' && request.method === 'POST') response = await signGuestbook({request, env});
    else response = new Response('Not found', {status: 404});
    } catch (error) {
      console.error(path, error);
      response = Response.json({error: 'unavailable'}, {status: 500, headers: {'Cache-Control': 'no-store'}});
    }
    const result = new Response(response.body, response);
    for (const [name, value] of Object.entries(headers)) result.headers.set(name, value);
    return result;
  }
};
