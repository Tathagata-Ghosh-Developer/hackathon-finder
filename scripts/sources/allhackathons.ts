import * as cheerio from 'cheerio';
import { countries } from 'countries-list';
import type { CollectedItem, Kind, Mode } from '../../shared/types.ts';
import { absUrl, fetchText, sleep, stripHtml } from '../lib/http.ts';

// allhackathons.com is a server-rendered Django site: a paginated list with a
// status filter, plus one detail page per hackathon with organiser, prize and
// the organiser's own website.
const BASE = 'https://allhackathons.com/';
const STATUSES = ['open', 'upcoming'] as const;
const MAX_PAGES = 100;
const MAX_ITEMS = 2000;
const DELAY_MS = 1100;

interface ListCard {
  slug: string;
  title: string;
  url: string;
  image?: string;
  badge: string;
  start?: string;
  end?: string;
  summary?: string;
  themes: string[];
  place?: string;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** Django "N j, Y" dates such as "Jan. 29, 2027", "March 12, 2028", "Sept. 5, 2026". */
function parseDates(text: string): { start?: string; end?: string } {
  const found: string[] = [];
  for (const m of text.matchAll(/([A-Za-z]+)\.?\s+(\d{1,2}),\s*(\d{4})/g)) {
    const key = m[1].toLowerCase();
    const month = MONTHS[key] ?? MONTHS[key.slice(0, 3)];
    if (!month) continue;
    const day = Number(m[2]);
    if (day < 1 || day > 31) continue;
    found.push(`${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  return { start: found[0], end: found[1] ?? found[0] };
}

const COUNTRY_BY_NAME = new Map<string, string>();
for (const c of Object.values(countries)) COUNTRY_BY_NAME.set(c.name.toLowerCase(), c.name);
const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'United States',
  us: 'United States',
  'united states of america': 'United States',
  uk: 'United Kingdom',
  england: 'United Kingdom',
  uae: 'United Arab Emirates',
  'south korea': 'South Korea',
  'czech republic': 'Czechia',
  türkiye: 'Turkey',
};

function countryOf(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const t = text.trim().toLowerCase();
  return COUNTRY_BY_NAME.get(t) ?? COUNTRY_ALIASES[t];
}

function modeOf(badge: string): Mode | undefined {
  const b = badge.toLowerCase();
  if (b.includes('hybrid')) return 'hybrid';
  if (b.includes('online')) return 'online';
  if (b.includes('in-person') || b.includes('in person')) return 'offline';
  return undefined;
}

function kindOf(text: string): Kind {
  if (/\bideathon\b/i.test(text)) return 'ideathon';
  if (/\bctf\b|capture the flag/i.test(text)) return 'ctf';
  if (/\bbuildathon\b/i.test(text)) return 'buildathon';
  return 'hackathon';
}

const SYMBOLS: [string, string][] = [
  ['S$', 'SGD'], ['A$', 'AUD'], ['AU$', 'AUD'], ['C$', 'CAD'], ['CA$', 'CAD'], ['HK$', 'HKD'],
  ['NZ$', 'NZD'], ['R$', 'BRL'], ['US$', 'USD'], ['$', 'USD'], ['€', 'EUR'], ['£', 'GBP'], ['₹', 'INR'],
];
const CODES =
  'USD|EUR|GBP|INR|NPR|CHF|SGD|AUD|CAD|JPY|CNY|PKR|BDT|NGN|KES|ZAR|AED|MAD|THB|MYR|IDR|PHP|VND|TRY|PLN|SEK|NOK|DKK|BRL|MXN|XAF|XOF|EGP|LKR|HKD|NZD|KRW|TWD|UAH|RON|CZK|HUF|GHS|TND|DZD|SAR|QAR';

function toNumber(raw: string, unit?: string): number | undefined {
  // "10.000" style thousands separators
  const plain = /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, '') : raw.replace(/,/g, '');
  const n = Number(plain);
  if (!Number.isFinite(n)) return undefined;
  const u = (unit ?? '').toLowerCase();
  if (u === 'k') return n * 1_000;
  if (u.startsWith('lakh') || u.startsWith('lac')) return n * 100_000;
  if (u === 'm' || u.startsWith('million')) return n * 1_000_000;
  if (u.startsWith('crore') || u === 'cr') return n * 10_000_000;
  return n;
}

/** Amount and currency only when the prize text holds exactly one money value. */
function parsePrize(text: string): { amount?: number; currency?: string } {
  const NUM = String.raw`(\d[\d,]*(?:\.\d+)?)\s*(k|m|million|lakhs?|lacs?|crores?|cr)?\b`;
  const hits: { amount: number; currency: string }[] = [];
  const symRe = new RegExp(String.raw`(S\$|A\$|AU\$|C\$|CA\$|HK\$|NZ\$|R\$|US\$|\$|€|£|₹)\s?` + NUM, 'gi');
  for (const m of text.matchAll(symRe)) {
    const cur = SYMBOLS.find(([s]) => s.toLowerCase() === m[1].toLowerCase())?.[1];
    const amount = toNumber(m[2], m[3]);
    if (cur && amount !== undefined) hits.push({ amount, currency: cur });
  }
  const codeBefore = new RegExp(String.raw`\b(${CODES}|Rs\.?)\s?` + NUM, 'g');
  for (const m of text.matchAll(codeBefore)) {
    const amount = toNumber(m[2], m[3]);
    if (amount !== undefined) hits.push({ amount, currency: m[1].startsWith('Rs') ? 'INR' : m[1] });
  }
  const codeAfter = new RegExp(NUM + String.raw`\s?(${CODES})\b`, 'g');
  for (const m of text.matchAll(codeAfter)) {
    const amount = toNumber(m[1], m[2]);
    if (amount !== undefined) hits.push({ amount, currency: m[3] });
  }
  if (hits.length !== 1 || hits[0].amount <= 0) return {};
  return hits[0];
}

function cleanWebsite(href: string | undefined): string | undefined {
  const url = absUrl(href, BASE);
  if (!url) return undefined;
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('allhackathons.com')) return undefined;
    for (const k of [...u.searchParams.keys()]) if (k.toLowerCase().startsWith('utm_')) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return undefined;
  }
}

function decodeMaybe(s: string): string {
  if (!/%[0-9A-Fa-f]{2}/.test(s)) return s;
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function parseList(html: string): { cards: ListCard[]; hasNext: boolean } {
  const $ = cheerio.load(html);
  const cards: ListCard[] = [];
  $('a.h5[href^="/hackathon/"]').each((_, a) => {
    const href = $(a).attr('href') ?? '';
    const slug = href.replace(/^\/hackathon\//, '').replace(/\/$/, '');
    const url = absUrl(href, BASE);
    if (!slug || !url) return;
    const row = $(a).closest('div.row');
    const info = $(a).parent();
    const dates = parseDates(info.children('p').first().text());
    const meta = row.find('.font-size-sm').first();
    const themes = meta.find('a').map((_, t) => $(t).text().trim()).get().filter(Boolean);
    const place = meta.clone().children().remove().end().text().replace(/·/g, ' ').replace(/\s+/g, ' ').trim();
    const img = row.find('img').first().attr('src');
    cards.push({
      slug,
      title: $(a).text().replace(/\s+/g, ' ').trim(),
      url,
      image: img ? absUrl(img, BASE) : undefined,
      badge: info.find('span.badge').first().text().trim(),
      start: dates.start,
      end: dates.end,
      summary: info.find('p.text-muted').first().text().replace(/\s+/g, ' ').replace(/…$/, '').trim() || undefined,
      themes,
      place: place || undefined,
    });
  });
  const hasNext = $('a.endless_page_link').filter((_, el) => $(el).text().trim() === '>').length > 0;
  return { cards, hasNext };
}

interface Detail {
  description?: string;
  location?: string;
  organizer?: string;
  prize?: string;
  website?: string;
  image?: string;
}

function parseDetail(html: string): Detail {
  const $ = cheerio.load(html);
  const card = (label: string) =>
    $('h5.card-title')
      .filter((_, h) => $(h).text().replace(/\s+/g, ' ').trim().toLowerCase() === label)
      .first()
      .closest('.card-body');
  const text = (label: string) => {
    const v = card(label).find('.text-muted').first().text().replace(/\s+/g, ' ').trim();
    return v || undefined;
  };
  const img = $('section').first().find('img').first().attr('src');
  return {
    description: stripHtml($('.hackathon-detail .card-body .lh-lg').first().html()) || undefined,
    location: text('location'),
    organizer: text('organizer'),
    prize: text('prizes'),
    website: card('official website').find('a[href]').first().attr('href'),
    image: img ? absUrl(img, BASE) : undefined,
  };
}

export async function collect(): Promise<CollectedItem[]> {
  const today = new Date().toISOString().slice(0, 10);
  const cards = new Map<string, ListCard>();

  for (const status of STATUSES) {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${BASE}hackathons/?status=${status}${page > 1 ? `&page=${page}` : ''}`;
      const { cards: found, hasNext } = parseList(await fetchText(url));
      for (const c of found) if (!cards.has(c.slug)) cards.set(c.slug, c);
      await sleep(DELAY_MS);
      if (!hasNext || !found.length || cards.size >= MAX_ITEMS) break;
    }
  }
  if (!cards.size) throw new Error('allhackathons: no listings parsed from the open/upcoming pages');

  const items: CollectedItem[] = [];
  for (const c of cards.values()) {
    const last = c.end ?? c.start;
    if (last && last < today) continue;

    let d: Detail = {};
    try {
      d = parseDetail(await fetchText(c.url));
    } catch (e) {
      console.warn(`allhackathons: detail failed for ${c.slug}: ${(e as Error).message}`);
    }
    await sleep(DELAY_MS);

    const location = d.location ? decodeMaybe(d.location) : undefined;
    const mode = modeOf(c.badge);
    const segments = (location ?? '').split(/[,;]|\s[-–]\s/).reverse();
    const country = countryOf(c.place) ?? segments.map(countryOf).find(Boolean);
    const prizeText = d.prize && !/^(\$|€|£|₹)?\s*0+(\.0+)?$|^(none|n\/a|-|tbd|tba)$/i.test(d.prize) ? d.prize : undefined;
    const prize = prizeText ? parsePrize(prizeText) : {};
    const description = d.description || c.summary;

    const item: CollectedItem = {
      sourceId: c.slug,
      title: c.title,
      url: c.url,
      kind: kindOf(`${c.title} ${description ?? ''}`.slice(0, 400)),
    };
    const website = cleanWebsite(d.website);
    if (website) item.registrationUrl = website;
    if (d.organizer) item.organizer = d.organizer;
    if (description) item.description = description;
    const image = d.image ?? c.image;
    if (image) item.image = image;
    if (mode) item.mode = mode;
    if (location) item.locationText = location;
    else if (c.place && !/^(online|in-person)$/i.test(c.place)) item.locationText = c.place;
    if (country) item.country = country;
    if (c.start) item.start = c.start;
    if (c.end) item.end = c.end;
    if (prizeText) item.prizeText = prizeText;
    if (prize.amount !== undefined) {
      item.prizeAmount = prize.amount;
      item.prizeCurrency = prize.currency;
    }
    if (c.themes.length) item.tags = c.themes;
    if (c.themes.some((t) => t.toLowerCase() === 'beginner')) item.levelHint = 'beginner';
    items.push(item);
  }
  return items;
}
