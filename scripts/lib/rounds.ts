// Rounds between registration and the finale, kept only when the listing's own text proves them.
// The AI proposes stage names and dates; this file accepts a stage only if its name and each of its
// dates appear close together in the listing text, and the dates fall inside the event's window.
// Nothing here is estimated: a stage without a stated, matching date is dropped.
import type { Hackathon, VerifiedRound } from '../../shared/types.ts';

const DAY = 86_400_000;
/** How far apart, in characters, a stage name and its date may sit in the text. */
const NEAR = 220;

const MONTHS = [
  'jan(?:uary)?',
  'feb(?:ruary)?',
  'mar(?:ch)?',
  'apr(?:il)?',
  'may',
  'june?',
  'july?',
  'aug(?:ust)?',
  'sep(?:t(?:ember)?)?',
  'oct(?:ober)?',
  'nov(?:ember)?',
  'dec(?:ember)?',
];

/** Words that say "a stage" without saying which one. */
const GENERIC = new Set(['round', 'stage', 'phase', 'level', 'the', 'and', 'for', 'with', 'online', 'offline', 'virtual', 'event']);
const ORDINALS: Record<string, string> = { '1': '(?:1|one|i|first)', '2': '(?:2|two|ii|second)', '3': '(?:3|three|iii|third)', '4': '(?:4|four|iv|fourth)', '5': '(?:5|five|v|fifth)' };

export function plainText(s: string): string {
  return s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every way a listing commonly writes one calendar date. */
function datePatterns(iso: string): RegExp[] {
  const [y, m, d] = iso.split('-').map(Number);
  const mon = MONTHS[m - 1];
  const yy = String(y % 100).padStart(2, '0');
  const dd = `0?${d}`;
  const mm = `0?${m}`;
  const suffix = '(?:st|nd|rd|th)?';
  return [
    new RegExp(`\\b${iso}\\b`),
    new RegExp(`\\b${dd}${suffix}(?:\\s+of)?[\\s\\-/.,]*${mon}\\b`, 'i'),
    new RegExp(`\\b${mon}\\.?[\\s\\-/,]*${dd}${suffix}\\b(?!\\s*(?:am|pm|:|hours|hrs|days))`, 'i'),
    new RegExp(`\\b${dd}[/.\\-]${mm}[/.\\-](?:${y}|${yy})\\b`),
    new RegExp(`\\b${mm}/${dd}/(?:${y}|${yy})\\b`),
  ];
}

function allIndexes(re: RegExp, text: string): number[] {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  return [...text.matchAll(g)].map((m) => m.index ?? 0);
}

/** Where the stage's name appears: the whole name, or its distinctive words together. */
function namePositions(name: string, text: string): number[] {
  const words = name.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  if (!words.length) return [];
  const whole = new RegExp(words.map((w) => ORDINALS[w] ?? esc(w)).join('[\\s\\-:#.]*'), 'i');
  const hits = allIndexes(whole, text);
  if (hits.length) return hits;
  const key = words.filter((w) => w.length >= 4 && !GENERIC.has(w));
  if (!key.length) return [];
  // Each distinctive word must appear; the positions of the rarest word anchor the match.
  // Long words match by their stem, so "announcement" finds "announced".
  const stem = (w: string) => (w.length >= 8 ? w.slice(0, Math.max(5, w.length - 4)) : w);
  const per = key.map((w) => allIndexes(new RegExp(`\\b${esc(stem(w))}`, 'i'), text));
  if (per.some((p) => !p.length)) return [];
  return per.sort((a, b) => a.length - b.length)[0];
}

function nearest(dates: number[], names: number[]): { gap: number; at: number; nameAt: number } | null {
  let best: { gap: number; at: number; nameAt: number } | null = null;
  for (const a of dates)
    for (const b of names) {
      const gap = Math.abs(a - b);
      if (gap <= NEAR && (!best || gap < best.gap)) best = { gap, at: a, nameAt: b };
    }
  return best;
}

function quoteOf(text: string, from: number, to: number): string {
  const a = Math.max(0, from - 20);
  const b = Math.min(text.length, to + 40);
  let q = text.slice(a, b).trim();
  if (q.length > 180) q = `${q.slice(0, 179).trimEnd()}…`;
  return `${a > 0 ? '…' : ''}${q}${b < text.length && !q.endsWith('…') ? '…' : ''}`;
}

/** The window a stage must sit in: from registration opening (or a year before it closes) to the end of the event. */
function windowOf(h: Hackathon): [number, number] {
  const t = (s?: string) => (s ? Date.parse(s) : NaN);
  const regStart = t(h.dates.registrationStart);
  const regEnd = t(h.dates.registrationEnd);
  const start = t(h.dates.start);
  const end = t(h.dates.end);
  const known = [regStart, regEnd, start, end].filter((n) => !Number.isNaN(n));
  if (!known.length) return [NaN, NaN];
  const lo = !Number.isNaN(regStart) ? regStart - DAY : Math.min(...known) - 365 * DAY;
  const hi = !Number.isNaN(end) ? end + DAY : Math.max(...known) + 365 * DAY;
  return [lo, hi];
}

export interface RoundCheck {
  proposed: number;
  verified: number;
}

/** Keep the AI's proposed stages that the listing text proves; drop the rest. */
export function verifyRounds(h: Hackathon, source: string, report?: RoundCheck): VerifiedRound[] {
  const proposed = h.ai?.rounds ?? [];
  if (report) report.proposed += proposed.length;
  const text = plainText(source);
  const [lo, hi] = windowOf(h);
  if (!text || Number.isNaN(lo)) return [];

  const out: VerifiedRound[] = [];
  for (const r of proposed) {
    const names = namePositions(r.name, text);
    if (!names.length) continue;
    const proof: { iso: string; at: number; nameAt: number }[] = [];
    let start: string | undefined;
    let end: string | undefined;
    for (const [key, iso] of [['start', r.start], ['end', r.end]] as const) {
      if (!iso) continue;
      const ms = Date.parse(iso);
      if (Number.isNaN(ms) || ms < lo || ms > hi) continue;
      const hit = nearest(datePatterns(iso).flatMap((re) => allIndexes(re, text)), names);
      if (!hit) continue;
      proof.push({ iso, ...hit });
      if (key === 'start') start = iso;
      else end = iso;
    }
    if (!proof.length) continue;
    if (start && end && Date.parse(end) < Date.parse(start)) end = undefined;
    const from = Math.min(...proof.map((p) => Math.min(p.at, p.nameAt)));
    const to = Math.max(...proof.map((p) => Math.max(p.at, p.nameAt)));
    out.push({ name: r.name, ...(start ? { start } : {}), ...(end ? { end } : {}), quote: quoteOf(text, from, to) });
  }
  out.sort((a, b) => Date.parse(a.start ?? a.end ?? '') - Date.parse(b.start ?? b.end ?? ''));
  if (report) report.verified += out.length;
  return out;
}
