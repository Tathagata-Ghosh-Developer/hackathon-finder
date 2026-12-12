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

/** The listing's words around the proof, cut at word edges so no word is split. */
function quoteOf(text: string, from: number, to: number): string {
  let a = Math.max(0, from - 20);
  let b = Math.min(text.length, to + 40);
  if (a > 0) {
    const space = text.indexOf(' ', a);
    if (space !== -1 && space < from) a = space + 1;
  }
  if (b < text.length) {
    const space = text.lastIndexOf(' ', b);
    if (space > to) b = space;
  }
  let q = text.slice(a, b).trim();
  let cut = b < text.length;
  if (q.length > 180) {
    const space = q.lastIndexOf(' ', 179);
    q = q.slice(0, space > 120 ? space : 179).trimEnd();
    cut = true;
  }
  return `${a > 0 ? '…' : ''}${q}${cut ? '…' : ''}`;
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
  /** Stages found in the listing text by rules, without the AI. */
  fromText?: number;
}

// ---------- stages read straight from the text, no model ----------

const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RES: { re: RegExp; pick: (m: RegExpMatchArray) => [number, number | undefined, number] }[] = [
  { re: /\b(20\d\d)-(\d\d)-(\d\d)\b/g, pick: (m) => [Number(m[3]), Number(m[1]), Number(m[2])] },
  {
    re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?[\\s\\-/.,]*${MONTH_RE}\\.?(?:,?\\s*(20\\d\\d))?\\b`, 'gi'),
    pick: (m) => [Number(m[1]), m[3] ? Number(m[3]) : undefined, monthOf(m[2])],
  },
  {
    re: new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:am|pm|:|hours|hrs|days))(?:,?\\s*(20\\d\\d))?`, 'gi'),
    pick: (m) => [Number(m[2]), m[3] ? Number(m[3]) : undefined, monthOf(m[1])],
  },
  { re: /\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d)\b/g, pick: (m) => (Number(m[2]) > 12 ? [Number(m[2]), Number(m[3]), Number(m[1])] : [Number(m[1]), Number(m[3]), Number(m[2])]) },
];

function monthOf(word: string): number {
  return MONTHS.findIndex((re) => new RegExp(`^${re}$`, 'i').test(word)) + 1;
}

/** Stage words. Registration on its own is not a stage; it already has its own bar. */
const STAGE = /\b(round\s*(?:\d|one|two|three|i{1,3}\b)|idea(?:tion|thon)?|prototyp\w*|submission|shortlist\w*|results?|announce\w*|finale|grand\s+final|finals?(?!\s+(?:batch|payments?|payouts?|rewards?|amounts?|instal\w*|tranche))|demo\s+day|pitch\w*|qualifier\w*|semi-?finals?|evaluation|judging|build\s+(?:day|period|phase)|hackathon\s+day|offline\s+(?:round|hackathon)|online\s+(?:round|hackathon))\b/i;
const CONNECTOR = /\s+(?:on|by|from|at|till|until|is|are|will be|starts?|begins?|ends?|closes?|deadline|date)\s*:?\s*$/i;

interface Found {
  day: number;
  month: number;
  year?: number;
  at: number;
  len: number;
}

function datesIn(clause: string): Found[] {
  const out: Found[] = [];
  for (const { re, pick } of DATE_RES) {
    for (const m of clause.matchAll(re)) {
      const [day, year, month] = pick(m);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) out.push({ day, month, year, at: m.index ?? 0, len: m[0].length });
    }
  }
  // One mention can match two patterns ("21 Dec 2026"); keep the longest at each spot.
  out.sort((a, b) => a.at - b.at || b.len - a.len);
  return out.filter((d, i) => !out.slice(0, i).some((e) => d.at < e.at + e.len));
}

/** A date without a year takes the year that puts it inside the event's window, if exactly one does. */
function isoOf(d: Found, lo: number, hi: number): string | undefined {
  const years = d.year ? [d.year] : [new Date(lo).getUTCFullYear(), new Date(hi).getUTCFullYear(), new Date(lo).getUTCFullYear() + 1];
  const fits = [...new Set(years)]
    .map((y) => `${y}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`)
    .filter((iso) => {
      const ms = Date.parse(iso);
      return !Number.isNaN(ms) && ms >= lo && ms <= hi && new Date(ms).getUTCDate() === d.day;
    });
  return fits.length === 1 ? fits[0] : undefined;
}

/** Stage names and dates that the listing writes out, such as "Grand Finale: 15 March 2027" or "Round 2 ... 19 Dec". */
export function stagesInText(h: Hackathon, source: string): { name: string; start?: string; end?: string }[] {
  const [lo, hi] = windowOf(h);
  if (Number.isNaN(lo)) return [];
  const blocks = source
    .split(/<\/?(?:p|li|br|div|h\d|tr|ul|ol)[^>]*>|\n/i)
    .map(plainText)
    .flatMap((b) => b.split(/(?<=[.!?])\s+(?=[A-Z])|\s[•|·]\s|\s+-\s+(?=[A-Z])|;\s+/));
  const out: { name: string; start?: string; end?: string }[] = [];
  for (const clause of blocks) {
    const stage = clause.match(STAGE);
    if (!stage) continue;
    // Sentences about earlier editions name stages too ("last year's finale was on 2 March").
    if (/\b(?:last|previous|past|prior)\s+(?:year|edition|season|time)|\blast\s+year'?s\b|\bwinners?\s+of\s+20\d\d/i.test(clause)) continue;
    const dates = datesIn(clause);
    if (!dates.length || dates.length > 2) continue;
    const first = dates[0];
    if (first.at < (stage.index ?? 0) - 60) continue;
    // Name: the words before a colon, or before the first date; otherwise the stage word itself.
    const colon = clause.indexOf(':');
    let name = (colon > 0 && colon < first.at ? clause.slice(0, colon) : clause.slice(0, first.at)).replace(CONNECTOR, '');
    name = name.replace(/^[\s\d.)(•*-]+/, '').replace(/[\s:(,-]+$/, '').trim();
    if (!name || name.length > 40 || !STAGE.test(name)) name = stage[0].replace(/\s+/g, ' ');
    if (/^registration\b/i.test(name) && !/round|submission|idea/i.test(name)) continue;
    name = name.charAt(0).toUpperCase() + name.slice(1);
    const start = isoOf(first, lo, hi);
    if (!start) continue;
    // A second date right after the first ("21 Nov - 6 Dec 2026") ends the stage.
    const second = dates[1];
    const joined = second && /^\s*(?:-|–|to|until|till)\s*$/i.test(clause.slice(first.at + first.len, second.at));
    const end = joined ? isoOf(second.year ? second : { ...second, year: first.year }, lo, hi) : undefined;
    out.push({ name, start, ...(end && end >= start ? { end } : {}) });
  }
  return out.slice(0, 6);
}

/** Keep the proposed stages (from the AI and from the text rules) that the listing text proves; drop the rest. */
export function verifyRounds(h: Hackathon, source: string, report?: RoundCheck): VerifiedRound[] {
  const fromAi = h.ai?.rounds ?? [];
  const fromText = stagesInText(h, source);
  const day = (r: { start?: string; end?: string }) => r.start ?? r.end;
  // The AI's wording wins when both found a stage on the same day.
  const proposed = [...fromAi, ...fromText.filter((t) => !fromAi.some((a) => day(a) === day(t)))];
  if (report) {
    report.proposed += proposed.length;
    report.fromText = (report.fromText ?? 0) + fromText.length;
  }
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
      // "the final batch of rewards will be sent by 16 Dec" is a payout, not a stage.
      if (/^finals?\s+(?:batch|payments?|payouts?|rewards?|amounts?|instal\w*|tranche)/i.test(text.slice(hit.nameAt, hit.nameAt + 40))) continue;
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
  // Two proposals for the same stage day: keep one.
  const unique = out.filter((r, i) => out.findIndex((o) => (o.start ?? o.end) === (r.start ?? r.end)) === i);
  if (report) report.verified += unique.length;
  return unique;
}
