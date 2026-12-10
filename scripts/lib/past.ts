// Previous editions of a hackathon series, from Devpost: what was built, what won, and with which tools.
// Matching is strict (same series name once years and edition numbers are removed), so an unrelated event
// is never attributed. Results live on each listing and are re-checked every 14 days.
import * as cheerio from 'cheerio';
import type { Hackathon, PastEdition, PastWinner } from '../../shared/types.ts';
import { fetchJson, fetchText, sleep, stripHtml } from './http.ts';

const RECHECK_DAYS = 14;
const MAX_SERIES_PER_RUN = Number(process.env.PAST_MAX_SERIES ?? 40);
const EDITIONS = 2;
const WINNERS = 6;
const TECH_LOOKUPS = 3;
const SOURCES = new Set(['devpost', 'mlh', 'curated']);

let last = 0;
async function polite<T>(fn: () => Promise<T>): Promise<T> {
  const wait = last + 1_000 - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  return fn();
}

const ROMAN = /\b(?=[mdclxvi]{2,}\b)m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})\b/gi;

/** "TreeHacks 2027" and "TreeHacks 2025" share the key "treehacks"; "PennApps XXVII" becomes "pennapps". */
export function seriesKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(19|20)\d\d\b|'\d\d\b/g, ' ')
    .replace(ROMAN, ' ')
    .replace(/\b(season|edition|ed\.|v)\s*\d+\b|\b\d+(st|nd|rd|th)?\b/g, ' ')
    .replace(/[^a-z]+/g, '')
    .trim();
}

/** Words to search Devpost with: the title without years and edition numbers. */
const searchTerms = (title: string) =>
  title.replace(/\(.*?\)/g, ' ').replace(/\b(19|20)\d\d\b|'\d\d\b/g, ' ').replace(ROMAN, ' ').replace(/\b\d+(st|nd|rd|th)?\b/g, ' ').replace(/\s+/g, ' ').trim();

interface DevpostListing {
  title: string;
  url: string;
  submission_period_dates?: string;
  registrations_count?: number;
  prize_amount?: string;
  winners_announced?: boolean;
}

async function gallery(url: string): Promise<{ projects?: number; winners: PastWinner[] }> {
  const html = await polite(() => fetchText(`${url.replace(/\/$/, '')}/project-gallery`, { retries: 1 }));
  const $ = cheerio.load(html);
  const info = $('.pagination-info .items_info').text().replace(/\s+/g, ' ');
  const total = info.match(/of\s+([\d,]+)/)?.[1];
  const winners: PastWinner[] = [];
  $('.gallery-item').each((_, el) => {
    if (winners.length >= WINNERS) return;
    const item = $(el);
    if (!item.find('img.winner').length) return;
    const link = item.find('a.link-to-software').attr('href');
    let awards: string[] = [];
    const ld = item.find('script[type="application/ld+json"]').html();
    if (ld) {
      try {
        const data = JSON.parse(ld.replace(/�/g, '-')) as { award?: string[] };
        awards = (data.award ?? [])
          .map((a) => a.replace(/^Winner,\s*/i, '').replace(/\s+[-–—]\s+[^-–—]+$/, '').trim())
          .filter(Boolean)
          .slice(0, 3);
      } catch {
        // award list is optional
      }
    }
    winners.push({
      name: item.find('h5').first().text().trim(),
      url: link ?? '',
      tagline: item.find('p.tagline').first().text().replace(/\s+/g, ' ').trim().slice(0, 200),
      awards,
      tech: [],
    });
  });
  // Tools used by the top winners, read from each project page's "Built with" list.
  for (const w of winners.slice(0, TECH_LOOKUPS)) {
    if (!/^https:\/\/devpost\.com\/software\//.test(w.url)) continue;
    try {
      const page = await polite(() => fetchText(w.url, { retries: 0, timeoutMs: 20_000 }));
      const $$ = cheerio.load(page);
      w.tech = $$('#built-with .cp-tag')
        .map((_, t) => $$(t).text().trim().toLowerCase())
        .get()
        .filter(Boolean)
        .slice(0, 12);
    } catch {
      // the tech list is a bonus; the winner stays without it
    }
  }
  return { projects: total ? Number(total.replace(/,/g, '')) : undefined, winners: winners.filter((w) => w.name) };
}

async function lookup(h: Hackathon): Promise<PastEdition[]> {
  const key = seriesKey(h.title);
  const q = searchTerms(h.title);
  if (key.length < 4 || !q) return [];
  const res = await polite(() =>
    fetchJson<{ hackathons: DevpostListing[] }>(`https://devpost.com/api/hackathons?status[]=ended&search=${encodeURIComponent(q)}`, { retries: 1 }),
  );
  const current = h.url.replace(/\/$/, '');
  const year = (d?: string) => Number(d?.match(/(19|20)\d\d(?!.*(19|20)\d\d)/)?.[0] ?? 0);
  const matches = (res.hackathons ?? [])
    .filter((p) => p.winners_announced && seriesKey(p.title) === key && p.url.replace(/\/$/, '') !== current)
    .sort((a, b) => year(b.submission_period_dates) - year(a.submission_period_dates))
    .slice(0, EDITIONS);

  const editions: PastEdition[] = [];
  for (const p of matches) {
    let g: { projects?: number; winners: PastWinner[] } = { winners: [] };
    try {
      g = await gallery(p.url);
    } catch {
      // keep the edition with what the search returned
    }
    editions.push({
      title: p.title,
      url: p.url,
      dates: p.submission_period_dates,
      registrations: p.registrations_count,
      prize: p.prize_amount ? stripHtml(p.prize_amount) : undefined,
      projects: g.projects,
      winners: g.winners,
    });
  }
  return editions;
}

export interface PastReport {
  reused: number;
  looked: number;
  found: number;
  errors: number;
}

/** Attaches previous editions to series listings; reuses fresh results and looks up at most a few dozen series a run. */
export async function attachPastEditions(items: Hackathon[], previous: Map<string, Hackathon>): Promise<PastReport> {
  const report: PastReport = { reused: 0, looked: 0, found: 0, errors: 0 };
  const now = Date.now();
  const bySeries = new Map<string, Hackathon['past']>();
  const todo: Hackathon[] = [];

  for (const h of items) {
    if (!SOURCES.has(h.source) && !h.sources.some((s) => SOURCES.has(s))) continue;
    const prev = previous.get(h.id)?.past;
    if (prev && now - Date.parse(prev.checkedAt) < RECHECK_DAYS * 86_400_000) {
      h.past = prev;
      report.reused++;
    } else {
      if (prev) h.past = prev;
      todo.push(h);
    }
  }

  for (const h of todo) {
    const key = seriesKey(h.title);
    if (bySeries.has(key)) {
      const shared = bySeries.get(key);
      if (shared) h.past = shared;
      continue;
    }
    if (report.looked >= MAX_SERIES_PER_RUN) break;
    report.looked++;
    try {
      const editions = await lookup(h);
      const past = { checkedAt: new Date().toISOString(), editions };
      bySeries.set(key, past);
      h.past = past;
      if (editions.length) report.found++;
    } catch {
      report.errors++;
      bySeries.set(key, h.past);
    }
  }
  return report;
}
