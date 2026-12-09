// Geocoding with a committed cache (data/geocache.json) so each place is looked up once.
// Uses OpenStreetMap Nominatim, at most 1 request per second, per its usage policy.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { countries, continents } from 'countries-list';
import { sleep } from './http.ts';

export interface Place {
  lat: number;
  lng: number;
  city?: string;
  country?: string;
  countryCode?: string;
}

const CACHE_FILE = 'data/geocache.json';
const cache: Record<string, Place | null> = existsSync(CACHE_FILE)
  ? JSON.parse(readFileSync(CACHE_FILE, 'utf8'))
  : {};
let lookups = 0;
let lastCall = 0;
const MAX_LOOKUPS_PER_RUN = Number(process.env.GEOCODE_LIMIT ?? 600);

const ALIASES: Record<string, string> = {
  usa: 'US', 'u.s.a.': 'US', 'united states of america': 'US', us: 'US', america: 'US',
  uk: 'GB', 'u.k.': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'great britain': 'GB',
  uae: 'AE', 'south korea': 'KR', korea: 'KR', 'republic of korea': 'KR', russia: 'RU',
  vietnam: 'VN', 'viet nam': 'VN', 'czech republic': 'CZ', czechia: 'CZ', turkey: 'TR', türkiye: 'TR',
  'hong kong': 'HK', taiwan: 'TW', 'the netherlands': 'NL', holland: 'NL', bharat: 'IN',
};
const NAME_TO_CODE = new Map<string, string>();
for (const [code, c] of Object.entries(countries)) NAME_TO_CODE.set(c.name.toLowerCase(), code);
for (const [alias, code] of Object.entries(ALIASES)) NAME_TO_CODE.set(alias, code);

/** "Bengaluru, Karnataka, India" -> "IN". Checks the last comma part first. */
export function countryCodeFrom(...parts: (string | undefined)[]): string | undefined {
  const tokens = parts
    .filter(Boolean)
    .flatMap((p) => p!.split(/[,|/]/))
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .reverse();
  for (const t of tokens) {
    // Two-letter parts are skipped on purpose: "CA", "IN", "PA" are US states as often as countries.
    const hit = NAME_TO_CODE.get(t);
    if (hit && t.length > 2) return hit;
  }
  return undefined;
}

export function countryName(code: string | undefined): string | undefined {
  return code ? (countries as Record<string, { name: string }>)[code]?.name : undefined;
}

export function continentOf(code: string | undefined): string | undefined {
  if (!code) return undefined;
  const c = (countries as Record<string, { continent: keyof typeof continents }>)[code];
  return c ? continents[c.continent] : undefined;
}

const keyOf = (q: string) => q.toLowerCase().replace(/\s+/g, ' ').trim();

export async function geocode(query: string): Promise<Place | null> {
  const key = keyOf(query);
  if (!key) return null;
  if (key in cache) return cache[key];
  if (lookups >= MAX_LOOKUPS_PER_RUN) return null;
  lookups++;
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=en&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { 'user-agent': 'hackathon-finder/0.1 (open-source static site; weekly cached lookups)' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null; // do not cache transient failures
    const arr = (await res.json()) as {
      lat: string;
      lon: string;
      address?: { city?: string; town?: string; village?: string; state?: string; country?: string; country_code?: string };
    }[];
    const hit = arr[0];
    const place: Place | null = hit
      ? {
          lat: Number(Number(hit.lat).toFixed(4)),
          lng: Number(Number(hit.lon).toFixed(4)),
          city: hit.address?.city ?? hit.address?.town ?? hit.address?.village ?? hit.address?.state,
          country: hit.address?.country,
          countryCode: hit.address?.country_code?.toUpperCase(),
        }
      : null;
    cache[key] = place;
    return place;
  } catch {
    return null;
  }
}

export function saveGeoCache() {
  const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(CACHE_FILE, JSON.stringify(sorted, null, 1));
}

export const geoStats = () => ({ lookups, cached: Object.keys(cache).length });
