// Plain-language changelog lines for commits that arrive without a "Changelog:" trailer (anyone
// else's commits, mostly). The page sends only commit hashes. The Worker reads the messages from
// GitHub itself, so nobody can make it translate arbitrary text, asks a free OpenRouter model
// once per commit, and keeps the answer in D1. Every later visitor gets the stored line.
const REPO = 'Lunarion31/personal-website';
// Free models only: ':free' listings and OpenRouter's free router cost nothing. Anything else,
// even if set through OPENROUTER_MODEL, is refused so the key can never run up a bill.
const MODELS = ['nvidia/nemotron-3-ultra-550b-a55b:free', 'google/gemma-4-31b-it:free', 'openrouter/free'];
const free = id => /:free$/.test(id) || id === 'openrouter/free';
const PER_REQUEST = 6;   // new translations per call; the rest come on a later visit
const json = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});

const PROMPT = `You write the public changelog for Jamie's personal portfolio website (lunarion31.dev).
Rewrite the git commit message below as ONE short sentence a visitor would understand: what changed on the site, from their point of view.
Rules:
- Plain words. No jargon (no "refactor", "shader", "API", "Worker", "D1", file names, version numbers).
- At most 16 words. No emoji, no em dashes, no quotes around it, no "This commit".
- Jamie's voice: casual, dry, first person is fine ("my", "I").
- If it adds or touches a hidden easter egg or secret, hint at it without saying what it is.
- If visitors wouldn't notice the change at all (README, docs, tooling, refactors, dependency bumps, tests, CI, reverts of unreleased work), reply with exactly: SKIP
Reply with the sentence or SKIP and nothing else.

Commit message:
`;

async function commitMessage(sha, env) {
  const headers = {Accept: 'application/vnd.github+json', 'User-Agent': 'lunarion-changelog'};
  if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  const r = await fetch(`https://api.github.com/repos/${REPO}/commits/${sha}`, {headers});
  if (!r.ok) return null;
  const message = (await r.json()).commit?.message || '';
  // Strip trailers the model doesn't need (co-authors, sign-offs).
  return message.replace(/^(Co-Authored-By|Signed-off-by):.*$/gim, '').trim();
}

async function translate(message, env) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {Authorization: `Bearer ${env.OPENROUTER_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'lunarion changelog'},
    body: JSON.stringify({
      models: [env.OPENROUTER_MODEL, ...MODELS].filter((id, i, all) => id && free(id) && all.indexOf(id) === i),
      messages: [{role: 'user', content: PROMPT + message}],
      // Nemotron reasons before answering: keep that short and out of the reply, with room for both.
      reasoning: {effort: 'low', exclude: true},
      max_tokens: 600, temperature: .3,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) return null;
  let line = (await r.json()).choices?.[0]?.message?.content?.trim() || '';
  line = line.split('\n')[0].replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s*—\s*/g, ', ').trim();
  if (/^skip\.?$/i.test(line)) return '';
  if (!line || line.length > 160 || /https?:|<|>/.test(line)) return null;   // odd answer: try again another time
  return line;
}

export async function changelogLines({request, env, ctx}) {
  if (!env.VISITORS) return json({error: 'not_configured'}, 503);
  let shas;
  try { shas = (await request.json()).shas; } catch { return json({error: 'invalid'}, 400); }
  if (!Array.isArray(shas) || shas.length > 60 || !shas.every(s => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s))) return json({error: 'invalid'}, 400);
  const lines = {};
  if (!shas.length) return json({lines});
  let stored;
  try { stored = await env.VISITORS.prepare(`SELECT sha, line FROM changelog WHERE sha IN (${shas.map(() => '?').join(',')})`).bind(...shas).all(); }
  catch { return json({error: 'unavailable'}, 503); }
  for (const row of stored.results) lines[row.sha] = row.line;
  const missing = shas.filter(s => !(s in lines));
  if (missing.length) {
    for (const sha of missing.slice(0, PER_REQUEST)) {
      try {
        const message = await commitMessage(sha, env);
        if (message === null) continue;
        const trailer = message.match(/^Changelog:[ \t]*(.+)$/mi)?.[1].trim();
        if (trailer === undefined && !env.OPENROUTER_KEY) continue;
        const line = trailer !== undefined ? (/^skip$/i.test(trailer) ? '' : trailer) : await translate(message.slice(0, 2000), env);
        if (line === null) continue;
        lines[sha] = line;
        await env.VISITORS.prepare('INSERT INTO changelog (sha, line, made_at) VALUES (?, ?, ?) ON CONFLICT(sha) DO NOTHING').bind(sha, line, Math.floor(Date.now() / 1000)).run();
      } catch {}
    }
  }
  return json({lines});
}
