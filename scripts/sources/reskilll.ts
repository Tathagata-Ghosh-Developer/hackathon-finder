import * as cheerio from 'cheerio';
import type { CollectedItem, Kind, Mode } from '../../shared/types.ts';
import { absUrl, fetchText, sleep, stripHtml, toIso } from '../lib/http.ts';

const LIST_URL = 'https://reskilll.com/allHacks';
const DELAY_MS = 1100;
const MAX_DETAILS = 40;
// Cards whose registration closed within this window may still be running, so their pages are checked.
const LOOKBACK_DAYS = 60;
const PLATFORM_NAMES = new Set(['reskilll', 'mastryhub']);

interface Card {
  title: string;
  url: string;
  image?: string;
  description?: string;
  regStart?: string;
  regEnd?: string;
  open: boolean;
}

interface LdEvent {
  '@type'?: string | string[];
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  eventAttendanceMode?: string;
  image?: string | string[] | { url?: string };
  url?: string;
  location?: {
    '@type'?: string;
    name?: string;
    address?: string | {
      streetAddress?: string;
      addressLocality?: string;
      addressRegion?: string;
      addressCountry?: string | { name?: string };
    };
  };
  organizer?: { name?: string; url?: string } | { name?: string; url?: string }[];
  offers?: { url?: string; price?: number | string; validFrom?: string } | { url?: string; price?: number | string; validFrom?: string }[];
}

const lastHit = new Map<string, number>();

async function politeFetch(url: string): Promise<string> {
  const host = new URL(url).host;
  const wait = (lastHit.get(host) ?? 0) + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
  return fetchText(url, { headers: { accept: 'text/html,application/xhtml+xml', referer: LIST_URL } });
}

function cleanText(s: string | null | undefined): string {
  return stripHtml(s).replace(/�/g, ' ').replace(/\s+/g, ' ').trim();
}

function kindFor(title: string): Kind {
  if (/\bctf\b|capture the flag/i.test(title)) return 'ctf';
  if (/ideathon/i.test(title)) return 'ideathon';
  if (/buildathon/i.test(title)) return 'buildathon';
  return 'hackathon';
}

// Listing dates are plain YYYY-MM-DD in Indian time.
function dayIso(day: string | undefined, endOfDay: boolean): string | undefined {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  return toIso(`${day}T${endOfDay ? '23:59:59' : '00:00:00'}+05:30`);
}

function parseList(html: string): Card[] {
  const $ = cheerio.load(html);
  const cards: Card[] = [];
  $('.hackathonCard').each((_, el) => {
    const card = $(el);
    const link = card.find('a.eventName').first();
    const title = cleanText(link.text());
    const url = absUrl(link.attr('href'), LIST_URL);
    if (!title || !url) return;
    const dates = card
      .find('.hackresgiterdate')
      .map((_, d) => $(d).text().trim())
      .get();
    const status = card.find('.registerevent').text();
    cards.push({
      title,
      url,
      image: absUrl(card.find('img').first().attr('src'), LIST_URL),
      // The hidden description holds escaped HTML, so .text() returns markup to strip.
      description: cleanText(card.find('.eventDescription').text()) || undefined,
      regStart: dayIso(dates[0], false),
      regEnd: dayIso(dates[1], true),
      open: /register now/i.test(status),
    });
  });
  return cards;
}

function findEvent(html: string): LdEvent | undefined {
  const $ = cheerio.load(html);
  let found: LdEvent | undefined;
  $('script[type="application/ld+json"]').each((_, s) => {
    if (found) return;
    try {
      const data = JSON.parse($(s).text());
      const list: LdEvent[] = Array.isArray(data) ? data : data['@graph'] ?? [data];
      found = list.find((x) => {
        const t = x?.['@type'];
        return (Array.isArray(t) ? t : [t]).some((v) => typeof v === 'string' && /Event$/.test(v));
      });
    } catch {
      // ignore malformed blocks
    }
  });
  return found;
}

function modeOf(ev: LdEvent): Mode | undefined {
  const m = ev.eventAttendanceMode ?? '';
  if (/Mixed/i.test(m)) return 'hybrid';
  if (/Online/i.test(m)) return 'online';
  if (/Offline/i.test(m)) return 'offline';
  if (ev.location?.['@type'] === 'VirtualLocation') return 'online';
  return undefined;
}

function firstOrganizer(ev: LdEvent): { name?: string; url?: string } | undefined {
  const list = Array.isArray(ev.organizer) ? ev.organizer : ev.organizer ? [ev.organizer] : [];
  // The hosting platform is not the organiser, so it is skipped.
  return list.find((o) => o?.name?.trim() && !PLATFORM_NAMES.has(o.name.trim().toLowerCase()));
}

function imageOf(ev: LdEvent, base: string): string | undefined {
  const img = ev.image;
  if (typeof img === 'string') return absUrl(img, base);
  if (Array.isArray(img)) return absUrl(img[0], base);
  return absUrl(img?.url, base);
}

function toItem(card: Card, ev: LdEvent | undefined): CollectedItem {
  const offer = ev ? (Array.isArray(ev.offers) ? ev.offers[0] : ev.offers) : undefined;
  const org = ev ? firstOrganizer(ev) : undefined;
  const mode = ev ? modeOf(ev) : undefined;

  let city: string | undefined;
  let country: string | undefined;
  let locationText: string | undefined;
  const loc = ev?.location;
  if (loc && mode !== 'online' && loc['@type'] !== 'VirtualLocation') {
    const addr = loc.address;
    if (typeof addr === 'string') {
      locationText = cleanText(addr) || undefined;
    } else if (addr) {
      city = addr.addressLocality?.trim() || undefined;
      const c = typeof addr.addressCountry === 'string' ? addr.addressCountry : addr.addressCountry?.name;
      country = c?.trim() || undefined;
      const parts = [addr.addressLocality, addr.addressRegion, country].map((p) => (p ?? '').trim()).filter(Boolean);
      locationText = cleanText(addr.streetAddress) || parts.join(', ') || undefined;
    }
    locationText ??= cleanText(loc.name) || undefined;
  }

  const start = toIso(ev?.startDate);
  let end = toIso(ev?.endDate);
  if (start && end && Date.parse(end) < Date.parse(start)) end = undefined;

  // Prefer the ticket's opening time when it is earlier than the card's date.
  const validFrom = toIso(offer?.validFrom);
  const regStart =
    validFrom && (!card.regStart || Date.parse(validFrom) < Date.parse(card.regStart)) ? validFrom : card.regStart;
  // Cards give a calendar day; registration cannot close after the event itself ends.
  const regEnd = end && card.regEnd && Date.parse(card.regEnd) > Date.parse(end) ? end : card.regEnd;

  const price = offer?.price === undefined || offer?.price === '' ? undefined : Number(offer.price);
  const regUrl = absUrl(offer?.url, card.url);
  const description = [card.description, cleanText(ev?.description)]
    .filter((d, i, arr) => d && arr.indexOf(d) === i)
    .join(' - ')
    .slice(0, 4000);

  const item: CollectedItem = {
    sourceId: card.url.replace(/^https:\/\//, '').replace(/\/+$/, ''),
    title: card.title,
    url: card.url,
    registrationUrl: regUrl && regUrl !== card.url ? regUrl : undefined,
    organizer: org?.name?.trim() || undefined,
    organizerUrl: absUrl(org?.url, card.url),
    description: description || undefined,
    image: card.image ?? (ev ? imageOf(ev, card.url) : undefined),
    mode,
    locationText,
    city,
    country,
    registrationStart: regStart,
    registrationEnd: regEnd,
    start,
    end,
    fee: price === undefined || Number.isNaN(price) ? undefined : price > 0 ? 'paid' : 'free',
    kind: kindFor(card.title),
  };
  for (const k of Object.keys(item) as (keyof CollectedItem)[]) {
    if (item[k] === undefined) delete item[k];
  }
  return item;
}

export async function collect(): Promise<CollectedItem[]> {
  const html = await politeFetch(LIST_URL);
  const cards = parseList(html);
  if (!cards.length) throw new Error('reskilll: no hackathon cards found on listing page');

  const now = Date.now();
  const cutoff = now - LOOKBACK_DAYS * 86_400_000;
  const recent = cards.filter((c) => c.open || (c.regEnd && Date.parse(c.regEnd) >= cutoff)).slice(0, MAX_DETAILS);

  const seen = new Set<string>();
  const out: CollectedItem[] = [];
  for (const card of recent) {
    let ev: LdEvent | undefined;
    try {
      ev = findEvent(await politeFetch(card.url));
    } catch (e) {
      console.warn(`reskilll: detail failed for ${card.url}: ${(e as Error).message}`);
    }
    const item = toItem(card, ev);
    if (seen.has(item.sourceId)) continue;
    const endsAt = item.end ?? item.registrationEnd;
    if (!endsAt || Date.parse(endsAt) < now) continue;
    seen.add(item.sourceId);
    out.push(item);
  }
  return out;
}
