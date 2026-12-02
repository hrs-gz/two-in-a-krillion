// Two in a Krillion matching server (Cloudflare Worker + KV).
// One KV key per player per dive: d:<date>:<clientId>, with the whole entry in
// key metadata so a join costs one read, a metadata-only prefix list, and a
// write only when the entry changed.
//   metadata = { s: (string|null)[7] answer hashes, m: minShared, n: name, c: contact }

const TTL_SECONDS = 3 * 24 * 60 * 60;
const SLOT_COUNT = 7;
const SELECTIVITY = [5, 6, 7];
const MAX_MATCHES = 50;
const MAX_LIST_PAGES = 20; // 1,000 keys per page
const MAX_DATE_SKEW_MS = 2 * 24 * 60 * 60 * 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });

const stripControl = (s) => s.replace(/[\u0000-\u001f\u007f]/g, '').trim();

const isSlot = (s) => s === null || (typeof s === 'string' && /^[0-9a-f]{12}$/.test(s));

/** @returns {string|null} error message, or null when the body is valid */
function validate(b) {
  if (!b || typeof b !== 'object') return 'body must be a JSON object';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date ?? '')) return 'bad date';
  const skew = Math.abs(Date.parse(`${b.date}T12:00:00Z`) - Date.now());
  if (!(skew <= MAX_DATE_SKEW_MS)) return 'date out of range';
  if (!Array.isArray(b.slots) || b.slots.length !== SLOT_COUNT || !b.slots.every(isSlot)) return 'bad slots';
  if (!SELECTIVITY.includes(b.minShared)) return 'bad minShared';
  if (!/^[0-9a-f-]{36}$/.test(b.id ?? '')) return 'bad id';
  if (typeof b.name !== 'string' || !stripControl(b.name) || b.name.length > 32) return 'bad name';
  if (typeof b.contact !== 'string' || b.contact.length > 64) return 'bad contact';
  return null;
}

/** Number of prompts where both players gave the same accepted answer. */
const sharedCount = (a, b) => a.reduce((n, slot, i) => n + (slot !== null && slot === b[i]), 0);

const sameEntry = (a, b) =>
  !!a && a.m === b.m && a.n === b.n && a.c === b.c && a.s.length === b.s.length && a.s.every((slot, i) => slot === b.s[i]);

/** One-way label for another player on one dive; cannot be turned back into their client id. */
async function opaqueKey(date, clientId) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`match-key:v1\n${date}\n${clientId}`));
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    const { pathname } = new URL(request.url);
    if (request.method !== 'POST' || pathname !== '/v1/join') return json({ error: 'not found' }, 404);

    // Per-IP limit (see [[ratelimits]] in wrangler.toml), checked before any KV work.
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const { success } = await env.JOIN_LIMITER.limit({ key: ip });
    if (!success) {
      const res = json({ error: 'rate limited' }, 429);
      res.headers.set('Retry-After', '60');
      return res;
    }

    const body = await request.json().catch(() => null);
    const error = validate(body);
    if (error) return json({ error }, 400);

    const prefix = `d:${body.date}:`;
    const ownKey = prefix + body.id;
    const entry = { s: body.slots, m: body.minShared, n: stripControl(body.name), c: stripControl(body.contact) };

    // Clients poll, so only write when something changed (KV writes are the scarce quota).
    const { metadata: stored } = await env.BUCKETS.getWithMetadata(ownKey);
    if (!sameEntry(stored, entry)) {
      await env.BUCKETS.put(ownKey, '1', { expirationTtl: TTL_SECONDS, metadata: entry });
    }

    const matches = [];
    let cursor;
    for (let page = 0; page < MAX_LIST_PAGES; page++) {
      const list = await env.BUCKETS.list({ prefix, cursor });
      for (const { name, metadata: other } of list.keys) {
        if (name === ownKey || !other) continue;
        const shared = sharedCount(body.slots, other.s);
        // Mutual: the overlap must satisfy both players' selectivity.
        if (shared >= Math.max(body.minShared, other.m)) {
          matches.push({ name: other.n, contact: other.c, shared, id: name.slice(prefix.length) });
        }
      }
      if (list.list_complete) break;
      cursor = list.cursor;
    }
    matches.sort((a, b) => b.shared - a.shared);

    // Client ids are write secrets and answer hashes stay server-side; neither is returned.
    // Each match carries an opaque key instead, stable for the dive, so clients can
    // tell a new match from one they have already shown.
    const top = await Promise.all(matches.slice(0, MAX_MATCHES).map(async ({ id, ...match }) => ({
      ...match,
      key: await opaqueKey(body.date, id),
    })));
    return json({ matches: top });
  },
};
