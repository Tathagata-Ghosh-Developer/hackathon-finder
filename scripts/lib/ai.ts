// Nightly AI enrichment through OpenRouter's free models.
// For each new or changed listing it writes a plain summary, preparation tips grounded in the listing,
// scam flags, and a second opinion on audience, level and domains. Results are cached on the record by a
// content hash, so only new or edited listings cost a request. Skipped when OPENROUTER_API_KEY is unset.
import { createHash } from 'node:crypto';
import { AUDIENCES, DOMAINS, TIERS, type AiNotes, type Audience, type Domain, type Hackathon, type Tier } from '../../shared/types.ts';
import { sleep } from './http.ts';
import { fullText } from './normalize.ts';

/** Bump when the prompt or output shape changes, so cached notes are rewritten. */
const PROMPT_VERSION = 2;

const API = 'https://openrouter.ai/api/v1';
const BATCH = 4;
/** Free accounts get 50 requests a day (1,000 after a one-time $10 credit); stay under the smaller cap by default. */
// Four listings a request keeps answers short enough that reasoning models do not run out of tokens mid-JSON.
const MAX_REQUESTS = Number(process.env.AI_MAX_REQUESTS ?? 45);
// A slow or hanging free model must not run the nightly job past its time limit (which cancels the whole deploy):
// the AI step stops after this long, and one request waits at most REQUEST_MS. Unfinished listings keep their older
// notes and are picked up by the next run.
const BUDGET_MS = Number(process.env.AI_BUDGET_MS ?? 10 * 60_000);
const REQUEST_MS = 90_000;
/** Free models allow 20 requests a minute. */
const GAP_MS = 3_500;
const SITE = 'https://tathagata-ghosh-developer.github.io/hackathon-finder/';

interface ModelInfo {
  id: string;
  context_length?: number;
  supported_parameters?: string[];
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
}

const SMALL_OR_NOT_CHAT = /(1\.7b|nano|lightning|toolcall|lyria|clip|embed|whisper|tts|image)/i;

/** Free text models, best first: strict JSON output, then JSON mode, then the rest; larger context first. */
export async function freeModels(key: string): Promise<{ id: string; schema: boolean }[]> {
  const res = await fetch(`${API}/models`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`openrouter models: HTTP ${res.status}`);
  const { data } = (await res.json()) as { data: ModelInfo[] };
  const rank = (m: ModelInfo) =>
    m.supported_parameters?.includes('structured_outputs') ? 2 : m.supported_parameters?.includes('response_format') ? 1 : 0;
  return data
    .filter((m) => (m.id.endsWith(':free') || m.id === 'openrouter/free') && !SMALL_OR_NOT_CHAT.test(m.id))
    .filter((m) => (m.architecture?.output_modalities ?? ['text']).includes('text') && (m.architecture?.input_modalities ?? ['text']).includes('text'))
    .sort((a, b) => rank(b) - rank(a) || (b.context_length ?? 0) - (a.context_length ?? 0))
    .slice(0, 6)
    .map((m) => ({ id: m.id, schema: rank(m) === 2 }));
}

/** What the model sees for one listing. Hashing the same fields tells us when a listing changed. */
function digest(h: Hackathon) {
  return {
    id: h.id,
    title: h.title,
    organizer: h.organizer ?? '',
    description: (fullText.get(h) ?? h.description ?? '').slice(0, 1_500),
    registration: { opens: h.dates.registrationStart?.slice(0, 10), closes: h.dates.registrationEnd?.slice(0, 10) },
    event: { starts: h.dates.start?.slice(0, 10), ends: h.dates.end?.slice(0, 10) },
    eligibility: h.eligibility ?? '',
    prize: h.prize.text ?? '',
    mode: h.mode,
    location: h.location?.text ?? h.location?.country ?? '',
    tags: h.tags.slice(0, 8),
    fee: h.fee,
    source: h.source,
    // Facts about earlier editions, collected from Devpost; the model may cite only these.
    past: (h.past?.editions ?? []).map((e) => ({
      edition: e.title,
      projects: e.projects,
      registrations: e.registrations,
      prize: e.prize,
      winners: e.winners.slice(0, 4).map((w) => ({ name: w.name, built: w.tagline, awards: w.awards.slice(0, 2), tech: w.tech.slice(0, 8) })),
    })),
  };
}

const hashOf = (h: Hackathon) => createHash('sha1').update(`v${PROMPT_VERSION}` + JSON.stringify(digest(h))).digest('hex').slice(0, 16);

const SYSTEM = `You label hackathon listings for students and early-career developers.
Use only facts in each listing. Never invent dates, prizes, organisers, past winners or details of earlier editions.
For every listing return:
- summary: one or two plain sentences, at most 220 characters, saying what participants build and for whom. No hype words.
- audience: who may enter, from: ${AUDIENCES.join(', ')}. Use "open" when the listing sets no restriction. Empty array if unclear.
- tier: one of ${TIERS.join(', ')}. beginner = first-timers welcome; intermediate = needs a working prototype; advanced = large prizes or expert problems; specialised = needs domain expertise (security, hardware, space, quantum, finance and similar).
- domains: up to three from: ${DOMAINS.join(', ')}.
- tips: two or three short, practical preparation steps, each under 160 characters. When a listing has a "past" array, base at least one tip on it: name a winning project, what it built, or tools the winners used, and the edition. Use only facts in "past"; never add details about earlier editions from memory. Otherwise ground the tips in this listing's themes, rules or judging. If there is too little to go on, return an empty array.
- flags: warning signs only when the text shows them: "pay-to-enter", "guaranteed-job-claim", "no-organiser", "contact-off-platform", "unclear-prize". Otherwise an empty array.
- rounds: the stages between registration and the end, in order, e.g. "Idea submission", "Online prototype round", "Grand finale". Each has a short name (under 40 characters) and start and end dates as YYYY-MM-DD only when the text states them; leave dates empty otherwise. Do not list registration itself. Empty array when the text names no stages.
Reply with JSON only: {"items":[{"id","summary","audience","tier","domains","tips","flags","rounds"}]} with one item per listing, same ids.`;

const SCHEMA = {
  name: 'hackathon_labels',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'summary', 'audience', 'tier', 'domains', 'tips', 'flags', 'rounds'],
          properties: {
            id: { type: 'string' },
            summary: { type: 'string' },
            audience: { type: 'array', items: { type: 'string', enum: [...AUDIENCES] } },
            tier: { type: 'string', enum: [...TIERS] },
            domains: { type: 'array', items: { type: 'string', enum: [...DOMAINS] } },
            tips: { type: 'array', items: { type: 'string' } },
            flags: { type: 'array', items: { type: 'string' } },
            rounds: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'start', 'end'],
                properties: { name: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' } },
              },
            },
          },
        },
      },
    },
  },
};

const FLAGS = new Set(['pay-to-enter', 'guaranteed-job-claim', 'no-organiser', 'contact-off-platform', 'unclear-prize']);
const clean = (s: unknown, max: number) =>
  typeof s === 'string' ? s.replace(/\s+/g, ' ').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '';

/** Validates one model answer against the enums; anything off-list is dropped rather than trusted. */
function sanitize(raw: Record<string, unknown>, model: string, hash: string): AiNotes | null {
  const summary = clean(raw.summary, 240);
  if (!summary) return null;
  const pick = <T extends string>(v: unknown, allowed: readonly T[], max: number) =>
    Array.isArray(v) ? [...new Set(v.filter((x): x is T => allowed.includes(x as T)))].slice(0, max) : [];
  const tier = TIERS.includes(raw.tier as Tier) ? (raw.tier as Tier) : undefined;
  return {
    summary,
    audience: pick<Audience>(raw.audience, AUDIENCES, 6),
    tier,
    domains: pick<Domain>(raw.domains, DOMAINS, 3),
    tips: Array.isArray(raw.tips) ? raw.tips.map((t) => clean(t, 180)).filter(Boolean).slice(0, 3) : [],
    flags: Array.isArray(raw.flags) ? raw.flags.filter((f): f is string => typeof f === 'string' && FLAGS.has(f)).slice(0, 5) : [],
    rounds: Array.isArray(raw.rounds)
      ? raw.rounds
          .map((r) => {
            const o = (r ?? {}) as Record<string, unknown>;
            const day = (v: unknown) => (typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
            return { name: clean(o.name, 40), start: day(o.start), end: day(o.end) };
          })
          .filter((r) => r.name && !/^registration/i.test(r.name))
          .slice(0, 5)
      : [],
    model,
    hash,
    at: new Date().toISOString(),
  };
}

function parseJson(text: string): { items?: Record<string, unknown>[] } {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  return JSON.parse(start >= 0 ? text.slice(start, end + 1) : text);
}

export async function ask(key: string, model: { id: string; schema: boolean }, batch: Hackathon[], timeoutMs = REQUEST_MS): Promise<Map<string, AiNotes>> {
  const res = await fetch(`${API}/chat/completions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      'http-referer': SITE,
      'x-title': 'Hackathon Finder',
    },
    body: JSON.stringify({
      model: model.id,
      temperature: 0.2,
      max_tokens: 6_000,
      // Reasoning models spend output tokens on thinking; keep it short so the JSON answer fits.
      reasoning: { effort: 'low', exclude: true },
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: JSON.stringify(batch.map(digest)) },
      ],
      ...(model.schema ? { response_format: { type: 'json_schema', json_schema: SCHEMA } } : {}),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw Object.assign(new Error(`${model.id}: HTTP ${res.status}`), { status: res.status });
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; model?: string };
  const text = body.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new Error(`${model.id}: empty answer`);
  const parsed = parseJson(text);
  const byId = new Map(batch.map((h) => [h.id, h]));
  const out = new Map<string, AiNotes>();
  for (const raw of parsed.items ?? []) {
    const h = byId.get(String(raw.id));
    if (!h) continue;
    const notes = sanitize(raw, body.model ?? model.id, hashOf(h));
    if (notes) out.set(h.id, notes);
  }
  return out;
}

export interface EnrichReport {
  enabled: boolean;
  reused: number;
  fresh: number;
  pending: number;
  requests: number;
  models: string[];
  error?: string;
  /** Why requests failed, for the workflow log. */
  failures: string[];
}

/** Attaches AI notes to every listing: reused when the listing is unchanged, fetched when new, within the daily budget. */
export async function enrich(items: Hackathon[], previous: Map<string, Hackathon>): Promise<EnrichReport> {
  const key = process.env.OPENROUTER_API_KEY;
  const report: EnrichReport = { enabled: Boolean(key), reused: 0, fresh: 0, pending: 0, requests: 0, models: [], failures: [] };

  const todo: Hackathon[] = [];
  for (const h of items) {
    const prev = previous.get(h.id)?.ai;
    if (prev && prev.hash === hashOf(h)) {
      h.ai = prev;
      report.reused++;
    } else {
      if (prev) h.ai = prev; // keep the older notes visible until fresh ones arrive
      todo.push(h);
    }
  }
  if (!key) {
    report.pending = todo.length;
    return report;
  }

  // Soonest deadlines first, so the listings people need today get notes first when the budget runs out.
  todo.sort((a, b) => Date.parse(a.dates.registrationEnd ?? a.dates.end ?? '9999') - Date.parse(b.dates.registrationEnd ?? b.dates.end ?? '9999'));

  let models: { id: string; schema: boolean }[];
  try {
    models = await freeModels(key);
  } catch (e) {
    report.error = (e as Error).message;
    report.pending = todo.length;
    return report;
  }
  if (!models.length) {
    report.error = 'no free text models available';
    report.pending = todo.length;
    return report;
  }

  let m = 0;
  const started = Date.now();
  for (let i = 0; i < todo.length && report.requests < MAX_REQUESTS; ) {
    const left = BUDGET_MS - (Date.now() - started);
    if (left < 15_000) {
      report.error = 'time budget reached; the rest waits for the next run';
      break;
    }
    const batch = todo.slice(i, i + BATCH);
    try {
      report.requests++;
      const notes = await ask(key, models[m], batch, Math.min(REQUEST_MS, left));
      for (const h of batch) {
        const n = notes.get(h.id);
        if (n) {
          h.ai = n;
          report.fresh++;
        }
      }
      if (!report.models.includes(models[m].id)) report.models.push(models[m].id);
      i += BATCH;
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (report.failures.length < 8) report.failures.push(`${models[m].id}: ${(e as Error).message.slice(0, 120)}`);
      // 429 on a free model can mean the daily cap for the whole account: stop rather than burn the rest.
      if (status === 429 && m === models.length - 1) {
        report.error = 'rate limited on every free model; the rest waits for the next run';
        break;
      }
      m = (m + 1) % models.length; // try the next model on this same batch
      if (m === 0) {
        report.error = (e as Error).message;
        i += BATCH; // every model failed this batch: skip it tonight
      }
    }
    await sleep(GAP_MS);
  }
  report.pending = todo.length - report.fresh;
  return report;
}
