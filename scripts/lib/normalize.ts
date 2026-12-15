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
  // A date without a time lasts the whole day, until 23:59 in UTC-12, the same rule as the site (src/lib/format.ts deadlineMs).
  const until = (s?: string) => {
    if (!s) return undefined;
    const ms = Date.parse(s);
    const dateOnly = !s.includes('T') || /T00:00(:00(\.000)?)?(Z|\+00:00)$/.test(s);
    return dateOnly ? ms + DAY + 12 * 3_600_000 - 1 : ms;
  };
  const start = t(d.start);
  const end = until(d.end) ?? (start !== undefined ? start + 2 * DAY : undefined);
  const regStart = t(d.registrationStart);
  const regEnd = until(d.registrationEnd);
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
  // Kaggle's evergreen "getting started" competitions (Titanic, Digit Recognizer) run for years with no deadline that
  // matters; they are practice, not events, and would otherwise fill "Live now".
  if (source === 'kaggle' && it.start && it.end && Date.parse(it.end) - Date.parse(it.start) > 2 * 365 * DAY) {
    return { drop: { id, reason: 'evergreen practice competition' } };
  }

  const dates = {
    registrationStart: it.registrationStart,
    registrationEnd: it.registrationEnd,
    start: it.start,
    // Some platforms (Unstop) put the registration deadline in the end field when no event date is set;
    // that is not when the event ends, so it is left out rather than shown as a finale.
    end: !it.start && it.end && it.registrationEnd && Date.parse(it.end) === Date.parse(it.registrationEnd) ? undefined : it.end,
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

// The event's name without year, edition marks or a subtitle: "HackCrypt 2.0: Beyond the Red Line" and
// "HackCrypt 2.0 – Beyond the Red Line 2027" share "hackcrypt20"; "TechFiesta'27" and "TechFiesta ’27" share "techfiesta".
export const titleKey = (t: string) =>
  t
    .toLowerCase()
    .split(/\s[:|–—@-]\s|:\s/)[0]
    .replace(/\b20\d\d\s*[–—-]\s*\d{2,4}\b/g, ' ')
    .replace(/(^|\s)(20\d\d|['’‘]\d\d)(?=\s|$)/g, ' ')
    .replace(/\s\d{1,2}\s*$/, ' ')
    .replace(/['’‘]\d\d\b/g, ' ')
    .replace(/\b(hackathon|hack|the|edition|season|online|virtual)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();

/** A year or edition in the title ("’27", "2027", "3.0", "Edition 01") pins one edition, so its listings may differ by weeks. */
const editionOf = (t: string) => /(['’‘]\d\d\b|\b20\d\d\b|\b\d+\.\d\b|\bedition\s*\d+)/i.test(t);

const closeDates = (a: Hackathon, b: Hackathon) => {
  // Compare every date one listing has with every date the other has; platforms fill different fields.
  const ds = (h: Hackathon) => [h.dates.start, h.dates.end, h.dates.registrationEnd].map((s) => Date.parse(s ?? '')).filter((n) => !Number.isNaN(n));
  const da = ds(a);
  const db = ds(b);
  if (!da.length || !db.length) return true;
  const gap = Math.min(...da.flatMap((x) => db.map((y) => Math.abs(x - y))));
  return gap <= (editionOf(a.title) && editionOf(b.title) ? 75 : 4) * DAY;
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

/** Platform home pages are shared by every event on them; any other page or domain belongs to one event. */
const PLATFORM_ROOTS = /^(devpost\.com|unstop\.com|devfolio\.co|dorahacks\.io|ethglobal\.com|hackerearth\.com|kaggle\.com|hack2skill\.com|reskilll\.com|internshala\.com|mlh\.io|lu\.ma|luma\.com|forms\.gle|docs\.google\.com|bit\.ly|linktr\.ee)$/;
const specific = (k: string) => !!k && !PLATFORM_ROOTS.test(k) && !/^(docs\.google\.com|forms\.gle)\//.test(k);

/** Words too common in organiser names and titles to identify anything. */
const GENERIC = new Set(
  'the of and for in at by on a an university college institute institution school society club team department dept indian india national international global foundation association group community hack hackathon hackathons challenge competition edition season online virtual summit fest tech technology technologies ai'.split(' '),
);
const words = (s?: string) => (s?.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !GENERIC.has(w) && !/^\d+$/.test(w));

/** Organiser's first distinctive word + end day + prize: the same competition listed under two titles. */
function sponsorKey(h: Hackathon): string | undefined {
  const org = words(h.organizer)[0];
  const end = h.dates.end?.slice(0, 10);
  const usd = h.prize.usd ?? 0;
  return org && end && usd >= 1000 ? `${org}|${end}|${Math.round(usd)}` : undefined;
}

/** The two titles must share two distinctive words ("agent", "physical"), or one rare long word ("technika"). */
function titlesOverlap(a: Hackathon, b: Hackathon): boolean {
  const wa = new Set(words(a.title).map((w) => w.slice(0, 6)));
  const shared = words(b.title).filter((w) => wa.has(w.slice(0, 6)));
  return shared.length >= 2 || shared.some((w) => w.length >= 6);
}

/** Same start and end day, or same registration close and prize: two more ways one event shows up twice. */
const dayOf = (s?: string) => s?.slice(0, 10);
function sameWindowKey(h: Hackathon): string | undefined {
  return h.dates.start && h.dates.end ? `w|${dayOf(h.dates.start)}|${dayOf(h.dates.end)}` : undefined;
}
function sameCloseKey(h: Hackathon): string | undefined {
  const usd = h.prize.usd ?? 0;
  return h.dates.registrationEnd && usd > 0 ? `c|${dayOf(h.dates.registrationEnd)}|${Math.round(usd)}` : undefined;
}

/** Merges made by the organiser rule, printed by collect.ts so each one can be checked. */
export const sponsorMerges: string[] = [];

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
  const bySponsor = new Map<string, Hackathon>();
  const byDates = new Map<string, Hackathon[]>();
  const remember = (h: Hackathon) => {
    for (const k of [urlKey(h.url), urlKey(h.registrationUrl)]) if (specific(k) && !byPage.has(k)) byPage.set(k, h);
  };
  const out: Hackathon[] = [];
  for (const h of sorted) {
    const page = urlKey(h.url);
    const reg = urlKey(h.registrationUrl);
    const samePage = [page, reg].map((k) => (specific(k) ? byPage.get(k) : undefined)).find((x) => x && x.source !== h.source && closeDates(x, h));
    if (samePage) {
      merge(samePage, h);
      continue;
    }
    // Same organiser, same end day and the same prize: one competition listed under two names.
    const sig = sponsorKey(h);
    const sameSponsor = sig ? bySponsor.get(sig) : undefined;
    if (sameSponsor && sameSponsor.source !== h.source && titlesOverlap(sameSponsor, h)) {
      sponsorMerges.push(`${sameSponsor.id} "${sameSponsor.title}" + ${h.id} "${h.title}"`);
      merge(sameSponsor, h);
      continue;
    }
    if (sig) bySponsor.set(sig, h);
    // Organiser names often differ between platforms; matching dates (or close and prize) plus title words still say "same event".
    let twinByDates: Hackathon | undefined;
    for (const k of [sameWindowKey(h), sameCloseKey(h)]) {
      if (!k) continue;
      const other = (byDates.get(k) ?? []).find((x) => x.source !== h.source && titlesOverlap(x, h));
      if (other) twinByDates = other;
    }
    if (twinByDates) {
      sponsorMerges.push(`${twinByDates.id} "${twinByDates.title}" + ${h.id} "${h.title}" (same dates)`);
      merge(twinByDates, h);
      continue;
    }
    for (const k of [sameWindowKey(h), sameCloseKey(h)]) if (k) byDates.set(k, [...(byDates.get(k) ?? []), h]);
    const key = titleKey(h.title);
    if (key.length < 4) {
      out.push(h);
      remember(h);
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
    remember(h);
  }
  return out;
}
