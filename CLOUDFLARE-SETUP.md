# Sidebar widgets on Cloudflare

Vercel serves the website. The Cloudflare Worker serves the two sidebar APIs.

## Dashboard setup

1. In Cloudflare → Workers & Pages, create a Worker named `lunarion-widgets`. In Edit code, replace the starter with `worker/index.mjs`, then deploy.
2. Create a D1 database named `lunarion-visitors`. In its Console, run the SQL from `migrations/0001-visitors.sql`.
3. On the Worker, add a D1 database binding named `VISITORS` pointing to that database.
4. Add a text variable named `ALLOWED_ORIGINS` with this value (no trailing slashes):
   `https://www.lunarion31.dev,https://lunarion31.dev,http://127.0.0.1:4174`
   Include any additional Vercel or custom domains from which you serve the site. Remove localhost after testing if desired.
5. Create a Last.fm API key at https://www.last.fm/api/account/create and add it to the Worker as a **secret** named `LASTFM_API_KEY`. The username LunaClient is already configured. Never put the key in the website or Git repository.
6. Deploy the Worker changes. Paste its `https://lunarion-widgets.…workers.dev` origin into `widget-config.js`.
7. Preview locally, then publish the website through the Vercel project connected to this repository.

The existing D1 binding and deployed origin list are recorded in `worker/wrangler.jsonc`. For CLI updates, run `npx wrangler deploy --config worker/wrangler.jsonc --keep-vars`; this keeps dashboard variables and secrets in place.

## Behavior

The browser creates a fresh random UUID in memory for each page load and sends it to the Worker. The existing `visitors` table assigns one number per token, so every refresh or new page load now counts as a visit. The same in-memory token can be reused for retries without counting that load twice. Browser storage is not required, and no third-party cookies or stored IP addresses are involved. This counts page visits, including repeat visitors and bots, rather than unique people.

The count continues from the existing database; earlier numbers were assigned to browser identities. No database migration or Worker redeployment is needed for this change. The counter shows the total when this page load was registered; it does not poll or increment while the page sits open.

The Worker allows browser requests only from configured origins. This is a CORS boundary, not authentication. Use a separate database for preview if you do not want testing counted in production.

Music refreshes once a minute while visible. Missing config or API failures show a profile link and counter dashes rather than fake data. The local static preview works with a deployed Worker once its URL is configured.

Cloudflare documentation:
- https://developers.cloudflare.com/workers/wrangler/configuration/
- https://developers.cloudflare.com/d1/get-started/

## Detailed Last.fm panel

The sidebar uses `/api/listening` for the latest track and `/api/music-stats` for total scrobbles, registration year, and the top artist and track over the last seven days. Update the deployed Worker with `worker/index.mjs` to enable the stats endpoint; the existing `LASTFM_API_KEY`, `VISITORS` binding, and origin settings stay in place. No new secret or database migration is needed. Stats are cached for five minutes; now-playing refreshes every minute. If stats fail, the latest-track panel continues working independently.

## Cider publisher (optional replacement for Last.fm)

See `cider-plugin/README.md` for the built plugin, publishing key, two-table music migration, and installation steps. The Worker serves Cider metadata and locally collected play counts when `MUSIC_SOURCE=cider`; otherwise it keeps using Last.fm. Cider must be running with sharing enabled for live playback. This does not import Last.fm history. The write-only publishing secret stays in Cider and the Worker, never the public site.

## Guestbook

The guestbook in the bottom row reads and writes through `/api/guestbook` on the same Worker and `VISITORS` database.

1. In the D1 Console, run the SQL from `migrations/0003-guestbook.sql` (or `npx wrangler d1 execute lunarion-visitors --remote --config worker/wrangler.jsonc --file migrations/0003-guestbook.sql`).
2. Add a Worker **secret** named `GUESTBOOK_KEY`: a random string of at least 32 characters, for example from `openssl rand -hex 32`. Until it is set, visitors can read the book but the form stays hidden.
3. Deploy the Worker (`npx wrangler deploy --config worker/wrangler.jsonc --keep-vars`).

Signatures appear immediately. Names are capped at 32 characters and messages at 280; links are refused; a hidden field catches simple bots; each visitor gets three signatures per ten minutes, and the whole book takes at most 40 an hour. No IP addresses are stored: rate limiting uses an HMAC of the address keyed with `GUESTBOOK_KEY` that changes every day.

To hide an entry (use its `id` from `/api/guestbook`), or restore it with `"hidden": false`:

```sh
curl -X POST https://lunarion-widgets.theturtleinwater.workers.dev/api/guestbook/moderate \
  -H "Authorization: Bearer $GUESTBOOK_KEY" -H "Content-Type: application/json" -d '{"id": 12}'
```

For local testing, `.claude/launch.json` has a `worker-local` entry that runs the Worker against a local copy of D1 with a throwaway key. Apply the migration locally first with `--local` instead of `--remote`.
