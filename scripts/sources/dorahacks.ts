import type { CollectedItem, Mode } from '../../shared/types.ts';
import { absUrl, fetchJson, fetchText, sleep, stripHtml, toIso } from '../lib/http.ts';

// The hackathon list page loads its data from the "hub" API on the same host.
const SITE = 'https://dorahacks.io';
const API = `${SITE}/api/v1/hub/hackathons`;
const REGION_FILE = 'https://cdn.dorahacks.io/script/region.const.mjs';
const STATUSES = ['ongoing', 'upcoming'] as const;
const PAGE_SIZE = 50;
const MAX_PAGES = 40;
const MAX_ITEMS = 2000;
const MAX_DETAILS = 300;
const DELAY_MS = 1100;

interface DoraHackathon {
  id: number;
  uname?: string | null;
  title?: string;
  image_url?: string | null;
  ecosystem?: string | null;
  tags?: string | null;
  visibility?: number;
  owner?: { id?: number; name?: string; logo?: string } | null;
  timeline_start?: number | null;
  timeline_end?: number | null;
  venue_form?: string | null;
  venue_country_id?: number | null;
  venue_city_id?: number | null;
  venue_name?: string | null;
  venue_address?: string | null;
  bonus_price?: number | null;
  bonus_token?: string | null;
  hackers_count?: number | null;
  // detail endpoint only
  description?: string | null;
  summary?: string | null;
  register_form_url?: string | null;
}

interface DoraPage {
  count?: number;
  next?: string | null;
  results?: DoraHackathon[];
}

let lastRequest = 0;
async function polite(): Promise<void> {
  const wait = lastRequest + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();
}

async function listStatus(status: string): Promise<DoraHackathon[]> {
  const out: DoraHackathon[] = [];
  for (let page = 1; page <= MAX_PAGES && out.length < MAX_ITEMS; page++) {
    await polite();
    const data = await fetchJson<DoraPage>(`${API}?page=${page}&page_size=${PAGE_SIZE}&status=${status}`);
    if (!Array.isArray(data.results)) throw new Error(`dorahacks: unexpected API shape for status=${status}`);
    out.push(...data.results);
    if (!data.next || !data.results.length) break;
  }
  return out;
}

const splitList = (s: string | null | undefined) =>
  (s ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

/** Markdown to plain text, good enough for a card description. */
function markdownToText(md: string): string {
  return stripHtml(
    md
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
      .replace(/(\*\*|__|\*|_|~~|`)/g, ''),
  );
}

function modeOf(form: string | null | undefined): Mode | undefined {
  const f = (form ?? '').toLowerCase();
  if (!f) return undefined;
  if (f.includes('hybrid') || (f.includes('virtual') && f.includes('irl'))) return 'hybrid';
  if (f.includes('virtual') || f.includes('online')) return 'online';
  if (f.includes('irl') || f.includes('in_person') || f.includes('in person')) return 'offline';
  return undefined;
}

// Country and city ids resolve through the same constants file the site loads.
let regionText: Promise<string | undefined> | undefined;
function regionFile(): Promise<string | undefined> {
  regionText ??= fetchText(REGION_FILE, { retries: 1, timeoutMs: 60_000 }).catch(() => undefined);
  return regionText;
}

const unquote = (s: string) => {
  try {
    return JSON.parse(`"${s}"`) as string;
  } catch {
    return s;
  }
};

async function resolvePlace(countryId: number | null | undefined, cityId: number | null | undefined) {
  if (!countryId && !cityId) return {};
  const text = await regionFile();
  if (!text) return {};
  const str = '"((?:[^"\\\\]|\\\\.)*)"';
  const country = countryId
    ? text.match(new RegExp(`\\[\\s*${Number(countryId)},\\s*${str},\\s*\\[`))?.[1]
    : undefined;
  const cityMatch = cityId ? text.match(new RegExp(`\\[\\s*${Number(cityId)},\\s*${str},\\s*${str}\\s*\\]`)) : null;
  return {
    country: country ? unquote(country) : undefined,
    city: cityMatch ? unquote(cityMatch[1]) : undefined,
    province: cityMatch ? unquote(cityMatch[2]) : undefined,
  };
}

function prizeOf(h: DoraHackathon): Pick<CollectedItem, 'prizeText' | 'prizeAmount' | 'prizeCurrency'> {
  const amount = h.bonus_price;
  if (typeof amount !== 'number' || !(amount > 0)) return {};
  const token = h.bonus_token?.trim() ?? '';
  const out: Pick<CollectedItem, 'prizeText' | 'prizeAmount' | 'prizeCurrency'> = {
    prizeText: `${amount.toLocaleString('en-US')}${token ? ` ${token}` : ''}`,
    prizeAmount: amount,
  };
  if (/^[A-Z]{3}$/.test(token)) out.prizeCurrency = token;
  return out;
}

async function toItem(h: DoraHackathon): Promise<CollectedItem | undefined> {
  const title = h.title?.trim();
  if (!title || !h.id) return undefined;
  const slug = h.uname?.trim() || String(h.id);
  const item: CollectedItem = {
    sourceId: String(h.id),
    title,
    url: `${SITE}/hackathon/${encodeURIComponent(slug)}`,
    kind: 'hackathon',
    ...prizeOf(h),
  };

  const mode = modeOf(h.venue_form);
  if (mode) item.mode = mode;
  if (mode !== 'online') {
    const place = await resolvePlace(h.venue_country_id, h.venue_city_id);
    const parts = [place.city, place.province !== place.city ? place.province : undefined, place.country];
    const loc = parts.filter(Boolean).join(', ');
    if (loc) item.locationText = loc;
    if (place.city) item.city = place.city;
    if (place.country) item.country = place.country;
  }

  const image = absUrl(h.image_url, SITE);
  if (image) item.image = image;
  if (h.owner?.name?.trim()) item.organizer = h.owner.name.trim();
  if (h.owner?.id) item.organizerUrl = `${SITE}/org/${h.owner.id}`;
  const start = toIso(h.timeline_start ?? undefined);
  const end = toIso(h.timeline_end ?? undefined);
  if (start) item.start = start;
  if (end) item.end = end;

  const tags = [...new Set([...splitList(h.tags), ...splitList(h.ecosystem)])];
  if (tags.length) item.tags = tags;
  if (typeof h.hackers_count === 'number') item.participants = h.hackers_count;
  if (h.visibility === 1) item.eligibilityText = 'Password required for submission';
  return item;
}

function applyDetail(item: CollectedItem, d: DoraHackathon): void {
  const text = d.summary?.trim() ? stripHtml(d.summary) : d.description ? markdownToText(d.description) : '';
  if (text) item.description = text.length > 2000 ? `${text.slice(0, 1997)}...` : text;
  const reg = absUrl(d.register_form_url, SITE);
  if (reg) item.registrationUrl = reg;
}

export async function collect(): Promise<CollectedItem[]> {
  const raw: DoraHackathon[] = [];
  for (const status of STATUSES) raw.push(...(await listStatus(status)));

  const now = Date.now() / 1000;
  const seen = new Set<number>();
  const items: CollectedItem[] = [];
  const keys: string[] = [];
  for (const h of raw) {
    if (!h?.id || seen.has(h.id)) continue;
    seen.add(h.id);
    if (h.visibility === 2) continue; // private
    if (typeof h.timeline_end === 'number' && h.timeline_end < now) continue;
    const item = await toItem(h);
    if (!item) continue;
    items.push(item);
    keys.push(h.uname?.trim() || String(h.id));
    if (items.length >= MAX_ITEMS) break;
  }
  if (raw.length && !raw.some((h) => h?.id && h.title)) {
    throw new Error('dorahacks: listings returned but none parsed');
  }

  for (let i = 0; i < items.length && i < MAX_DETAILS; i++) {
    try {
      await polite();
      const d = await fetchJson<DoraHackathon>(`${API}/${encodeURIComponent(keys[i])}`, { retries: 1 });
      applyDetail(items[i], d);
    } catch {
      // list data is still usable without the detail call
    }
  }
  return items;
}
