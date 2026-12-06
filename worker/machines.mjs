// The hardware page's live fastfetch readouts. Each computer runs a small reporter
// (scripts/machine-report.*) that posts its fastfetch text output, already filtered on the
// machine, with MACHINES_TOKEN. The page reads the latest snapshot of each.
import {authorized} from './cider.mjs';

const MACHINES = new Set(['mac', 'pc']);
const json = (data, status = 200, cache = 'no-store') => Response.json(data, {status, headers: {'Cache-Control': cache}});

function cleanLines(lines) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 60) throw Error('Invalid lines');
  return lines.map(line => {
    if (typeof line !== 'string' || line.length > 200) throw Error('Invalid line');
    // Plain text only: drop terminal escapes and other control characters.
    return line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\x00-\x1f\x7f]/g, '').trimEnd();
  });
}

export async function publishMachine({request, env}) {
  if (!env.MACHINES_TOKEN || !env.VISITORS) return json({error: 'not_configured'}, 503);
  if (!await authorized(request, env.MACHINES_TOKEN)) return json({error: 'unauthorized'}, 401);
  if (Number(request.headers.get('Content-Length')) > 16384) return json({error: 'too_large'}, 413);
  let id, lines;
  try {
    const text = await request.text();
    if (text.length > 16384) throw Error('Too large');
    const data = JSON.parse(text);
    id = data.id; lines = cleanLines(data.lines);
    if (!MACHINES.has(id)) throw Error('Unknown machine');
  } catch { return json({error: 'invalid_update'}, 400); }
  try {
    await env.VISITORS.prepare('INSERT INTO machines (id, lines_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET lines_json = excluded.lines_json, updated_at = excluded.updated_at')
      .bind(id, JSON.stringify(lines), Math.floor(Date.now() / 1000)).run();
    return json({ok: true});
  } catch { return json({error: 'storage_unavailable'}, 503); }
}

export async function readMachines({env}) {
  if (!env.VISITORS) return json({error: 'not_configured'}, 503);
  try {
    const {results} = await env.VISITORS.prepare('SELECT id, lines_json, updated_at FROM machines').all();
    return json({now: Math.floor(Date.now() / 1000), machines: results.map(r => ({id: r.id, lines: JSON.parse(r.lines_json), updatedAt: r.updated_at}))}, 200, 'public, max-age=20');
  } catch { return json({error: 'unavailable'}, 503); }
}
