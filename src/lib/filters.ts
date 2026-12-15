import type { Audience, Domain, Hackathon, Kind, Mode, SourceId, Status, Tier } from '../../shared/types.ts';
import { daysLeft, deadlineMs, deadlineOf } from './format.ts';

export type SortKey = 'deadline' | 'start' | 'prize' | 'new' | 'popular';

export interface Filters {
  q: string;
  status: Status[];
  closingSoon: boolean;
  audience: Audience[];
  mode: Mode[];
  continent: string[];
  country: string;
  cash: boolean;
  goodies: boolean;
  jobs: boolean;
  minPrize: number;
  tier: Tier[];
  domain: Domain[];
  kind: Kind[];
  source: SourceId[];
  verified: boolean;
  free: boolean;
  sort: SortKey;
}

export const EMPTY: Filters = {
  q: '',
  status: [],
  closingSoon: false,
  audience: [],
  mode: [],
  continent: [],
  country: '',
  cash: false,
  goodies: false,
  jobs: false,
  minPrize: 0,
  tier: [],
  domain: [],
  kind: [],
  source: [],
  verified: false,
  free: false,
  sort: 'deadline',
};

// ---- URL <-> filters, so every view can be shared and the back button works ----

const LIST_KEYS = ['status', 'audience', 'mode', 'continent', 'tier', 'domain', 'kind', 'source'] as const;
const BOOL_KEYS = ['closingSoon', 'cash', 'goodies', 'jobs', 'verified', 'free'] as const;

export function fromQuery(search: string): Filters {
  const p = new URLSearchParams(search);
  const f: Filters = { ...EMPTY };
  f.q = p.get('q') ?? '';
  f.country = p.get('country') ?? '';
  f.minPrize = Number(p.get('minPrize') ?? 0) || 0;
  const sort = p.get('sort');
  if (sort && ['deadline', 'start', 'prize', 'new', 'popular'].includes(sort)) f.sort = sort as SortKey;
  for (const k of LIST_KEYS) {
    const v = p.get(k);
    if (v) (f[k] as string[]) = v.split(',').filter(Boolean);
  }
  for (const k of BOOL_KEYS) if (p.get(k) === '1') f[k] = true;
  return f;
}

export function toQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.country) p.set('country', f.country);
  if (f.minPrize) p.set('minPrize', String(f.minPrize));
  if (f.sort !== 'deadline') p.set('sort', f.sort);
  for (const k of LIST_KEYS) if (f[k].length) p.set(k, f[k].join(','));
  for (const k of BOOL_KEYS) if (f[k]) p.set(k, '1');
  return p.toString();
}

export function activeCount(f: Filters): number {
  let n = 0;
  for (const k of LIST_KEYS) n += f[k].length;
  for (const k of BOOL_KEYS) if (f[k]) n++;
  if (f.country) n++;
  if (f.minPrize) n++;
  return n;
}

// ---- matching ----

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

export function searchText(h: Hackathon): string {
  return norm(
    [h.title, h.organizer, h.ai?.summary, h.location?.text, h.location?.country, h.location?.city, ...h.tags, ...h.domains, h.source]
      .filter(Boolean)
      .join(' '),
  );
}

const modeMatch = (want: Mode[], m: Mode) =>
  !want.length || want.some((w) => w === m || (m === 'hybrid' && (w === 'online' || w === 'offline')));

/**
 * Status as this visitor sees it: a listing kept for later time zones whose date-only close or end has already passed
 * here counts as closed, so "Live now" and "Registering" match the "passed here" wording and the calendar's counts.
 */
export function localStatus(h: Hackathon, now: number): Status {
  if (h.status === 'ongoing' && h.dates.end && (daysLeft(h.dates.end, now) ?? 0) < 0) return 'closed';
  if (h.status === 'open' && h.dates.registrationEnd && (daysLeft(h.dates.registrationEnd, now) ?? 0) < 0) return 'closed';
  return h.status;
}

export function matches(h: Hackathon, f: Filters, index: Map<string, string>, now: number): boolean {
  if (f.status.length && !f.status.includes(localStatus(h, now))) return false;
  if (f.closingSoon) {
    const d = daysLeft(deadlineOf(h), now);
    if (d === undefined || d > 7) return false;
  }
  if (f.audience.length && !h.audience.includes('open') && !f.audience.some((a) => h.audience.includes(a))) return false;
  if (!modeMatch(f.mode, h.mode)) return false;
  if (f.continent.length && !f.continent.includes(h.location?.continent ?? '')) return false;
  if (f.country && h.location?.country !== f.country) return false;
  if (f.cash && !h.prize.hasCash) return false;
  if (f.goodies && !h.prize.hasGoodies) return false;
  if (f.jobs && !h.prize.hasJobs) return false;
  if (f.minPrize && (h.prize.usd ?? 0) < f.minPrize) return false;
  if (f.tier.length && !f.tier.includes(h.tier)) return false;
  if (f.domain.length && !f.domain.some((d) => h.domains.includes(d))) return false;
  if (f.kind.length && !f.kind.includes(h.kind)) return false;
  if (f.source.length && !f.source.some((s) => h.sources.includes(s))) return false;
  if (f.verified && h.trust.level !== 'verified') return false;
  if (f.free && h.fee === 'paid') return false;
  if (f.q) {
    const text = index.get(h.id) ?? '';
    for (const word of norm(f.q).split(/\s+/).filter(Boolean)) if (!text.includes(word)) return false;
  }
  return true;
}

const ts = (s?: string) => (s ? Date.parse(s) : Number.POSITIVE_INFINITY);
const until = (s?: string) => (s ? deadlineMs(s) : Number.POSITIVE_INFINITY);
const statusRank: Record<Status, number> = { ongoing: 0, open: 1, upcoming: 2, closed: 3 };

export function sortItems(items: Hackathon[], key: SortKey): Hackathon[] {
  const out = [...items];
  switch (key) {
    case 'deadline':
      return out.sort((a, b) => until(deadlineOf(a)) - until(deadlineOf(b)));
    case 'start': {
      // Events still to start come first, soonest first; ones already running follow, ending soonest first.
      const now = Date.now();
      const next = (h: Hackathon) => {
        const s = ts(h.dates.start);
        return s > now ? s : Number.POSITIVE_INFINITY;
      };
      return out.sort((a, b) => next(a) - next(b) || statusRank[a.status] - statusRank[b.status] || until(deadlineOf(a)) - until(deadlineOf(b)));
    }
    case 'prize':
      return out.sort((a, b) => (b.prize.usd ?? -1) - (a.prize.usd ?? -1));
    case 'new':
      return out.sort((a, b) => Date.parse(b.firstSeen) - Date.parse(a.firstSeen));
    case 'popular':
      return out.sort((a, b) => (b.participants ?? -1) - (a.participants ?? -1));
  }
}

/** How many items each option would leave, given every other filter. Drives the counts beside options. */
export function facetCounts<K extends keyof Filters>(
  items: Hackathon[],
  f: Filters,
  key: K,
  options: readonly string[],
  index: Map<string, string>,
  now: number,
): Record<string, number> {
  const base = { ...f, [key]: Array.isArray(f[key]) ? [] : f[key] } as Filters;
  const pool = items.filter((h) => matches(h, base, index, now));
  const out: Record<string, number> = {};
  for (const o of options) {
    const probe = { ...base, [key]: [o] } as Filters;
    out[o] = pool.filter((h) => matches(h, probe, index, now)).length;
  }
  return out;
}
