import { load } from 'cheerio';
import type { CollectedItem, Mode } from '../../shared/types.ts';
import { absUrl, fetchJson, fetchText, sleep, stripHtml, toIso } from '../lib/http.ts';

const API = 'https://devpost.com/api/hackathons';
const PER_PAGE = 40; // the API caps page size at 40
const MAX_PAGES = 60;
const MAX_ITEMS = 2000;
const DELAY_MS = 1100;
// Detail pages add description, exact deadline, register link and eligibility.
// They are fetched one by one, so cap the total time spent on them.
const DETAIL_BUDGET_MS = 300_000;

interface DevpostHackathon {
  id: number;
  title?: string;
  url?: string;
  thumbnail_url?: string | null;
  displayed_location?: { icon?: string; location?: string } | null;
  open_state?: string;
  submission_period_dates?: string | null;
  themes?: { id: number; name: string }[] | null;
  prize_amount?: string | null;
  prizes_counts?: { cash?: number; other?: number } | null;
  registrations_count?: number | null;
  organization_name?: string | null;
  invite_only?: boolean;
  eligibility_requirement_invite_only_description?: string | null;
}

interface DevpostPage {
  hackathons?: DevpostHackathon[];
  meta?: { total_count?: number; per_page?: number };
}

let lastRequest = 0;
async function polite(): Promise<void> {
  const wait = lastRequest + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthIndex = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase());
const pad = (n: number) => String(n).padStart(2, '0');

function ymd(y: number, m: number, d: number): string | undefined {
  const dt = new Date(Date.UTC(y, m, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m || dt.getUTCDate() !== d) return undefined;
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

/**
 * Parses Devpost's submission period text. Seen forms:
 * "Oct 27 - Dec 22, 2026", "Nov 11, 2026 - Jan 11, 2027", "Dec 01 - 31, 2026", "Dec 31, 2026".
 */
export function parseDateRange(text: string | null | undefined): { start?: string; end?: string } {
  if (!text) return {};
  const parts = text.replace(/\s+/g, ' ').trim().split(/ ?[-–—] ?(?=[A-Za-z]|\d)/);
  if (parts.length < 1 || parts.length > 2) return {};

  const s = parts[0].trim().match(/^([A-Za-z]{3,})\.? (\d{1,2})(?:, ?(\d{4}))?$/);
  if (!s) return {};
  const sMon = monthIndex(s[1]);
  const sDay = Number(s[2]);
  let sYear = s[3] ? Number(s[3]) : undefined;
  if (sMon < 0) return {};

  if (parts.length === 1) {
    if (sYear === undefined) return {};
    const d = ymd(sYear, sMon, sDay);
    return d ? { start: d, end: d } : {};
  }

  const e = parts[1].trim().match(/^(?:([A-Za-z]{3,})\.? )?(\d{1,2})(?:, ?(\d{4}))?$/);
  if (!e) return {};
  const eMon = e[1] ? monthIndex(e[1]) : sMon;
  const eDay = Number(e[2]);
  let eYear = e[3] ? Number(e[3]) : undefined;
  if (eMon < 0) return {};

  const wraps = sMon > eMon || (sMon === eMon && sDay > eDay);
  if (sYear === undefined && eYear !== undefined) sYear = wraps ? eYear - 1 : eYear;
  if (eYear === undefined && sYear !== undefined) eYear = wraps ? sYear + 1 : sYear;
  if (sYear === undefined || eYear === undefined) return {};

  const start = ymd(sYear, sMon, sDay);
  const end = ymd(eYear, eMon, eDay);
  if (!start || !end || end < start) return {};
  return { start, end };
}

const SYMBOLS: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', '₹': 'INR', '₩': 'KRW', '₦': 'NGN', '₱': 'PHP' };

function parsePrize(
  html: string | null | undefined,
  counts: DevpostHackathon['prizes_counts'],
): Pick<CollectedItem, 'prizeText' | 'prizeAmount' | 'prizeCurrency'> {
  const out: Pick<CollectedItem, 'prizeText' | 'prizeAmount' | 'prizeCurrency'> = {};
  const m = html?.match(/^([\s\S]*?)<span[^>]*data-currency-value[^>]*>\s*([\d,.]+)\s*<\/span>/);
  const amount = m ? Number(m[2].replace(/,/g, '')) : NaN;

  if (m && Number.isFinite(amount) && amount > 0) {
    const prefix = stripHtml(m[1]);
    const code = prefix.match(/[A-Z]{3}/)?.[0] ?? SYMBOLS[prefix.replace(/\s+/g, '')];
    const sep = /[A-Za-z]$/.test(prefix) ? ' ' : '';
    out.prizeText = `${prefix}${sep}${m[2]} in prizes`;
    out.prizeAmount = amount;
    if (code) out.prizeCurrency = code;
  } else if (counts?.other && counts.other > 0) {
    out.prizeText = `${counts.other} non-cash prize${counts.other > 1 ? 's' : ''}`;
  }
  return out;
}

const HYBRID_RE = /\s*(?:\+|&|\band\b)\s*online\b.*$/i;

function placeOf(loc: DevpostHackathon['displayed_location']): { mode?: Mode; locationText?: string } {
  const text = (loc?.location ?? '').replace(/\s+/g, ' ').trim();
  if (loc?.icon === 'globe' || /^online$/i.test(text)) return { mode: 'online' };
  if (!text && !loc?.icon) return {};
  if (HYBRID_RE.test(text)) {
    const venue = text.replace(HYBRID_RE, '').trim();
    return { mode: 'hybrid', locationText: venue || undefined };
  }
  if (!text || /^(tbd|tba)\.?$/i.test(text)) return { mode: 'offline' };
  return { mode: 'offline', locationText: text };
}

function toItem(h: DevpostHackathon): CollectedItem | undefined {
  const url = absUrl(h.url, 'https://devpost.com/');
  const title = h.title?.trim();
  if (!url || !title) return undefined;

  const { start, end } = parseDateRange(h.submission_period_dates);
  const tags = (h.themes ?? []).map((t) => t.name?.trim()).filter((t): t is string => !!t);
  const thumb = absUrl(h.thumbnail_url, 'https://devpost.com/');
  const place = placeOf(h.displayed_location);

  const item: CollectedItem = {
    sourceId: String(h.id),
    title,
    url,
    kind: 'hackathon',
    ...place,
    ...parsePrize(h.prize_amount, h.prizes_counts),
  };
  if (h.organization_name?.trim()) item.organizer = h.organization_name.trim();
  if (thumb && !/\/defaults\/|thumbnail-placeholder/.test(thumb)) item.image = thumb;
  if (start) item.start = start;
  if (end) item.end = end;
  if (tags.length) item.tags = tags;
  if (tags.some((t) => /^beginner friendly$/i.test(t))) item.levelHint = 'beginner';
  if (typeof h.registrations_count === 'number') item.participants = h.registrations_count;
  if (h.invite_only) {
    const note = h.eligibility_requirement_invite_only_description?.trim();
    if (!note || /^n\/?a$/i.test(note)) item.eligibilityText = 'Invite only';
    else item.eligibilityText = /^invite only/i.test(note) ? note : `Invite only: ${note}`;
  }
  return item;
}

async function enrich(item: CollectedItem): Promise<void> {
  await polite();
  const html = await fetchText(item.url, { retries: 1 });
  const $ = load(html);

  const desc = $('meta[name="description"]').attr('content') ?? $('meta[property="og:description"]').attr('content');
  const text = stripHtml(desc);
  if (text) item.description = text;

  const bar = $('#register-bar');
  const label = bar.find('[data-dates-text]').first().text().trim();
  const iso = toIso(bar.find('[data-iso-date]').first().attr('data-iso-date'));
  if (iso && /^deadline/i.test(label) && (!item.start || iso >= item.start)) item.end = iso;

  const reg = absUrl(bar.find('a.button[href*="/register"]').first().attr('href'), item.url);
  if (reg) item.registrationUrl = reg;

  // The invite-only note from the list API is repeated as the first rule on the page.
  const invite = item.eligibilityText?.toLowerCase();
  const inviteNote = invite?.replace(/^invite only:\s*/, '');
  const rules = $('#eligibility-list > li')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter((r) => r && !/^n\/?a$/i.test(r) && r.toLowerCase() !== invite && r.toLowerCase() !== inviteNote);
  if (rules.length) {
    const joined = rules.join('; ');
    item.eligibilityText = item.eligibilityText ? `${item.eligibilityText}; ${joined}` : joined;
  }

  for (const r of rules) {
    const team = r.match(/^team required:?\s*(\d+)\s*to\s*(\d+)\s*members?/i);
    if (team) {
      item.teamMin = Number(team[1]);
      item.teamMax = Number(team[2]);
    }
    if (/^high school students only$/i.test(r)) item.audienceHints = ['high-school'];
  }
}

export async function collect(): Promise<CollectedItem[]> {
  const raw: DevpostHackathon[] = [];
  const seen = new Set<number>();
  let total = Infinity;

  for (let page = 1; page <= MAX_PAGES && raw.length < Math.min(total, MAX_ITEMS); page++) {
    await polite();
    const url = `${API}?status[]=upcoming&status[]=open&page=${page}&per_page=${PER_PAGE}`;
    const data = await fetchJson<DevpostPage>(url);
    if (!Array.isArray(data.hackathons)) {
      if (page === 1) throw new Error('devpost: unexpected API shape (no hackathons array)');
      break;
    }
    if (typeof data.meta?.total_count === 'number') total = data.meta.total_count;
    let added = 0;
    for (const h of data.hackathons) {
      if (seen.has(h.id)) continue;
      seen.add(h.id);
      raw.push(h);
      added++;
    }
    if (!added) break;
  }

  const today = new Date().toISOString().slice(0, 10);
  const items: CollectedItem[] = [];
  for (const h of raw) {
    if (h.open_state && !['open', 'upcoming'].includes(h.open_state)) continue;
    const item = toItem(h);
    if (!item) continue;
    if (item.end && item.end.slice(0, 10) < today) continue;
    items.push(item);
  }
  if (raw.length && !items.length) throw new Error('devpost: listings returned but none parsed');

  const t0 = Date.now();
  for (const item of items) {
    if (Date.now() - t0 > DETAIL_BUDGET_MS) break;
    try {
      await enrich(item);
    } catch {
      // keep the listing data when a detail page fails
    }
  }

  const now = new Date().toISOString();
  return items.filter((i) => !i.end || i.end.length === 10 || i.end >= now);
}
