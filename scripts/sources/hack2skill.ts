import type { CollectedItem, Kind, Mode } from '../../shared/types.ts';
import { absUrl, fetchJson, sleep, stripHtml, toIso } from '../lib/http.ts';

const SITE = 'https://hack2skill.com/';
const API = 'https://hack2skill.com/api/v1';
const PAGE_SIZE = 50;
const MAX_PAGES = 10;
const DELAY_MS = 1100;
// Listings whose registration closed within this window may still be running.
const LOOKBACK_DAYS = 180;

interface ListRow {
  eventUrl?: string;
  link?: string;
  title?: string;
  thumbnail?: string;
  registrationStart?: string | null;
  registrationEnd?: string | null;
  submissionStart?: string | null;
  submissionEnd?: string | null;
  ticket?: string;
  mode?: string;
  participation?: string;
}

interface Card {
  title?: string;
  type?: string;
  description?: string;
  amount?: string | number | null;
  currency?: string;
  image?: string;
  start?: string | null;
  end?: string | null;
  isHidden?: boolean;
  eligibility?: string;
  prize?: string;
  content?: { value?: string; isHidden?: boolean; isDeleted?: boolean }[];
}

interface Section {
  type?: string;
  title?: string;
  isHidden?: boolean;
  category?: { type?: string; title?: string; isHidden?: boolean; data?: Card[] }[];
}

interface Tag<T> {
  value?: T;
  min?: number;
  max?: number;
  isHidden?: boolean;
}

interface Details {
  type?: string;
  status?: string;
  title?: string;
  logo?: string;
  registrationStart?: string | null;
  registrationEnd?: string | null;
  submissionStart?: string | null;
  submissionEnd?: string | null;
  tags?: {
    mode?: Tag<string>;
    ticket?: Tag<string>;
    teamSize?: Tag<never>;
    registrations?: Tag<number>;
    technology?: Tag<unknown[]>;
  };
  sections?: Section[];
}

// Event types on the platform that are not hackathon-style (bootcamps, talks, courses).
const SKIP_TYPES = new Set(['EVENT', 'WEBINAR', 'WORKSHOP', 'QUIZ', 'COURSE', 'BOOTCAMP']);

const MODE: Record<string, Mode> = { VIRTUAL: 'online', IN_PERSON: 'offline', HYBRID: 'hybrid' };

const NAMED: Record<string, string> = {
  ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…',
  bull: '•', middot: '·', rarr: '→', larr: '←', copy: '©', reg: '®', trade: '™', rupee: '₹',
  euro: '€', pound: '£', times: '×', deg: '°', laquo: '«', raquo: '»', eacute: 'é', aacute: 'á',
  iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', zwj: '\u200d', zwnj: '', shy: '',
};

function cleanText(html: string | null | undefined): string {
  return stripHtml(html)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .trim();
}

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

function sectionCards(d: Details, sectionType: string, categoryType?: string): Card[] {
  const out: Card[] = [];
  for (const s of d.sections ?? []) {
    if (s.type !== sectionType || s.isHidden) continue;
    for (const c of s.category ?? []) {
      if (c.isHidden || (categoryType && c.type !== categoryType)) continue;
      for (const card of c.data ?? []) if (!card.isHidden) out.push(card);
    }
  }
  return out;
}

function parseAmount(v: string | number | null | undefined): number | undefined {
  if (typeof v === 'number') return v > 0 ? v : undefined;
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[,\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s);
  return n > 0 ? n : undefined;
}

// Reads a headline like "₹ 1,00,000" or "INR 50,000". Anything ambiguous is left to the text.
function parseHeadline(text: string): { amount: number; currency: string } | undefined {
  const symbols = text.match(/₹|\$|€|£|\bINR\b|\bUSD\b|\bEUR\b|\bGBP\b/g) ?? [];
  const numbers = text.match(/\d[\d,]*(\.\d+)?/g) ?? [];
  if (new Set(symbols).size !== 1 || numbers.length !== 1) return undefined;
  if (/\d\s*(k|l|lakh|lac|cr|crore|m|mn|million)\b/i.test(text)) return undefined;
  const symbol = symbols[0] ?? '';
  const currency = ({ '₹': 'INR', $: 'USD', '€': 'EUR', '£': 'GBP' } as Record<string, string>)[symbol] ?? symbol;
  const amount = parseAmount(numbers[0]);
  return amount ? { amount, currency } : undefined;
}

function prizeInfo(d: Details, headline: string) {
  const totals = new Map<string, number>();
  const parts: string[] = [];
  for (const card of sectionCards(d, 'PRIZES')) {
    const title = cleanText(card.title);
    const amount = parseAmount(card.amount);
    const cur = card.currency && /^[A-Z]{3}$/.test(card.currency) ? card.currency : undefined;
    const desc = cleanText(card.description).slice(0, 300);
    const bits = [amount && cur ? `${cur} ${fmt(amount)}` : '', desc].filter(Boolean);
    if (title || bits.length) parts.push([title, bits.join(', ')].filter(Boolean).join(': '));
    if (amount && cur) totals.set(cur, (totals.get(cur) ?? 0) + amount);
  }
  let currency: string | undefined;
  let amount: number | undefined;
  for (const [cur, total] of totals) {
    if (amount === undefined || total > amount) {
      currency = cur;
      amount = total;
    }
  }
  if (amount === undefined && headline) {
    const parsed = parseHeadline(headline);
    if (parsed) ({ amount, currency } = parsed);
  }
  const text = [headline, parts.join('; ')].filter(Boolean).join(' | ').slice(0, 1500);
  return { amount, currency, text: text || undefined };
}

function timeline(d: Details) {
  let start: number | undefined;
  let end: number | undefined;
  for (const phase of sectionCards(d, 'TIMELINE')) {
    const s = phase.start ? Date.parse(phase.start) : NaN;
    const e = phase.end ? Date.parse(phase.end) : NaN;
    const isSignup = phase.type === 'REGISTRATION' || phase.type === 'TEAM_FORMATION';
    if (!isSignup && !Number.isNaN(s)) start = start === undefined ? s : Math.min(start, s);
    if (!Number.isNaN(e)) end = end === undefined ? e : Math.max(end, e);
  }
  return { start, end };
}

function kindFor(title: string): Kind {
  if (/\bctf\b|capture the flag/i.test(title)) return 'ctf';
  if (/ideathon/i.test(title)) return 'ideathon';
  if (/buildathon/i.test(title)) return 'buildathon';
  return 'hackathon';
}

function slugOf(row: ListRow): string | undefined {
  if (row.eventUrl && /^[\w-]+$/.test(row.eventUrl)) return row.eventUrl;
  const m = row.link?.match(/^https:\/\/(?:vision\.)?hack2skill\.com\/event\/([\w-]+)/);
  return m?.[1];
}

function toItem(slug: string, row: ListRow, d: Details): CollectedItem | undefined {
  const title = cleanText(d.title ?? row.title);
  if (!title) return undefined;
  const url = `${SITE}event/${slug}/`;

  const tags = d.tags ?? {};
  const modeKey = tags.mode?.value ?? row.mode ?? '';
  const ticket = (tags.ticket?.value ?? row.ticket ?? '').toUpperCase();
  const team = tags.teamSize && !tags.teamSize.isHidden ? tags.teamSize : undefined;

  const overview = sectionCards(d, 'OVERVIEW', 'ELIGIBILTY')[0];
  const eligibility = cleanText(overview?.eligibility);
  const headline = cleanText(overview?.prize);
  const prize = prizeInfo(d, headline);

  const about = sectionCards(d, 'ABOUT').map((c) => cleanText(c.description)).filter(Boolean).join(' ');
  const description = about.slice(0, 4000) || undefined;

  const tagSet = new Set<string>();
  if (!tags.technology?.isHidden) {
    for (const t of tags.technology?.value ?? []) if (typeof t === 'string' && t.trim()) tagSet.add(t.trim());
  }
  for (const card of sectionCards(d, 'OVERVIEW', 'HASHTAG')) {
    for (const c of card.content ?? []) {
      const v = c.value?.trim();
      if (v && !c.isHidden && !c.isDeleted) tagSet.add(v.replace(/^#/, ''));
    }
  }

  const banner = sectionCards(d, 'OVERVIEW', 'BANNER')[0]?.content?.find((c) => c.value && !c.isDeleted)?.value;
  const thumb = sectionCards(d, 'OVERVIEW', 'THUMBNAIL')[0]?.image;
  const image = absUrl(row.thumbnail, SITE) ?? absUrl(thumb, SITE) ?? absUrl(banner, SITE) ?? absUrl(d.logo, SITE);

  const tl = timeline(d);
  const subStart = toIso(d.submissionStart ?? row.submissionStart);
  const subEnd = toIso(d.submissionEnd ?? row.submissionEnd);
  const start = tl.start !== undefined ? new Date(tl.start).toISOString() : subStart;
  let end = tl.end !== undefined ? new Date(tl.end).toISOString() : subEnd;
  if (start && end && Date.parse(end) < Date.parse(start)) end = undefined;

  const registrations = tags.registrations;
  const item: CollectedItem = {
    sourceId: slug,
    title,
    url,
    description,
    image,
    mode: MODE[modeKey],
    registrationStart: toIso(d.registrationStart ?? row.registrationStart),
    registrationEnd: toIso(d.registrationEnd ?? row.registrationEnd),
    start,
    end,
    prizeText: prize.text,
    prizeAmount: prize.amount,
    prizeCurrency: prize.currency,
    tags: tagSet.size ? [...tagSet] : undefined,
    eligibilityText: eligibility || undefined,
    teamMin: typeof team?.min === 'number' && team.min > 0 ? team.min : undefined,
    teamMax: typeof team?.max === 'number' && team.max > 0 ? team.max : undefined,
    fee: ticket === 'FREE' ? 'free' : ticket === 'PAID' ? 'paid' : undefined,
    participants:
      registrations && !registrations.isHidden && typeof registrations.value === 'number' ? registrations.value : undefined,
    kind: kindFor(title),
  };
  for (const k of Object.keys(item) as (keyof CollectedItem)[]) {
    if (item[k] === undefined) delete item[k];
  }
  return item;
}

export async function collect(): Promise<CollectedItem[]> {
  const now = Date.now();
  const cutoff = now - LOOKBACK_DAYS * 86_400_000;
  const candidates = new Map<string, ListRow>();

  for (let page = 1; page <= MAX_PAGES; page++) {
    if (page > 1) await sleep(DELAY_MS);
    const url = `${API}/innovator/public/event/public-list?page=${page}&records=${PAGE_SIZE}&sortColumn=registrationEnd&sortOrder=desc`;
    const res = await fetchJson<{ success?: boolean; data?: ListRow[]; pages?: number }>(url, {
      headers: { referer: `${SITE}hackathons-listing` },
    });
    if (!Array.isArray(res.data)) throw new Error(`hack2skill: unexpected list shape on page ${page}`);
    let older = false;
    for (const row of res.data) {
      const regEnd = row.registrationEnd ? Date.parse(row.registrationEnd) : NaN;
      if (!Number.isNaN(regEnd) && regEnd < cutoff) {
        older = true;
        continue;
      }
      const slug = slugOf(row);
      if (slug && !candidates.has(slug)) candidates.set(slug, row);
    }
    if (older || res.data.length < PAGE_SIZE || page >= (res.pages ?? page)) break;
  }

  const out: CollectedItem[] = [];
  let first = true;
  for (const [slug, row] of candidates) {
    await sleep(first ? 0 : DELAY_MS);
    first = false;
    let details: Details | undefined;
    try {
      const res = await fetchJson<{ success?: boolean; data?: Details }>(`${API}/event/${slug}/event-details`, {
        headers: { referer: `${SITE}event/${slug}/` },
      });
      details = res.data;
    } catch (e) {
      console.warn(`hack2skill: details failed for ${slug}: ${(e as Error).message}`);
    }
    if (!details) continue;
    if (details.type && SKIP_TYPES.has(details.type.toUpperCase())) continue;
    if (details.status && details.status !== 'APPROVED') continue;

    const item = toItem(slug, row, details);
    if (!item) continue;
    const endsAt = item.end ?? item.registrationEnd;
    if (!endsAt || Date.parse(endsAt) < now) continue;
    out.push(item);
  }
  return out;
}
