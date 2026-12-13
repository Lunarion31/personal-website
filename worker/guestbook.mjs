import {authorized} from './cider.mjs';
import {guestbookLocked} from './admin.mjs';

const NAME_MAX = 32, MESSAGE_MAX = 280, PAGE = 40;
const PER_SENDER = {count: 3, seconds: 600};   // three signatures per visitor every ten minutes
const OVERALL = {count: 40, seconds: 3600};    // a ceiling for the whole book, in case of a flood
const json = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});

// Plain text only: no control or direction-override characters, whitespace collapsed.
function clean(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return text && [...text].length <= max ? text : null;
}
// Links are what spam is made of, so the book doesn't take them.
const hasLink = text => /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|net|org|ru|cn|xyz|top|io|co|me|app|site|online|shop|store|info|biz|click|link|live)\b)/i.test(text);

// A keyed, per-day hash of the visitor's address: enough to rate limit, useless for tracking.
async function senderOf(request, key) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const day = Math.floor(Date.now() / 86400000);
  const subtle = globalThis.crypto.subtle, encoder = new TextEncoder();
  const hmac = await subtle.importKey('raw', encoder.encode(key), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const signature = new Uint8Array(await subtle.sign('HMAC', hmac, encoder.encode(`${day}|${ip}`)));
  return [...signature.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const entry = row => ({id: row.id, name: row.name, message: row.message, createdAt: row.created_at});

export async function readGuestbook({env}) {
  if (!env.VISITORS) return json({error: 'not_configured'}, 503);
  try {
    const [rows, total] = await env.VISITORS.batch([
      env.VISITORS.prepare('SELECT id, name, message, created_at FROM guestbook WHERE hidden = 0 ORDER BY id DESC LIMIT ?').bind(PAGE),
      env.VISITORS.prepare('SELECT COUNT(*) AS n FROM guestbook WHERE hidden = 0')
    ]);
    return json({entries: rows.results.map(entry), total: total.results[0]?.n ?? 0, open: Boolean(env.GUESTBOOK_KEY)});
  } catch {
    return json({error: 'unavailable'}, 503);
  }
}

export async function signGuestbook({request, env}) {
  if (!env.VISITORS || typeof env.GUESTBOOK_KEY !== 'string' || env.GUESTBOOK_KEY.length < 32) return json({error: 'closed'}, 503);
  let body;
  try {
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw Error();
    const raw = await request.text();
    if (raw.length > 4096) throw Error();
    body = JSON.parse(raw);
  } catch {
    return json({error: 'invalid'}, 400);
  }
  if (await guestbookLocked(env)) return json({error: 'closed'}, 503);   // locked from the admin console
  const now = Math.floor(Date.now() / 1000);
  const name = clean(body?.name, NAME_MAX), message = clean(body?.message, MESSAGE_MAX);
  // A hidden field only bots fill in: pretend it worked and keep nothing.
  if (typeof body?.website === 'string' && body.website.trim()) return json({entry: {id: 0, name: name || 'friend', message: message || '', createdAt: now}}, 201);
  if (!name || !message) return json({error: 'invalid'}, 400);
  if (hasLink(name) || hasLink(message)) return json({error: 'no_links'}, 400);
  try {
    const sender = await senderOf(request, env.GUESTBOOK_KEY);
    const [mine, everyone] = await env.VISITORS.batch([
      env.VISITORS.prepare('SELECT COUNT(*) AS n FROM guestbook WHERE sender = ? AND created_at > ?').bind(sender, now - PER_SENDER.seconds),
      env.VISITORS.prepare('SELECT COUNT(*) AS n FROM guestbook WHERE created_at > ?').bind(now - OVERALL.seconds)
    ]);
    if (mine.results[0].n >= PER_SENDER.count || everyone.results[0].n >= OVERALL.count) return json({error: 'slow_down'}, 429);
    const row = await env.VISITORS.prepare('INSERT INTO guestbook (name, message, created_at, sender) VALUES (?, ?, ?, ?) RETURNING id, name, message, created_at')
      .bind(name, message, now, sender).first();
    return json({entry: entry(row)}, 201);
  } catch {
    return json({error: 'unavailable'}, 503);
  }
}

// Moderation, from a terminal only: hide or restore one entry with the guestbook key.
export async function moderateGuestbook({request, env}) {
  if (request.method !== 'POST') return json({error: 'method'}, 405);
  if (!env.VISITORS || !(await authorized(request, env.GUESTBOOK_KEY))) return json({error: 'unauthorized'}, 401);
  let body;
  try { body = await request.json(); } catch { return json({error: 'invalid'}, 400); }
  const id = Number(body?.id);
  if (!Number.isSafeInteger(id) || id < 1) return json({error: 'invalid'}, 400);
  const result = await env.VISITORS.prepare('UPDATE guestbook SET hidden = ? WHERE id = ?').bind(body?.hidden === false ? 0 : 1, id).run();
  return json({ok: result.meta.changes === 1});
}
