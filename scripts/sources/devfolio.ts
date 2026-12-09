import type { CollectedItem, Kind } from '../../shared/types.ts';
import { absUrl, fetchJson, sleep, stripHtml, toIso } from '../lib/http.ts';

const GRAPHQL = 'https://api.devfolio.co/v1/graphql';
const SEARCH = 'https://api.devfolio.co/api/search/hackathons';
const DELAY_MS = 1100;
const MAX_ITEMS = 2000;
// The public GraphQL role returns at most 20 rows per request.
const GQL_PAGE = 20;
const SEARCH_PAGE = 50;

const LIST_QUERY = `query List($now: timestamptz!, $limit: Int!, $offset: Int!) {
  hackathons(
    where: { _and: [{ private: { _eq: false } }, { ends_at: { _gte: $now } }] }
    limit: $limit
    offset: $offset
    order_by: { ends_at: asc }
  ) {
    uuid slug name type city state country location tagline desc
    cover_img: _cover_img
    starts_at ends_at is_online participants_count team_min team_size verified devfolio_official
    themes { theme { name } }
    settings { reg_starts_at reg_ends_at logo: _logo site external_apply_url }
    prizes(where: { hidden: { _eq: false } }) { name desc currency amount quantity }
  }
}`;

interface DevPrize {
  name?: string | null;
  desc?: string | null;
  currency?: string | null;
  amount?: number | null;
}

interface DevHackathon {
  uuid?: string;
  slug?: string;
  name?: string;
  type?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  location?: string | null;
  tagline?: string | null;
  desc?: string | null;
  cover_img?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  is_online?: boolean | null;
  participants_count?: number | null;
  team_min?: number | null;
  team_size?: number | null;
  verified?: boolean | null;
  devfolio_official?: boolean | null;
  themes?: ({ theme?: { name?: string } | null; name?: string } | null)[] | null;
  settings?: {
    reg_starts_at?: string | null;
    reg_ends_at?: string | null;
    logo?: string | null;
    site?: string | null;
    external_apply_url?: string | null;
  } | null;
  hackathon_setting?: DevHackathon['settings'];
  prizes?: DevPrize[] | null;
}

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

function markdownToText(md: string | null | undefined): string {
  if (!md) return '';
  const text = md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '');
  return stripHtml(text);
}

function kindFor(name: string): Kind {
  if (/\bctf\b|capture the flag/i.test(name)) return 'ctf';
  if (/ideathon/i.test(name)) return 'ideathon';
  if (/buildathon/i.test(name)) return 'buildathon';
  return 'hackathon';
}

function prizeInfo(prizes: DevPrize[]) {
  const totals = new Map<string, number>();
  const parts: string[] = [];
  for (const p of prizes) {
    const amount = typeof p.amount === 'number' && p.amount > 0 ? p.amount : 0;
    const cur = p.currency && /^[A-Z]{3}$/.test(p.currency) ? p.currency : undefined;
    const name = (p.name ?? '').trim();
    const desc = markdownToText(p.desc);
    const bits = [amount && cur ? `${cur} ${fmt(amount)}` : '', desc].filter(Boolean);
    if (name || bits.length) parts.push([name, bits.join(', ')].filter(Boolean).join(': '));
    if (amount && cur) totals.set(cur, (totals.get(cur) ?? 0) + amount);
  }
  let currency: string | undefined;
  let amount: number | undefined;
  for (const [cur, total] of totals) {
    if (amount === undefined || total > amount) {
      currency = cur;
      amount = Math.round(total * 100) / 100;
    }
  }
  const head = amount !== undefined && currency ? `${currency} ${fmt(amount)} in prizes` : '';
  const text = [head, parts.join('; ')].filter(Boolean).join(' | ').slice(0, 1500);
  return { amount, currency, text: text || undefined };
}

function toItem(h: DevHackathon): CollectedItem | undefined {
  const slug = (h.slug ?? '').trim();
  const title = (h.name ?? '').trim();
  if (!slug || !title || !/^[a-z0-9-]+$/i.test(slug)) return undefined;
  const url = `https://${slug.toLowerCase()}.devfolio.co/`;
  const settings = h.settings ?? h.hackathon_setting ?? {};

  const tags = new Set<string>();
  for (const t of h.themes ?? []) {
    const name = (t?.theme?.name ?? t?.name ?? '').trim();
    if (name && !/^no restrictions$/i.test(name)) tags.add(name);
  }

  const mode = h.is_online === true ? 'online' : h.is_online === false ? 'offline' : undefined;
  const city = h.city?.trim() || undefined;
  const country = h.country?.trim() || undefined;
  const locationText =
    h.location?.trim() ||
    [city, h.state?.trim(), country].filter(Boolean).join(', ') ||
    undefined;

  const tagline = (h.tagline ?? '').trim();
  const body = markdownToText(h.desc);
  const description = [tagline, body].filter(Boolean).join(' - ').slice(0, 4000) || undefined;

  const prize = prizeInfo(h.prizes ?? []);
  const external = absUrl(settings.external_apply_url, url);

  const item: CollectedItem = {
    sourceId: slug,
    title,
    url,
    registrationUrl: external && external !== url ? external : undefined,
    description,
    image: absUrl(h.cover_img, url) ?? absUrl(settings.logo, url),
    mode,
    locationText: mode === 'online' ? undefined : locationText,
    city: mode === 'online' ? undefined : city,
    country: mode === 'online' ? undefined : country,
    registrationStart: toIso(settings.reg_starts_at),
    registrationEnd: toIso(settings.reg_ends_at),
    start: toIso(h.starts_at),
    end: toIso(h.ends_at),
    prizeText: prize.text,
    prizeAmount: prize.amount,
    prizeCurrency: prize.currency,
    tags: tags.size ? [...tags] : undefined,
    teamMin: typeof h.team_min === 'number' && h.team_min > 0 ? h.team_min : undefined,
    teamMax: typeof h.team_size === 'number' && h.team_size > 0 ? h.team_size : undefined,
    participants: typeof h.participants_count === 'number' ? h.participants_count : undefined,
    kind: kindFor(title),
    organizerVerified: h.verified === true || h.devfolio_official === true ? true : undefined,
  };
  for (const k of Object.keys(item) as (keyof CollectedItem)[]) {
    if (item[k] === undefined) delete item[k];
  }
  return item;
}

async function viaGraphql(): Promise<DevHackathon[]> {
  const now = new Date().toISOString();
  const rows: DevHackathon[] = [];
  for (let offset = 0; offset < MAX_ITEMS; offset += GQL_PAGE) {
    if (offset) await sleep(DELAY_MS);
    const res = await fetchJson<{ data?: { hackathons?: DevHackathon[] }; errors?: { message?: string }[] }>(GRAPHQL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://devfolio.co', referer: 'https://devfolio.co/' },
      body: JSON.stringify({ query: LIST_QUERY, variables: { now, limit: GQL_PAGE, offset } }),
    });
    if (res.errors?.length) throw new Error(`devfolio graphql: ${res.errors[0]?.message ?? 'error'}`);
    const page = res.data?.hackathons;
    if (!Array.isArray(page)) throw new Error('devfolio graphql: unexpected response shape');
    rows.push(...page);
    if (page.length < GQL_PAGE) break;
  }
  return rows;
}

async function viaSearch(): Promise<DevHackathon[]> {
  const rows: DevHackathon[] = [];
  let first = true;
  for (const type of ['application_open', 'upcoming']) {
    for (let from = 0; from < MAX_ITEMS; from += SEARCH_PAGE) {
      if (!first) await sleep(DELAY_MS);
      first = false;
      const res = await fetchJson<{ hits?: { total?: { value?: number }; hits?: { _source?: DevHackathon }[] } }>(SEARCH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://devfolio.co', referer: 'https://devfolio.co/' },
        body: JSON.stringify({ type, from, size: SEARCH_PAGE }),
      });
      const hits = res.hits?.hits;
      if (!Array.isArray(hits)) throw new Error(`devfolio search: unexpected response shape for ${type}`);
      for (const h of hits) if (h._source) rows.push(h._source);
      const total = res.hits?.total?.value ?? 0;
      if (hits.length < SEARCH_PAGE || from + SEARCH_PAGE >= total) break;
    }
  }
  return rows;
}

export async function collect(): Promise<CollectedItem[]> {
  let rows: DevHackathon[];
  try {
    rows = await viaGraphql();
  } catch (e) {
    console.warn(`devfolio: graphql failed (${(e as Error).message}), using search API`);
    rows = await viaSearch();
  }

  const now = Date.now();
  const seen = new Set<string>();
  const out: CollectedItem[] = [];
  for (const row of rows) {
    const item = toItem(row);
    if (!item || seen.has(item.sourceId)) continue;
    if (item.end && Date.parse(item.end) < now) continue;
    seen.add(item.sourceId);
    out.push(item);
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}
