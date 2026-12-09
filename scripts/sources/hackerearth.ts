import type { CollectedItem } from '../../shared/types.ts';
import { fetchJson, stripHtml, absUrl, sleep } from '../lib/http.ts';

const BASE = 'https://www.hackerearth.com';
// Same list the /challenges/ page loads client-side: every listed challenge, with type and UTC dates.
const COMPETE_URL = `${BASE}/api/community/challenges/compete/`;
// Older feed used by the browser extension; only current events, used when the main list fails.
const EXTENSION_URL = `${BASE}/chrome-extension/events/`;
const MAX_DETAILS = 60;

interface CompeteRow {
  title: string;
  slug: string;
  type: string;
  start?: string;
  end?: string;
  url: string;
  company_name?: string;
  image_url?: string;
  listing_image?: string;
  max_team_size?: number;
  min_team_size?: number;
  subscription_count?: number;
}

interface ExtensionRow {
  title: string;
  url: string;
  start_utc_tz?: string;
  end_utc_tz?: string;
  challenge_type?: string;
  cover_image?: string;
  thumbnail?: string;
  description?: string;
}

interface EventDetail {
  description_text?: string;
  cover_image?: string | null;
  max_team_size?: number;
  min_team_size?: number;
  organizer?: { title?: string; type?: string }[];
  event_type?: string;
  event_category?: string | null;
  tags?: string[];
}

interface Prize {
  prize_currency?: string;
  prize_value?: string | number;
  title?: string;
  prize_quantity?: number;
}

const HACKLIKE = /hack|ideathon|buildathon|datathon|makeathon|designathon|innovation challenge/i;
const HIRING = /hiring|intern(ship)?\b|recruit/i;

let lastHit = 0;
async function get<T>(url: string): Promise<T> {
  const wait = lastHit + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit = Date.now();
  return fetchJson<T>(url, { headers: { referer: `${BASE}/challenges/` } });
}

/** Compete API dates are UTC without an offset. */
function utc(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function slugFromUrl(url: string): string | undefined {
  return url.match(/\/challenges\/[a-z-]+\/([^/?#]+)/i)?.[1];
}

function keepRow(title: string, type: string): boolean {
  if (/hackathon/i.test(type)) return true;
  if (/hiring/i.test(type)) return false;
  return HACKLIKE.test(title) && !HIRING.test(title);
}

async function listRows(): Promise<CompeteRow[]> {
  try {
    const res = await get<{ data?: CompeteRow[] }>(COMPETE_URL);
    if (Array.isArray(res.data) && res.data.length) return res.data;
    throw new Error('empty compete list');
  } catch (e) {
    const res = await get<{ response?: ExtensionRow[] }>(EXTENSION_URL).catch(() => undefined);
    if (!res?.response?.length) throw new Error(`hackerearth: challenge list unavailable (${(e as Error).message})`);
    return res.response.map((r) => ({
      title: r.title,
      slug: slugFromUrl(r.url) ?? r.url,
      type: /\/hackathon\//.test(r.url) ? 'Hackathon' : r.challenge_type ?? '',
      start: r.start_utc_tz?.replace(' ', 'T'),
      end: r.end_utc_tz?.replace(' ', 'T'),
      url: r.url,
      listing_image: r.cover_image ?? r.thumbnail,
    }));
  }
}

function prizeInfo(prizes: Prize[]): Pick<CollectedItem, 'prizeText' | 'prizeAmount' | 'prizeCurrency'> {
  const cash = prizes
    .map((p) => ({ ...p, n: Number(p.prize_value), q: p.prize_quantity && p.prize_quantity > 0 ? p.prize_quantity : 1 }))
    .filter((p) => Number.isFinite(p.n) && p.n > 0 && p.prize_currency);
  if (!cash.length) return {};
  const parts = cash.map((p) => {
    const amount = `${p.prize_currency} ${p.n.toLocaleString('en-US')}`;
    const label = p.title ? `${p.title}: ` : '';
    return `${label}${amount}${p.q > 1 ? ` x${p.q}` : ''}`;
  });
  const currencies = new Set(cash.map((p) => p.prize_currency!.toUpperCase()));
  const out: Pick<CollectedItem, 'prizeText' | 'prizeAmount' | 'prizeCurrency'> = { prizeText: parts.join('; ') };
  if (currencies.size === 1) {
    const cur = [...currencies][0];
    if (/^[A-Z]{3}$/.test(cur)) {
      out.prizeCurrency = cur;
      out.prizeAmount = cash.reduce((s, p) => s + p.n * p.q, 0);
    }
  }
  return out;
}

export async function collect(): Promise<CollectedItem[]> {
  const rows = await listRows();
  const now = Date.now();
  const seen = new Set<string>();
  const current = rows.filter((r) => {
    const end = utc(r.end);
    if (!r.title || !r.url || !end || Date.parse(end) < now) return false;
    if (seen.has(r.slug)) return false;
    seen.add(r.slug);
    return keepRow(r.title, r.type ?? '');
  });

  const items: CollectedItem[] = [];
  for (const r of current.slice(0, MAX_DETAILS)) {
    const url = absUrl(r.url, BASE);
    if (!url) continue;

    let detail: EventDetail | undefined;
    let prizes: Prize[] = [];
    if (r.slug && !r.slug.includes('/')) {
      detail = await get<EventDetail>(`${BASE}/challengesapp/api/events/${r.slug}/`).catch(() => undefined);
      // Competitive-type challenges that the host files as hiring tests are not hackathons.
      if (detail && !/hackathon/i.test(r.type) && /hiring/i.test(detail.event_category ?? '')) continue;
      const tab = await get<{ prizes?: Prize[] }>(`${BASE}/challengesapp/api/events/${r.slug}/tabs/prizes/`).catch(
        () => undefined,
      );
      prizes = tab?.prizes ?? [];
    }

    const description = stripHtml(detail?.description_text) || undefined;
    const org = detail?.organizer?.find((o) => o.title)?.title ?? r.company_name;
    let mode: CollectedItem['mode'];
    // "sprints" is HackerEarth's hosted online hackathon format; leave mode out if the text points elsewhere.
    if (detail?.event_type === 'sprints' && !/\b(offline|in-person|on-site|onsite|venue)\b/i.test(description ?? '')) {
      mode = 'online';
    }

    const item: CollectedItem = {
      sourceId: r.slug,
      title: r.title.trim(),
      url,
      organizer: org?.trim() || undefined,
      description,
      image: absUrl(detail?.cover_image ?? r.listing_image ?? r.image_url, BASE),
      mode,
      start: utc(r.start),
      end: utc(r.end),
      teamMin: r.min_team_size ?? detail?.min_team_size,
      teamMax: r.max_team_size ?? detail?.max_team_size,
      participants: r.subscription_count || undefined,
      kind: 'hackathon',
      ...prizeInfo(prizes),
    };
    if (item.start && item.end && Date.parse(item.end) < Date.parse(item.start)) delete item.start;
    items.push(item);
  }
  return items;
}
