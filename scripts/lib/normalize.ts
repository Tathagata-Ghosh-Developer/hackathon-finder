import type { CollectedItem, Hackathon, SourceId, Status } from '../../shared/types.ts';
import { toUsd, type Fx } from './fx.ts';
import { continentOf, countryCodeFrom, countryName } from './geo.ts';
import {
  hasGoodies, hasJobs, inferAudience, inferDomains, inferKind, inferMode, inferTier, parsePrize, redFlag,
} from './infer.ts';

const MAX_DESC = 480;

/** Full listing text for the AI step (round dates often sit past the 480 characters the site stores). Never written to disk. */
export const fullText = new WeakMap<Hackathon, string>();
const DAY = 86_400_000;

export function statusOf(d: Hackathon['dates'], now: number): Status {
  const t = (s?: string) => (s ? Date.parse(s) : undefined);
  const start = t(d.start);
  const end = t(d.end) ?? (start !== undefined ? start + 2 * DAY : undefined);
  const regStart = t(d.registrationStart);
  const regEnd = t(d.registrationEnd);
  if (end !== undefined && end < now) return 'closed';
  // Registration over means nobody new can enter, so the listing is treated as closed.
  if (regEnd !== undefined && regEnd < now) return 'closed';
  if (start !== undefined && start <= now) return 'ongoing';
  if (regStart !== undefined && regStart > now) return 'upcoming';
  return 'open';
}

function trimText(s: string | undefined, max: number): string | undefined {
  if (!s) return undefined;
  const clean = s.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,.;:\-–]+$/, '') + '…';
}

const stripLong = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 2_000);

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

export interface Dropped {
  id: string;
  reason: string;
}

/** CollectedItem -> Hackathon, or a drop reason. Geocoding is applied later. */
export function normalize(
  it: CollectedItem,
  source: SourceId,
  fx: Fx,
  nowIso: string,
): { ok: Hackathon } | { drop: Dropped } {
  const id = `${source}:${slug(String(it.sourceId))}`;
  const now = Date.parse(nowIso);
  const flag = redFlag(it);
  if (flag) return { drop: { id, reason: flag } };

  const dates = {
    registrationStart: it.registrationStart,
    registrationEnd: it.registrationEnd,
    start: it.start,
    end: it.end,
  };
  const status = statusOf(dates, now);
  if (status === 'closed') return { drop: { id, reason: 'closed' } };

  const parsed = parsePrize(it.prizeText);
  const amount = it.prizeAmount ?? parsed.amount;
  const currency = it.prizeCurrency ?? parsed.currency ?? (amount !== undefined ? 'USD' : undefined);
  const usd = toUsd(amount, currency, fx);
  const prizeBlob = `${it.prizeText ?? ''} ${it.description ?? ''}`;

  const audience = inferAudience(it);
  const domains = inferDomains(it);
  const tier = inferTier(it, domains, usd, audience);
  const mode = inferMode(it);

  const countryCode = countryCodeFrom(it.country, it.locationText);
  const locText = it.locationText && !/^(online|virtual|remote|digital|worldwide|global|anywhere)\b/i.test(it.locationText.trim())
    ? it.locationText
    : undefined;
  const hasPlace = Boolean(locText || it.city || countryCode || it.country);
  const location = hasPlace
    ? {
        text: locText ?? ([it.city, it.country].filter(Boolean).join(', ') || undefined),
        city: it.city,
        country: countryName(countryCode) ?? it.country,
        countryCode,
        continent: continentOf(countryCode),
      }
    : undefined;

  // ---- trust checks ----
  const checks: string[] = ['trusted-platform'];
  let score = 40;
  const url = it.registrationUrl ?? it.url;
  if (/^https:\/\//.test(url)) {
    checks.push('https-link');
    score += 10;
  }
  const hasDates = Boolean(dates.start || dates.end || dates.registrationEnd);
  const sane =
    hasDates &&
    (!dates.start || !dates.end || (Date.parse(dates.end) >= Date.parse(dates.start) &&
      Date.parse(dates.end) - Date.parse(dates.start) < 400 * DAY));
  if (sane) {
    checks.push('dates-published');
    score += 20;
  }
  if (it.organizer) {
    checks.push('organizer-named');
    score += 15;
  }
  if (it.organizerVerified) {
    checks.push('organizer-verified');
    score += 10;
  }
  if (it.fee !== 'paid') {
    checks.push('no-entry-fee');
    score += 5;
  }
  const level = sane && it.organizer && it.fee !== 'paid' ? 'verified' : 'listed';

  const ok: Hackathon = {
      id,
      title: it.title.replace(/\s+/g, ' ').trim(),
      url: it.url,
      registrationUrl: url,
      source,
      sources: [source],
      organizer: it.organizer?.trim() || undefined,
      organizerUrl: it.organizerUrl,
      description: trimText(it.description?.replace(/^(?:overview|about(?: the)?(?: event| hackathon| challenge)?|description)\s*[:\-–]?\s+/i, ''), MAX_DESC),
      image: it.image,
      kind: inferKind(it),
      mode,
      location,
      dates,
      status,
      prize: {
        text: trimText(it.prizeText, 140),
        amount,
        currency,
        usd,
        hasCash: (amount ?? 0) > 0,
        hasGoodies: hasGoodies(prizeBlob),
        hasJobs: hasJobs(prizeBlob),
      },
      audience,
      eligibility: trimText(it.eligibilityText, 300),
      tier,
      domains,
      tags: [...new Set((it.tags ?? []).map((t) => t.trim()).filter(Boolean))].slice(0, 12),
      team: it.teamMin || it.teamMax ? { min: it.teamMin, max: it.teamMax } : undefined,
      fee: it.fee ?? 'unknown',
      participants: it.participants,
      trust: { level, checks, score: Math.min(100, score) },
      firstSeen: nowIso,
      updatedAt: nowIso,
  };
  if (it.description) fullText.set(ok, stripLong(it.description));
  return { ok };
}

// ---------- de-duplication across sources ----------

const PRIORITY: SourceId[] = [
  'curated', 'sih', 'mlh', 'devfolio', 'devpost', 'unstop', 'ethglobal', 'dorahacks', 'hackerearth',
  'kaggle', 'hack2skill', 'hackindia', 'reskilll', 'internshala', 'openhackathons', 'allhackathons',
];

const titleKey = (t: string) =>
  t
    .toLowerCase()
    .replace(/\b(20\d\d|'\d\d)\b/g, ' ')
    .replace(/\b(hackathon|hack|the|edition|season|online|virtual)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();

const closeDates = (a: Hackathon, b: Hackathon) => {
  const da = Date.parse(a.dates.start ?? a.dates.end ?? '');
  const db = Date.parse(b.dates.start ?? b.dates.end ?? '');
  if (Number.isNaN(da) || Number.isNaN(db)) return true;
  return Math.abs(da - db) <= 4 * DAY;
};

/** Merge records that describe the same event. The higher-priority source wins; gaps are filled from the rest. */
/** The event page without scheme, "www.", query or trailing slash: two listings with the same page are one event. */
function urlKey(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return '';
  }
}

function merge(twin: Hackathon, h: Hackathon) {
  twin.sources = [...new Set([...twin.sources, h.source])];
  twin.description ??= h.description;
  twin.image ??= h.image;
  twin.organizer ??= h.organizer;
  twin.location ??= h.location;
  twin.participants ??= h.participants;
  if (!twin.prize.amount && h.prize.amount) twin.prize = h.prize;
  twin.tags = [...new Set([...twin.tags, ...h.tags])].slice(0, 12);
  twin.domains = [...new Set([...twin.domains, ...h.domains])].filter((d, _, all) => d !== 'open-innovation' || all.length === 1);
  if (twin.audience.includes('open') && !h.audience.includes('open')) twin.audience = h.audience;
  if (!twin.trust.checks.includes('multi-source')) {
    twin.trust.checks.push('multi-source');
    twin.trust.score = Math.min(100, twin.trust.score + 10);
  }
}

export function dedupe(items: Hackathon[]): Hackathon[] {
  const sorted = [...items].sort((a, b) => PRIORITY.indexOf(a.source) - PRIORITY.indexOf(b.source));
  const groups = new Map<string, Hackathon[]>();
  // A page shared by two sources is the same event even when the titles differ ("Codegeist 2026" and its full tagline).
  const byPage = new Map<string, Hackathon>();
  const out: Hackathon[] = [];
  for (const h of sorted) {
    const page = urlKey(h.url);
    const samePage = page.includes('/') || page.split('.').length > 2 ? byPage.get(page) : undefined;
    if (samePage && samePage.source !== h.source && closeDates(samePage, h)) {
      merge(samePage, h);
      continue;
    }
    const key = titleKey(h.title);
    if (key.length < 4) {
      out.push(h);
      if (page) byPage.set(page, h);
      continue;
    }
    const bucket = groups.get(key) ?? [];
    const twin = bucket.find((x) => x.source !== h.source && closeDates(x, h));
    if (twin) {
      merge(twin, h);
      continue;
    }
    bucket.push(h);
    groups.set(key, bucket);
    out.push(h);
    if (page && !byPage.has(page)) byPage.set(page, h);
  }
  return out;
}
