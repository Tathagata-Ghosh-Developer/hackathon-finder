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

/** Comments with links or contact details are stored hidden: they are the usual vehicle for spam. */
function needsReview(comment: string): boolean {
  return /https?:\/\/|www\.|\.(com|in|io|xyz|ru)\b|@[a-z0-9-]+\.|\b\d{10}\b|telegram|whatsapp/i.test(comment);
}

function cleanComment(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_COMMENT);
  return text.length >= 3 ? text : null;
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
        `SELECT hackathon_id AS id, COUNT(*) AS n, ROUND(AVG(stars), 2) AS stars, ROUND(AVG(learn), 2) AS learn,
                SUM(verdict = 'legit') AS legit, SUM(verdict = 'suspicious') AS suspicious, SUM(took_part) AS took_part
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

      const ip = req.headers.get('cf-connecting-ip') ?? '';
      if (!(await turnstileOk(body.token, ip, env.TURNSTILE_SECRET))) return json({ error: 'human check failed, try again' }, 403, h);

      const voter = await hmac(env.VOTER_SALT, `client:${body.client}`);
      const net = await hmac(env.VOTER_SALT, `net:${ip}`);
      const recent = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM ratings
         WHERE hackathon_id = ?1 AND net = ?2 AND voter != ?3 AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')`,
      )
        .bind(id, net, voter)
        .first<{ n: number }>();
      if ((recent?.n ?? 0) >= PER_NETWORK_PER_DAY) return json({ error: 'too many ratings from this network today, try tomorrow' }, 429, h);

      const hidden = comment && needsReview(comment) ? 1 : 0;
      await env.DB.prepare(
        `INSERT INTO ratings (hackathon_id, voter, net, stars, learn, verdict, took_part, comment, hidden)
         VALUES (?1, ?2, ?9, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT (hackathon_id, voter) DO UPDATE SET
           net = excluded.net, stars = excluded.stars, learn = excluded.learn, verdict = excluded.verdict, took_part = excluded.took_part,
           comment = excluded.comment, hidden = excluded.hidden, created_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
      )
        .bind(id, voter, stars, learn, verdict, body.tookPart === true ? 1 : 0, comment, hidden, net)
        .run();
      return json({ ok: true, held: hidden === 1 }, 200, h);
    }

    return json({ error: 'not found' }, 404, h);
  },
} satisfies ExportedHandler<Env>;
