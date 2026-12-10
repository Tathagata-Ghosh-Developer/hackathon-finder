// Ratings API for Hackathon Finder: anonymous star ratings, a "how much I learned" score,
// a legit / suspicious verdict and an optional comment per hackathon.
// Anonymous means no account: every write must pass a Cloudflare Turnstile check. A visitor is identified
// by an HMAC of a random ID their browser keeps, so students behind one campus or carrier IP count
// separately; an HMAC of the IP only caps how many ratings one network sends per hackathon per day.

export interface Env {
  DB: D1Database;
  TURNSTILE_SECRET: string;
  VOTER_SALT: string;
  ALLOWED_ORIGINS: string;
}

interface RateBody {
  id?: unknown;
  stars?: unknown;
  learn?: unknown;
  verdict?: unknown;
  tookPart?: unknown;
  comment?: unknown;
  token?: unknown;
  client?: unknown;
}

const ID_RE = /^[a-z0-9]+:[a-z0-9-]{1,80}$/;
const MAX_COMMENT = 500;
const CLIENT_RE = /^[a-f0-9-]{32,40}$/;
const PER_NETWORK_PER_DAY = 25;

function cors(origin: string | null, env: Env): Record<string, string> {
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  return origin && allowed.includes(origin)
    ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' }
    : {};
}

function json(body: unknown, status: number, headers: Record<string, string>, cache = 'no-store'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, ...headers },
  });
}

async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function turnstileOk(token: string, ip: string, secret: string): Promise<boolean> {
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  form.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const out = (await res.json()) as { success?: boolean };
  return out.success === true;
}

/** Ratings are unmoderated, so comments with links or contact details are refused outright: they carry spam and scams. */
function needsReview(comment: string): boolean {
  return /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|io|me|gg|ly|co|net|org|app|dev|link|xyz|ru|ai|tech|site|online)\b|[a-z0-9._%+-]+@[a-z0-9-]+\.|(\+?\d[\s-]?){10,}|telegram|whatsapp|discord\.gg|t\.me|wa\.me/i.test(comment);
}

function cleanComment(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_COMMENT);
  return text.length >= 3 ? text : null;
}

/** The network a request comes from: an IPv4 /24 or an IPv6 /64, so rotating addresses inside one block do not escape the cap. */
function networkOf(ip: string): string {
  if (ip.includes(':')) {
    const parts = ip.split(':');
    const full = ip.includes('::')
      ? [...parts.slice(0, parts.indexOf('')), ...Array(8 - parts.filter(Boolean).length).fill('0'), ...parts.slice(parts.lastIndexOf('') + 1)]
      : parts;
    return `v6:${full.slice(0, 4).join(':').toLowerCase()}`;
  }
  return `v4:${ip.split('.').slice(0, 3).join('.')}`;
}

const int15 = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get('origin');
    const h = cors(origin, env);

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });

    // Aggregates for every rated hackathon; the site reads this once per visit, the pipeline once a night.
    if (req.method === 'GET' && url.pathname === '/summary') {
      const { results } = await env.DB.prepare(
        // Verdicts count distinct networks, not rows: one network can never add more than one legit or suspicious vote.
      `SELECT hackathon_id AS id, COUNT(*) AS n, COUNT(DISTINCT net) AS nets, ROUND(AVG(stars), 2) AS stars, ROUND(AVG(learn), 2) AS learn,
                COUNT(DISTINCT CASE WHEN verdict = 'legit' THEN net END) AS legit,
                COUNT(DISTINCT CASE WHEN verdict = 'suspicious' THEN net END) AS suspicious,
                SUM(took_part) AS took_part,
                SUM(stars = 1) AS s1, SUM(stars = 2) AS s2, SUM(stars = 3) AS s3, SUM(stars = 4) AS s4, SUM(stars = 5) AS s5
         FROM ratings GROUP BY hackathon_id`,
      ).all();
      const out: Record<string, unknown> = {};
      for (const r of results as Record<string, number | string>[]) {
        const { id, ...rest } = r;
        out[id as string] = rest;
      }
      return json(out, 200, h, 'public, max-age=300');
    }

    if (req.method === 'GET' && url.pathname === '/feedback') {
      const id = url.searchParams.get('id') ?? '';
      if (!ID_RE.test(id)) return json({ error: 'bad id' }, 400, h);
      const { results } = await env.DB.prepare(
        `SELECT stars, learn, verdict, took_part AS tookPart, comment, created_at AS at
         FROM ratings WHERE hackathon_id = ?1 AND hidden = 0 AND comment IS NOT NULL
         ORDER BY created_at DESC LIMIT 20`,
      )
        .bind(id)
        .all();
      return json(results, 200, h, 'public, max-age=60');
    }

    if (req.method === 'POST' && url.pathname === '/rate') {
      if (!h['access-control-allow-origin']) return json({ error: 'origin not allowed' }, 403, h);
      let body: RateBody;
      try {
        body = (await req.json()) as RateBody;
      } catch {
        return json({ error: 'invalid JSON' }, 400, h);
      }
      const id = typeof body.id === 'string' ? body.id : '';
      const stars = int15(body.stars);
      const learn = int15(body.learn);
      const verdict = body.verdict === 'legit' || body.verdict === 'suspicious' ? body.verdict : null;
      const comment = cleanComment(body.comment);
      if (!ID_RE.test(id) || stars === null || learn === null) return json({ error: 'id, stars (1-5) and learn (1-5) are required' }, 400, h);
      if (typeof body.token !== 'string' || !body.token) return json({ error: 'missing human check' }, 400, h);
      if (typeof body.client !== 'string' || !CLIENT_RE.test(body.client)) return json({ error: 'missing browser id' }, 400, h);
      if (comment && needsReview(comment)) return json({ error: 'comments cannot contain links, phone numbers, emails or chat handles' }, 422, h);

      const ip = req.headers.get('cf-connecting-ip') ?? '';
      if (!(await turnstileOk(body.token, ip, env.TURNSTILE_SECRET))) return json({ error: 'human check failed, try again' }, 403, h);

      const voter = await hmac(env.VOTER_SALT, `client:${body.client}`);
      const net = await hmac(env.VOTER_SALT, `net:${networkOf(ip)}`);
      const hidden = 0;

      // The cap check and the write are one statement, so parallel requests cannot slip past the cap.
      // A browser that already rated may always update its own row.
      const result = await env.DB.prepare(
        `INSERT INTO ratings (hackathon_id, voter, net, stars, learn, verdict, took_part, comment, hidden)
         SELECT ?1, ?2, ?9, ?3, ?4, ?5, ?6, ?7, ?8
         WHERE EXISTS (SELECT 1 FROM ratings WHERE hackathon_id = ?1 AND voter = ?2)
            OR (SELECT COUNT(*) FROM ratings
                WHERE hackathon_id = ?1 AND net = ?9 AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')) < ?10
         ON CONFLICT (hackathon_id, voter) DO UPDATE SET
           net = excluded.net, stars = excluded.stars, learn = excluded.learn, verdict = excluded.verdict, took_part = excluded.took_part,
           comment = excluded.comment, hidden = excluded.hidden, created_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
      )
        .bind(id, voter, stars, learn, verdict, body.tookPart === true ? 1 : 0, comment, hidden, net, PER_NETWORK_PER_DAY)
        .run();
      if (result.meta.changes === 0) return json({ error: 'too many ratings from this network today, try tomorrow' }, 429, h);
      return json({ ok: true }, 200, h);
    }

    return json({ error: 'not found' }, 404, h);
  },
} satisfies ExportedHandler<Env>;
