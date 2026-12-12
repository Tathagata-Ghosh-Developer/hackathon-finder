// Runs every source collector, normalises, de-duplicates, geocodes and writes the site data.
// Usage: node scripts/collect.ts [sourceId ...]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SOURCE_IDS, type CollectedItem, type Hackathon, type Meta, type SourceHealth, type SourceId } from '../shared/types.ts';
import { enrich, type EnrichReport } from './lib/ai.ts';
import { verifyRounds, type RoundCheck } from './lib/rounds.ts';
import { attachPastEditions } from './lib/past.ts';
import { checkLinks } from './lib/linkcheck.ts';
import { loadFx } from './lib/fx.ts';
import { continentOf, countryName, geocode, geoStats, saveGeoCache } from './lib/geo.ts';
import { dedupe, fullText, normalize, sponsorMerges, statusOf, type Dropped } from './lib/normalize.ts';
import { validateItem } from './lib/validate.ts';

const OUT_DIR = 'public/data';
const OUT = `${OUT_DIR}/hackathons.json`;
const META = `${OUT_DIR}/meta.json`;
const SOURCE_TIMEOUT_MS = 6 * 60_000;

const only = process.argv.slice(2) as SourceId[];
const nowIso = new Date().toISOString();
const now = Date.parse(nowIso);

const previous: Hackathon[] = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const prevById = new Map(previous.map((h) => [h.id, h]));
const prevMeta: Meta | undefined = existsSync(META) ? JSON.parse(readFileSync(META, 'utf8')) : undefined;

const available = new Set(readdirSync('scripts/sources').filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3)));
const sources = SOURCE_IDS.filter((s) => available.has(s) && (!only.length || only.includes(s)));

const fx = await loadFx();
console.log(`fx: ${fx.date}; sources: ${sources.join(', ')}`);

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${label}: timed out after ${ms / 1000}s`)), ms)),
  ]);
}

const health: SourceHealth[] = [];
const collected: Hackathon[] = [];
const dropped: Dropped[] = [];

await Promise.all(
  sources.map(async (source) => {
    const t0 = Date.now();
    try {
      const mod = (await import(`./sources/${source}.ts`)) as { collect: () => Promise<CollectedItem[]> };
      const raw = await withTimeout(mod.collect(), SOURCE_TIMEOUT_MS, source);
      if (!raw.length) throw new Error(`${source}: returned 0 items`);
      let n = 0;
      for (const it of raw) {
        const errs = validateItem(it);
        if (errs.length) {
          dropped.push({ id: `${source}:${it.sourceId}`, reason: `invalid: ${errs[0]}` });
          continue;
        }
        const r = normalize(it, source, fx, nowIso);
        if ('drop' in r) dropped.push(r.drop);
        else {
          collected.push(r.ok);
          n++;
        }
      }
      health.push({ source, ok: true, count: n, ms: Date.now() - t0 });
      console.log(`  ok   ${source.padEnd(15)} ${String(n).padStart(4)} kept / ${raw.length} raw  ${Date.now() - t0}ms`);
    } catch (e) {
      // Reuse the last good records of this source, re-checked against today's date.
      const stale = previous
        .filter((h) => h.source === source)
        .map((h) => ({ ...h, status: statusOf(h.dates, now) }))
        .filter((h) => h.status !== 'closed');
      collected.push(...stale);
      const error = (e as Error).message?.slice(0, 300) ?? String(e);
      health.push({ source, ok: false, count: stale.length, ms: Date.now() - t0, error, stale: stale.length > 0 });
      console.log(`  FAIL ${source.padEnd(15)} reused ${stale.length} stale  (${error})`);
    }
  }),
);

// Sources not run this time (filtered by argv) keep their previous data.
if (only.length) {
  for (const h of previous) if (!only.includes(h.source)) collected.push({ ...h, status: statusOf(h.dates, now) });
  for (const s of prevMeta?.sources ?? []) if (!only.includes(s.source)) health.push(s);
}

let items = dedupe(collected.filter((h) => h.status !== 'closed'));
for (const m of sponsorMerges) console.log(`merged across sources by organiser or dates: ${m}`);

// Keep first-seen dates stable across runs.
for (const h of items) {
  const prev = prevById.get(h.id);
  if (prev) h.firstSeen = prev.firstSeen;
}

// Drop listings whose registration page is gone (404/410 or the host no longer exists).
const links = await checkLinks(items, prevById);
items = links.alive;
for (const d of links.report.dead) dropped.push({ id: d.id, reason: `dead link ${d.status || 'no host'}: ${d.url}` });
console.log(`links: checked ${links.report.checked}, reused ${links.report.reused}, dead ${links.report.dead.length}, unsure ${links.report.unsure}`);

// Previous editions from Devpost, so tips can cite what actually won before.
const past = await attachPastEditions(items, prevById);
console.log(`past editions: ${JSON.stringify(past)}`);

// AI notes from OpenRouter's free models: reused for unchanged listings, fetched for new ones within the daily budget.
const ai: EnrichReport = await enrich(items, prevById);
// Rounds for the quest route: only stages whose name and date the listing text states, with the quote as proof.
const rounds: RoundCheck = { proposed: 0, verified: 0 };
for (const h of items) {
  const verified = verifyRounds(h, fullText.get(h) ?? h.description ?? '', rounds);
  if (verified.length) h.rounds = verified;
  else delete h.rounds;
}
console.log(`rounds: ${JSON.stringify(rounds)}`);
// A listing whose own dated schedule ends with results, winners or a finale that is already over has finished,
// even when its platform still shows registration open (Unstop keeps the registration date as the end).
items = items.filter((h) => {
  const last = h.rounds?.[h.rounds.length - 1];
  const lastDay = last ? Date.parse(last.end ?? last.start ?? '') : NaN;
  const over = !Number.isNaN(lastDay) && lastDay + 86_400_000 < Date.parse(nowIso) && /winner|result|finale|final\b|award|closing/i.test(last!.name);
  const eventAfter = h.dates.end && Date.parse(h.dates.end) > lastDay + 2 * 86_400_000 && h.dates.end !== h.dates.registrationEnd;
  if (over && !eventAfter) {
    dropped.push({ id: h.id, reason: `ended: its schedule finished with "${last!.name}" on ${last!.end ?? last!.start}` });
    return false;
  }
  return true;
});
for (const h of items) {
  if (!h.ai) continue;
  // The model reads the whole listing, so its labels replace the keyword rules when it gives them.
  if (h.ai.audience.length) h.audience = h.ai.audience;
  if (h.ai.tier) h.tier = h.ai.tier;
  if (h.ai.domains.length) h.domains = h.ai.domains;
  if (!h.trust.checks.includes('ai-labelled')) h.trust.checks.push('ai-labelled');
  // A fee written in the description but missing from the platform's fee field: correct the field.
  if (h.ai.flags.includes('pay-to-enter') && h.fee !== 'paid') {
    h.fee = 'paid';
    h.trust.checks = h.trust.checks.filter((c) => c !== 'no-entry-fee');
    h.trust.level = 'listed';
  }
  if (h.ai.flags.some((f) => f === 'pay-to-enter' || f === 'guaranteed-job-claim')) {
    h.trust.level = 'listed';
    h.trust.score = Math.max(0, h.trust.score - 25);
    if (!h.trust.checks.includes('ai-flagged')) h.trust.checks.push('ai-flagged');
  }
}
console.log(`ai: ${JSON.stringify(ai)}`);

// Geocode in-person and hybrid events.
for (const h of items) {
  if (h.mode === 'online' || !h.location) continue;
  if (h.location.lat !== undefined) continue;
  // Full venue strings often fail; fall back to "city, country" and then to the last parts of the address.
  const parts = (h.location.text ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const queries = [
    h.location.text,
    [h.location.city, h.location.country].filter(Boolean).join(', '),
    parts.slice(-3).join(', '),
    parts.slice(-2).join(', '),
    h.location.country,
  ].filter((q, i, all): q is string => Boolean(q) && all.indexOf(q) === i);
  let p: Awaited<ReturnType<typeof geocode>> = null;
  for (const q of queries) {
    p = await geocode(q);
    if (p) break;
  }
  if (!p) continue;
  h.location.lat = p.lat;
  h.location.lng = p.lng;
  h.location.city ??= p.city;
  if (p.countryCode) {
    h.location.countryCode = p.countryCode;
    h.location.country = countryName(p.countryCode) ?? p.country;
    h.location.continent = continentOf(p.countryCode);
  }
}
saveGeoCache();

// Visitor verdicts from the ratings API (worker/): reports from three or more distinct networks move a listing's trust level.
const ratingsApi = process.env.RATINGS_API?.replace(/\/$/, '');
if (ratingsApi) {
  try {
    const res = await fetch(`${ratingsApi}/summary`, { signal: AbortSignal.timeout(20_000) });
    const summary = (await res.json()) as Record<string, { legit: number; suspicious: number; n: number }>;
    let flagged = 0;
    for (const h of items) {
      const s = summary[h.id];
      if (!s) continue;
      if (s.suspicious >= 3 && s.suspicious > s.legit) {
        h.trust.checks.push('community-flagged');
        h.trust.level = 'listed';
        h.trust.score = Math.max(0, h.trust.score - 30);
        flagged++;
      } else if (s.legit >= 3 && s.legit > s.suspicious * 2) {
        h.trust.checks.push('community-confirmed');
        h.trust.score = Math.min(100, h.trust.score + 10);
      }
    }
    console.log(`ratings: ${Object.keys(summary).length} rated, ${flagged} flagged by visitors`);
  } catch (e) {
    console.log(`ratings: unavailable (${(e as Error).message})`);
  }
}

const rank: Record<string, number> = { ongoing: 0, open: 1, upcoming: 2 };
const deadline = (h: Hackathon) => Date.parse(h.dates.registrationEnd ?? h.dates.end ?? h.dates.start ?? '9999-12-31');
items = items.sort((a, b) => rank[a.status] - rank[b.status] || deadline(a) - deadline(b));

const meta: Meta = {
  generatedAt: nowIso,
  total: items.length,
  sources: health.sort((a, b) => a.source.localeCompare(b.source)),
  fx: { base: 'USD', date: fx.date, rates: Object.fromEntries(['INR', 'EUR', 'GBP'].map((c) => [c, fx.rates[c]])) },
  links: { checked: links.report.checked, reused: links.report.reused, dead: links.report.dead.length, unsure: links.report.unsure },
  past,
  rounds,
  ai,
};

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT, JSON.stringify(items));
writeFileSync(META, JSON.stringify(meta, null, 2));
mkdirSync('data', { recursive: true });
writeFileSync('data/dropped.json', JSON.stringify(dropped.filter((d) => d.reason !== 'closed'), null, 1));

const byReason = dropped.reduce<Record<string, number>>((acc, d) => {
  const k = d.reason.split(':')[0];
  acc[k] = (acc[k] ?? 0) + 1;
  return acc;
}, {});
console.log(`\nwrote ${items.length} hackathons (${collected.length} before de-dup); dropped: ${JSON.stringify(byReason)}`);
console.log(`geocoder: ${JSON.stringify(geoStats())}`);
