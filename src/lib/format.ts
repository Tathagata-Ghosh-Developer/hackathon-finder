import type { Hackathon } from '../../shared/types.ts';

const DAY = 86_400_000;

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const dateYearFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const longFmt = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

const utc = { timeZone: 'UTC' } as const;
const dateFmtUtc = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...utc });
const dateYearFmtUtc = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...utc });
const dayFmtUtc = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', ...utc });

/** Sources that publish only a date store it as midnight UTC; show those as plain dates, never as a local time. */
export const dateOnly = (iso: string) => !iso.includes('T') || /T00:00(:00(\.000)?)?(Z|\+00:00)$/.test(iso);

export function shortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  const thisYear = (dateOnly(iso) ? d.getUTCFullYear() : d.getFullYear()) === new Date().getFullYear();
  if (dateOnly(iso)) return thisYear ? dateFmtUtc.format(d) : dateYearFmtUtc.format(d);
  return thisYear ? dateFmt.format(d) : dateYearFmt.format(d);
}

export function longDate(iso?: string): string {
  if (!iso) return '';
  return dateOnly(iso) ? dayFmtUtc.format(new Date(iso)) : longFmt.format(new Date(iso));
}

export function range(a?: string, b?: string): string {
  if (a && b) {
    const from = shortDate(a);
    const to = shortDate(b);
    return from === to ? from : `${from} to ${to}`;
  }
  return shortDate(a ?? b);
}

/** True for a timed deadline that falls at 00:00 in the visitor's time zone. */
const atLocalMidnight = (iso: string) => {
  if (dateOnly(iso)) return false;
  const d = new Date(iso);
  return d.getHours() === 0 && d.getMinutes() === 0;
};

/** The calendar day to print for a deadline: one at local midnight prints as the day that is ending. */
export function deadlineDay(iso?: string): string {
  if (!iso) return '';
  return atLocalMidnight(iso) ? shortDate(new Date(Date.parse(iso) - 60_000).toISOString()) : shortDate(iso);
}

export function deadlineOf(h: Hackathon): string | undefined {
  if (h.status === 'ongoing') return h.dates.end ?? h.dates.registrationEnd;
  return h.dates.registrationEnd ?? h.dates.start ?? h.dates.end;
}

/**
 * When a listing stops being shown. A date given without a time covers that whole day wherever the visitor is
 * (until 23:59 in UTC-12), so no event disappears on its last day. Wording and timers do not use this generous
 * edge: see daysLeft and countdown, which count calendar days in the visitor's own time zone.
 */
export function deadlineMs(iso?: string): number {
  if (!iso) return NaN;
  const t = Date.parse(iso);
  return dateOnly(iso) ? t + DAY + 12 * 3_600_000 - 1 : t;
}

/** Calendar days from today (the visitor's local date) to the deadline's date: 0 is today, 1 tomorrow. */
export function daysLeft(iso?: string, now = Date.now()): number | undefined {
  if (!iso) return undefined;
  const local = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
  };
  // A timed deadline at exactly midnight belongs to the day that is ending (minus 1 ms).
  const due = dateOnly(iso) ? Date.parse(iso.slice(0, 10)) / DAY : local(Date.parse(iso) - 60_000);
  const days = Math.round(due - local(now));
  // A timed deadline that has passed is in the past even if it was earlier today.
  return !dateOnly(iso) && Date.parse(iso) < now ? Math.min(-1, days) : days;
}

/** "Closes in 3 days", "Ends today", "Starts in 2 weeks". */
/** What the deadline is: the end of a live event, the close of registration, the start, or (with nothing else) the end. */
export function deadlineVerb(h: Hackathon): 'Ends' | 'Closes' | 'Starts' {
  if (h.status === 'ongoing') return 'Ends';
  if (h.dates.registrationEnd) return 'Closes';
  // Only an end date and still open: that date closes it, the same as registration.
  return h.dates.start ? 'Starts' : h.status === 'open' ? 'Closes' : 'Ends';
}

/** Colour family for a deadline: registration (blue), live (green) or ending (orange). */
export type DeadlineKind = 'reg' | 'live' | 'end';
const KIND_OF: Record<'Ends' | 'Closes' | 'Starts', DeadlineKind> = { Closes: 'reg', Starts: 'live', Ends: 'end' };

export function countdown(h: Hackathon, now = Date.now()): { text: string; urgent: boolean; kind: DeadlineKind } | undefined {
  const target = deadlineOf(h);
  const d = daysLeft(target, now);
  if (d === undefined) return undefined;
  const verb = deadlineVerb(h);
  // The date has passed where the visitor is, but the listing is still shown for later time zones.
  const kind = KIND_OF[verb];
  if (d < 0) return { text: h.status === 'ongoing' || verb === 'Ends' ? 'End date passed here' : 'Closing date passed here', urgent: true, kind };
  if (target && atLocalMidnight(target) && d <= 1) return { text: `${verb} at midnight ${d === 0 ? 'tonight' : 'tomorrow night'}`, urgent: true, kind };
  const when = d === 0 ? 'today' : d === 1 ? 'tomorrow' : d < 15 ? `in ${d} days` : d < 60 ? `in ${Math.round(d / 7)} weeks` : `in ${Math.round(d / 30)} months`;
  return { text: `${verb} ${when}`, urgent: d <= 7, kind };
}

export function ago(iso: string, now = Date.now()): string {
  const mins = Math.round((now - Date.parse(iso)) / 60_000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export function money(amount: number, currency = 'USD'): string {
  if (currency === 'INR') {
    if (amount >= 1e7) return `₹${trim(amount / 1e7)} Cr`;
    if (amount >= 1e5) return `₹${trim(amount / 1e5)} L`;
    return `₹${amount.toLocaleString('en-IN')}`;
  }
  const sym: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
  const s = sym[currency];
  const n = amount >= 10_000 ? compact.format(amount) : amount.toLocaleString('en');
  return s ? `${s}${n}` : `${n} ${currency}`;
}

const trim = (n: number) => (Math.round(n * 10) / 10).toString();

export function prizeLine(h: Hackathon): string | undefined {
  const p = h.prize;
  if (p.amount && p.currency) {
    const main = money(p.amount, p.currency);
    return p.currency !== 'USD' && p.usd ? `${main} (≈ ${money(p.usd, 'USD')})` : main;
  }
  if (p.text) return p.text;
  if (p.hasGoodies) return 'Swag and goodies';
  return undefined;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** The site a link goes to, without "www.", for labels such as "Register on unstop.com". */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Devpost writes past-edition dates as "Oct 15 - Dec 10, 2024" or "Jan 17 - 18, 2026"; show them like the rest of the site. */
export function devpostDates(s?: string): string {
  if (!s) return '';
  const m = s.match(/^([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))? - (?:([A-Z][a-z]{2}) )?(\d{1,2}), (\d{4})$/);
  if (!m) return s;
  const [, m1, d1, y1, m2, d2, y2] = m;
  const from = `${Number(d1)} ${m1}${y1 && y1 !== y2 ? ` ${y1}` : ''}`;
  return `${from} to ${Number(d2)} ${m2 ?? m1} ${y2}`;
}

/** Devpost prize totals such as "$ 170,000" or "$CAD 16,900": no gap after the symbol, currency code first; zero means none stated. */
export function devpostPrize(s?: string): string {
  if (!s) return '';
  const m = s.match(/^\$\s*([A-Z]{3})?\s*([\d,]+)$/);
  if (!m) return s;
  if (/^0+$/.test(m[2].replace(/,/g, ''))) return '';
  return m[1] ? `${m[1]} ${m[2]}` : `$${m[2]}`;
}
