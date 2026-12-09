import { countries } from 'countries-list';
import type { Audience, CollectedItem, Mode } from '../../shared/types.ts';
import { absUrl, fetchText, sleep, toIso } from '../lib/http.ts';

// mlh.io now redirects to www.mlh.com. The site is an Inertia.js app: the first
// page embeds its props as JSON, later pages come from Inertia partial reloads.
const BASE = 'https://www.mlh.com';
const MAX_PAGES = 20;
const MAX_ITEMS = 2000;
const DELAY_MS = 1100;

interface MlhEvent {
  id: string;
  slug?: string;
  name?: string;
  status?: string;
  startsAt?: string | null;
  endsAt?: string | null;
  url?: string | null;
  location?: string | null;
  formatType?: string | null;
  formatLabel?: string | null;
  backgroundUrl?: string | null;
  logoUrl?: string | null;
  websiteUrl?: string | null;
  customFields?: { underserved_types?: string[]; hackathon_focus?: string[] } | null;
  venueAddress?: { city?: string | null; state?: string | null; country?: string | null } | null;
  organizationName?: string | null;
}

interface ScrollProp {
  nextPage?: number | null;
}

interface InertiaPage {
  component?: string;
  version?: string;
  url?: string;
  props?: { upcomingEvents?: MlhEvent[]; eventsUrl?: string };
  scrollProps?: { upcomingEvents?: ScrollProp };
}

let lastRequest = 0;
async function polite(): Promise<void> {
  const wait = lastRequest + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();
}

function pageFromHtml(html: string): InertiaPage {
  const m = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('mlh: no Inertia page data in HTML');
  return JSON.parse(m[1]) as InertiaPage;
}

async function loadHtmlPage(url: string): Promise<InertiaPage> {
  await polite();
  return pageFromHtml(await fetchText(url));
}

async function loadNextPage(path: string, page: number, first: InertiaPage): Promise<InertiaPage> {
  const url = `${BASE}${path}?upcoming_page=${page}`;
  if (first.version && first.component) {
    try {
      await polite();
      const text = await fetchText(url, {
        retries: 1,
        headers: {
          accept: 'text/html, application/xhtml+xml',
          'x-inertia': 'true',
          'x-inertia-version': first.version,
          'x-inertia-partial-component': first.component,
          'x-inertia-partial-data': 'upcomingEvents',
          'x-requested-with': 'XMLHttpRequest',
        },
      });
      return JSON.parse(text) as InertiaPage;
    } catch {
      // version mismatch or other change: fall back to the full HTML page
    }
  }
  return loadHtmlPage(url);
}

async function seasonEvents(path: string, first: InertiaPage): Promise<MlhEvent[]> {
  const events: MlhEvent[] = [...(first.props?.upcomingEvents ?? [])];
  let next = first.scrollProps?.upcomingEvents?.nextPage ?? null;
  for (let i = 0; next && i < MAX_PAGES && events.length < MAX_ITEMS; i++) {
    const page = await loadNextPage(path, next, first);
    const batch = page.props?.upcomingEvents ?? [];
    if (!batch.length) break;
    events.push(...batch);
    next = page.scrollProps?.upcomingEvents?.nextPage ?? null;
  }
  return events;
}

function modeOf(e: MlhEvent): Mode | undefined {
  const f = `${e.formatType ?? ''} ${e.formatLabel ?? ''}`.toLowerCase();
  if (f.includes('hybrid')) return 'hybrid';
  if (/digital|online|virtual/.test(f)) return 'online';
  if (/physical|in person|in-person/.test(f)) return 'offline';
  return undefined;
}

function countryName(code: string | null | undefined): string | undefined {
  if (!code) return undefined;
  const c = countries[code.toUpperCase() as keyof typeof countries];
  return c?.name;
}

function toItem(e: MlhEvent): CollectedItem | undefined {
  const title = e.name?.trim();
  if (!title || !e.slug) return undefined;
  const mode = modeOf(e);
  const focus = (e.customFields?.hackathon_focus ?? []).map((t) => t.trim()).filter(Boolean);
  const underserved = (e.customFields?.underserved_types ?? []).map((t) => t.trim()).filter(Boolean);

  const item: CollectedItem = {
    sourceId: e.id,
    title,
    url: `${BASE}/events/${encodeURIComponent(e.slug)}`,
    kind: 'hackathon',
  };
  const reg = absUrl(e.websiteUrl, BASE);
  if (reg) item.registrationUrl = reg;
  if (e.organizationName?.trim()) item.organizer = e.organizationName.trim();
  const image = absUrl(e.backgroundUrl, BASE) ?? absUrl(e.logoUrl, BASE);
  if (image) item.image = image;
  if (mode) item.mode = mode;

  if (mode !== 'online') {
    const country = countryName(e.venueAddress?.country);
    const loc = e.location?.replace(/\s+/g, ' ').trim();
    if (loc) item.locationText = country && !loc.includes(country) ? `${loc}, ${country}` : loc;
    if (e.venueAddress?.city?.trim()) item.city = e.venueAddress.city.trim();
    if (country) item.country = country;
  }

  const start = toIso(e.startsAt);
  const end = toIso(e.endsAt);
  if (start) item.start = start;
  if (end) item.end = end;
  if (focus.length) item.tags = focus;
  if (focus.some((t) => /^beginner/i.test(t))) item.levelHint = 'beginner';
  if (underserved.length) item.eligibilityText = underserved.join(', ');

  const audience: Audience[] = [];
  if (underserved.some((t) => /high school students only/i.test(t))) audience.push('high-school');
  if (audience.length) item.audienceHints = audience;
  return item;
}

export async function collect(): Promise<CollectedItem[]> {
  // /events redirects to the current season, so the season label is never hard-coded.
  const first = await loadHtmlPage(`${BASE}/events`);
  const path = first.props?.eventsUrl ?? first.url?.split('?')[0];
  if (!path || !Array.isArray(first.props?.upcomingEvents)) {
    throw new Error('mlh: unexpected page shape (no upcomingEvents)');
  }

  const events = await seasonEvents(path, first);

  // Around the season changeover the next season may already list events.
  const season = Number(path.match(/seasons\/(\d{4})/)?.[1]);
  if (season) {
    const nextPath = `/seasons/${season + 1}/events`;
    try {
      const nextFirst = await loadHtmlPage(`${BASE}${nextPath}`);
      if (nextFirst.props?.eventsUrl === nextPath || nextFirst.url?.startsWith(nextPath)) {
        events.push(...(await seasonEvents(nextPath, nextFirst)));
      }
    } catch {
      // next season not published yet
    }
  }

  const now = new Date().toISOString();
  const seen = new Set<string>();
  const items: CollectedItem[] = [];
  for (const e of events) {
    if (!e?.id || seen.has(e.id)) continue;
    seen.add(e.id);
    if (e.status && /ended|cancel|past/i.test(e.status)) continue;
    const item = toItem(e);
    if (!item) continue;
    if (item.end && item.end < now) continue;
    items.push(item);
  }
  if (events.length && !items.length) throw new Error('mlh: events returned but none parsed');
  return items;
}
