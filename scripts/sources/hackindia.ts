import * as cheerio from 'cheerio';
import type { CollectedItem, Kind } from '../../shared/types.ts';
import { fetchText, stripHtml, absUrl, sleep, toIso } from '../lib/http.ts';

const BASE = 'https://hackindia.org';
const LIST_URL = `${BASE}/hackathons`;
const MAX_DETAILS = 40;

interface HiEvent {
  id: number;
  title: string;
  slug?: string;
  description?: string;
  start_date?: string;
  end_date?: string;
  location?: string;
  venue_details?: string | null;
  team_size_min?: number | null;
  team_size_max?: number | null;
  current_participants?: number | null;
  prize_pool?: string | null;
  registration_fee?: string | number | null;
  tracks?: string[] | null;
  image_url?: string | null;
  banner_url?: string | null;
  registration_start_date?: string | null;
  registration_end_date?: string | null;
  event_type?: string;
  is_online?: boolean | number;
  is_cancelled?: boolean | number;
  is_draft?: boolean | number;
  status?: string;
  rules?: { heading?: string; body?: string }[];
  track_prizes?: unknown[];
}

const KINDS: Record<string, Kind> = {
  hackathon: 'hackathon',
  ideathon: 'ideathon',
  buildathon: 'buildathon',
  ctf: 'ctf',
};

// Pages are rendered on request and sometimes take 30 s or more.
const DETAIL_BUDGET_MS = 150_000;

let lastHit = 0;
async function get(url: string, timeoutMs: number, retries: number): Promise<string> {
  const wait = lastHit + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit = Date.now();
  return fetchText(url, { headers: { accept: 'text/html' }, timeoutMs, retries });
}

/** Joins the React Server Component chunks that Next.js inlines into the page. */
function rscPayload(html: string): string {
  let out = '';
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    try {
      out += JSON.parse(`"${m[1]}"`);
    } catch {
      // skip a chunk that does not decode
    }
  }
  return out;
}

/** Returns the JSON value (object or array) that starts at `start`, honouring strings. */
function jsonAt(text: string, start: number): unknown {
  const open = text[start];
  const close = open === '[' ? ']' : '}';
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error('unterminated JSON');
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Prize amount when the text holds exactly one clear figure, e.g. "₹60K" or "Rs. 1,40,000". */
function parsePrize(text: string): Pick<CollectedItem, 'prizeAmount' | 'prizeCurrency'> {
  const cur = /₹|\brs\.?|\binr\b/i.test(text) ? 'INR' : /\$|\busd\b/i.test(text) ? 'USD' : undefined;
  const nums = text.match(/\d[\d,]*(?:\.\d+)?\s*(?:k\b|lakhs?\b|lacs?\b|l\b)?/gi) ?? [];
  if (!cur || nums.length !== 1 || /token|credit|reward/i.test(text)) return {};
  const m = nums[0].match(/(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|l)?/i)!;
  let n = Number(m[1].replace(/,/g, ''));
  const unit = m[2]?.toLowerCase();
  if (unit === 'k') n *= 1_000;
  else if (unit) n *= 100_000;
  return Number.isFinite(n) && n > 0 ? { prizeAmount: n, prizeCurrency: cur } : {};
}

function trackPrizeText(list: unknown[] | undefined): string | undefined {
  if (!list?.length) return undefined;
  const parts = list
    .map((p) => {
      if (typeof p === 'string') return p.trim();
      if (p && typeof p === 'object') {
        const o = p as Record<string, unknown>;
        const label = [o.label, o.track, o.title, o.name].find((v) => typeof v === 'string' && v.trim()) as
          | string
          | undefined;
        const value = [o.prize, o.amount, o.reward, o.description].find(
          (v) => (typeof v === 'string' && v.trim()) || typeof v === 'number',
        );
        if (value === undefined) return label?.trim();
        return label ? `${label.trim()}: ${value}` : String(value);
      }
      return undefined;
    })
    .filter((s): s is string => !!s);
  return parts.length ? stripHtml(parts.join('; ')) : undefined;
}

interface Detail {
  event?: HiEvent;
  description?: string;
  organizer?: string;
}

async function detail(url: string, slug: string): Promise<Detail> {
  const html = await get(url, 45_000, 0);
  const out: Detail = {};
  const $ = cheerio.load(html);
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const j = JSON.parse($(el).text()) as { '@type'?: string; description?: string; organizer?: { name?: string } };
      if (j['@type'] === 'Event') {
        out.description = stripHtml(j.description) || undefined;
        out.organizer = j.organizer?.name?.trim() || undefined;
      }
    } catch {
      // ignore malformed blocks
    }
  });
  const rsc = rscPayload(html);
  const at = rsc.indexOf(`"slug":${JSON.stringify(slug)}`);
  if (at > 0) {
    const start = rsc.lastIndexOf('{"id":', at);
    if (start >= 0) {
      try {
        out.event = jsonAt(rsc, start) as HiEvent;
      } catch {
        // detail data is optional
      }
    }
  }
  return out;
}

export async function collect(): Promise<CollectedItem[]> {
  const html = await get(LIST_URL, 60_000, 2);
  const rsc = rscPayload(html);
  const key = '"initialEvents":';
  const at = rsc.indexOf(key);
  if (at < 0) throw new Error('hackindia: event data not found in /hackathons page');
  const events = jsonAt(rsc, at + key.length) as HiEvent[];
  if (!Array.isArray(events)) throw new Error('hackindia: initialEvents is not a list');

  // Cards carry the public link (/<year>/<slug>); the data blob does not.
  const $ = cheerio.load(html);
  const links = new Map<string, string>();
  $('a[href^="/20"]').each((_, el) => {
    const href = $(el).attr('href');
    const title = $(el).text().trim();
    if (href && title && /^\/\d{4}\/[^/]+$/.test(href)) links.set(norm(title), href);
  });

  const now = Date.now();
  const items: CollectedItem[] = [];
  let details = 0;
  const detailDeadline = Date.now() + DETAIL_BUDGET_MS;
  for (const e of events) {
    const kind = KINDS[(e.event_type ?? '').toLowerCase()];
    if (!kind || !e.title || e.is_cancelled || e.is_draft) continue;
    if (/completed|cancel|ended|closed_event/i.test(e.status ?? '')) continue;
    const end = toIso(e.end_date);
    if (!end || Date.parse(end) < now) continue;

    const href = links.get(norm(e.title));
    const url = href ? absUrl(href, BASE)! : LIST_URL;
    const slug = href?.split('/').pop();

    let d: Detail = {};
    // Detail pages add description, organiser, eligibility and track prizes; the listing data stands alone.
    if (slug && details < MAX_DETAILS && Date.now() < detailDeadline) {
      details++;
      d = await detail(url, slug).catch(() => ({}));
    }
    const ev: HiEvent = { ...e, ...(d.event ?? {}) };

    const online = ev.is_online === true || ev.is_online === 1;
    const loc = ev.location?.trim();
    const isVirtualLoc = !loc || /^(online|virtual|remote)$/i.test(loc);
    const fee = ev.registration_fee === null || ev.registration_fee === undefined ? undefined : Number(ev.registration_fee);
    const eligibility = ev.rules?.find((r) => /eligib/i.test(r.heading ?? ''))?.body;
    const prizeText = (e.prize_pool ?? ev.prize_pool)?.trim() || trackPrizeText(ev.track_prizes);
    const start = toIso(ev.start_date);

    const item: CollectedItem = {
      sourceId: slug ?? String(e.id),
      title: e.title.trim(),
      url,
      organizer: d.organizer,
      description: d.description || stripHtml(e.description) || undefined,
      image: absUrl(ev.banner_url ?? ev.image_url, BASE),
      mode: online ? 'online' : 'offline',
      locationText: !online && !isVirtualLoc ? loc : undefined,
      // HackIndia runs its in-person events in India.
      country: online ? undefined : 'India',
      registrationStart: toIso(ev.registration_start_date),
      registrationEnd: toIso(ev.registration_end_date),
      start: start && Date.parse(start) <= Date.parse(end) ? start : undefined,
      end,
      prizeText,
      ...(prizeText ? parsePrize(prizeText) : {}),
      tags: ev.tracks?.length ? ev.tracks.map((t) => t.trim()).filter(Boolean) : undefined,
      eligibilityText: eligibility ? stripHtml(eligibility) : undefined,
      teamMin: ev.team_size_min ?? undefined,
      teamMax: ev.team_size_max ?? undefined,
      fee: fee === undefined || Number.isNaN(fee) ? undefined : fee > 0 ? 'paid' : 'free',
      participants: e.current_participants ?? undefined,
      kind,
    };
    items.push(item);
  }
  return items;
}
