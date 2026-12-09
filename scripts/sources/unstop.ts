import type { Audience, CollectedItem, Mode } from '../../shared/types.ts';
import { absUrl, fetchJson, sleep, stripHtml, toIso } from '../lib/http.ts';

const BASE = 'https://unstop.com/';
const API = 'https://unstop.com/api/public/opportunity/search-result';
const PER_PAGE = 50;
const MAX_PAGES = 40;
const MAX_ITEMS = 2000;
const DELAY_MS = 1100;

// "open" = registrations live, "closed" = registrations over but the event may still be running.
const STATUSES = ['open', 'closed'] as const;

interface UnstopPrize {
  rank?: string | null;
  cash?: number | null;
  currencyCode?: string | null;
  others?: string | null;
  prize_type?: string | null;
}

interface UnstopFilter {
  name?: string;
  type?: string;
}

interface UnstopItem {
  id: number;
  title?: string;
  public_url?: string;
  seo_url?: string;
  subtype?: string;
  region?: string;
  details?: string;
  logoUrl2?: string | null;
  isPaid?: boolean;
  end_date?: string | null;
  registerCount?: number | null;
  organisation?: { name?: string; public_url?: string } | null;
  prizes?: UnstopPrize[] | null;
  filters?: UnstopFilter[] | null;
  required_skills?: { skill_name?: string; skill?: string }[] | null;
  workfunction?: { name?: string }[] | null;
  address_with_country_logo?: {
    address?: string | null;
    city?: string | null;
    state?: string | null;
    country?: { name?: string } | null;
  } | null;
  regnRequirements?: {
    start_regn_dt?: string | null;
    end_regn_dt?: string | null;
    min_team_size?: number | null;
    max_team_size?: number | null;
  } | null;
}

interface UnstopPage {
  data?: {
    current_page?: number;
    last_page?: number;
    data?: UnstopItem[];
  };
}

const AUDIENCE_BY_FILTER: Record<string, Audience[]> = {
  undergraduate: ['bachelors'],
  postgraduate: ['masters', 'phd'],
  'working professionals': ['professionals'],
  'experienced professionals': ['professionals'],
  'school students': ['high-school'],
  all: ['open'],
};

// Listing categories that are not hackathon-style events.
const NON_HACKATHON_CATEGORIES = new Set(['online quiz', 'workshops', 'quiz', 'webinar']);

const fmt = (n: number) => n.toLocaleString('en-US');

const NAMED: Record<string, string> = {
  ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…',
  bull: '•', middot: '·', rarr: '→', larr: '←', copy: '©', reg: '®', trade: '™', rupee: '₹',
  euro: '€', pound: '£', times: '×', deg: '°', laquo: '«', raquo: '»', eacute: 'é', aacute: 'á',
  iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', zwj: '\u200d', zwnj: '', shy: '',
};

// stripHtml only decodes a few entities; the rest show up in Unstop's rich text.
function cleanText(html: string | null | undefined): string {
  return stripHtml(html)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .trim();
}

function mapMode(region: string | undefined): Mode | undefined {
  const r = (region ?? '').toLowerCase();
  if (r === 'online' || r === 'offline' || r === 'hybrid') return r;
  return undefined;
}

function prizeInfo(prizes: UnstopPrize[]) {
  const totals = new Map<string, number>();
  const parts: string[] = [];
  for (const p of prizes) {
    const cash = typeof p.cash === 'number' && p.cash > 0 ? p.cash : 0;
    const cur = p.currencyCode && /^[A-Z]{3}$/.test(p.currencyCode) ? p.currencyCode : undefined;
    const label = (p.rank ?? '').trim();
    const others = cleanText(p.others);
    const bits: string[] = [];
    if (cash && cur) bits.push(`${cur} ${fmt(cash)}`);
    if (others) bits.push(others);
    if (bits.length) parts.push(label ? `${label}: ${bits.join(', ')}` : bits.join(', '));
    if (cash && cur) totals.set(cur, (totals.get(cur) ?? 0) + cash);
  }
  let currency: string | undefined;
  let amount: number | undefined;
  for (const [cur, total] of totals) {
    if (amount === undefined || total > amount) {
      currency = cur;
      amount = total;
    }
  }
  const head = amount !== undefined && currency ? `${currency} ${fmt(amount)} in prizes` : '';
  const text = [head, parts.join('; ')].filter(Boolean).join(' | ');
  return { amount, currency, text: text || undefined };
}

function toItem(it: UnstopItem): CollectedItem | undefined {
  const title = cleanText(it.title);
  const url = absUrl(it.seo_url ?? it.public_url, BASE);
  if (!title || !url) return undefined;

  const filters = it.filters ?? [];
  const categories = filters.filter((f) => f.type === 'category').map((f) => (f.name ?? '').toLowerCase());
  if (categories.length && categories.every((c) => NON_HACKATHON_CATEGORIES.has(c))) return undefined;

  const eligible = filters
    .filter((f) => f.type === 'eligible' && f.name)
    .map((f) => f.name!.trim());
  const audience = new Set<Audience>();
  for (const e of eligible) for (const a of AUDIENCE_BY_FILTER[e.toLowerCase()] ?? []) audience.add(a);

  const tags = new Set<string>();
  for (const s of it.required_skills ?? []) {
    const name = (s.skill_name ?? s.skill ?? '').trim();
    if (name) tags.add(name);
  }
  for (const w of it.workfunction ?? []) if (w.name?.trim()) tags.add(w.name.trim());
  for (const f of filters) if (f.type === 'domain' && f.name) tags.add(f.name.trim());

  const mode = mapMode(it.region);
  const addr = it.address_with_country_logo;
  let city: string | undefined;
  let country: string | undefined;
  let locationText: string | undefined;
  // For online events the stored address is usually the organiser's, not the venue.
  if (addr && mode !== 'online') {
    city = addr.city?.trim() || undefined;
    country = addr.country?.name?.trim() || undefined;
    const parts = [addr.address, addr.city, addr.state, addr.country?.name]
      .map((p) => (p ?? '').trim())
      .filter((p, i, arr) => p && arr.indexOf(p) === i);
    locationText = parts.join(', ') || undefined;
  }

  const prize = prizeInfo(it.prizes ?? []);
  const reg = it.regnRequirements ?? {};
  const description = cleanText(it.details).slice(0, 4000) || undefined;

  const item: CollectedItem = {
    sourceId: String(it.id),
    title,
    url,
    organizer: it.organisation?.name?.trim() || undefined,
    organizerUrl: absUrl(it.organisation?.public_url, BASE),
    description,
    image: absUrl(it.logoUrl2, BASE),
    mode,
    locationText,
    city,
    country,
    registrationStart: toIso(reg.start_regn_dt),
    registrationEnd: toIso(reg.end_regn_dt),
    end: toIso(it.end_date),
    prizeText: prize.text,
    prizeAmount: prize.amount,
    prizeCurrency: prize.currency,
    tags: tags.size ? [...tags] : undefined,
    eligibilityText: eligible.length ? eligible.join(', ') : undefined,
    audienceHints: audience.size ? [...audience] : undefined,
    teamMin: reg.min_team_size ?? undefined,
    teamMax: reg.max_team_size ?? undefined,
    fee: typeof it.isPaid === 'boolean' ? (it.isPaid ? 'paid' : 'free') : undefined,
    participants: typeof it.registerCount === 'number' ? it.registerCount : undefined,
    kind: /\bideathon\b/i.test(title) ? 'ideathon' : 'hackathon',
  };
  for (const k of Object.keys(item) as (keyof CollectedItem)[]) {
    if (item[k] === undefined) delete item[k];
  }
  return item;
}

export async function collect(): Promise<CollectedItem[]> {
  const now = Date.now();
  const seen = new Set<number>();
  const out: CollectedItem[] = [];
  let parsedAny = false;
  let first = true;

  for (const status of STATUSES) {
    for (let page = 1; page <= MAX_PAGES && out.length < MAX_ITEMS; page++) {
      if (!first) await sleep(DELAY_MS);
      first = false;
      const url = `${API}?opportunity=hackathons&per_page=${PER_PAGE}&oppstatus=${status}&page=${page}`;
      const res = await fetchJson<UnstopPage>(url, { headers: { referer: 'https://unstop.com/hackathons' } });
      const rows = res.data?.data;
      if (!Array.isArray(rows)) throw new Error(`unstop: unexpected response shape on ${status} page ${page}`);
      parsedAny = true;
      for (const row of rows) {
        if (!row || typeof row.id !== 'number' || seen.has(row.id)) continue;
        seen.add(row.id);
        const item = toItem(row);
        if (!item) continue;
        if (item.end && Date.parse(item.end) < now) continue;
        out.push(item);
      }
      const last = res.data?.last_page ?? page;
      if (page >= last || rows.length === 0) break;
    }
  }

  if (!parsedAny) throw new Error('unstop: no pages parsed');
  return out.slice(0, MAX_ITEMS);
}
