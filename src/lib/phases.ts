import type { Hackathon } from '../../shared/types.ts';

export type PhaseKind = 'registration' | 'round' | 'finale';
export type Mood = 'sleepy' | 'happy' | 'panic' | 'focused' | 'hyped' | 'proud';

export interface Phase {
  kind: PhaseKind;
  name: string;
  start: number;
  end: number;
  /** Dates as the listing gives them, for display; missing when the stage's edge is placed by guess. */
  from?: string;
  to?: string;
  /** For a stage found in the listing text: the listing's own words, as proof. */
  quote?: string;
}

export interface Route {
  phases: Phase[];
  /** Time to position on the track, 0 to 1. Short stages get extra room so a two-day finale stays visible. */
  toX: (ms: number) => number;
  toMs: (x: number) => number;
  /** Today on the track. */
  now: number;
}

const DAY = 86_400_000;
const t = (s?: string) => (s ? Date.parse(s) : NaN);
const ok = (n: number) => !Number.isNaN(n);
/** End of a stage: a date without a time runs to the end of that day. */
const endOf = (s?: string) => (s && (!s.includes('T') || /T00:00(:00(\.000)?)?(Z|\+00:00)$/.test(s)) ? Date.parse(s) + DAY - 1 : t(s));

/** Registration, the rounds the listing names, and the finale, laid out on one track. */
export function routeOf(h: Hackathon, nowMs = Date.now()): Route | null {
  const regStart = t(h.dates.registrationStart);
  // Dates without a time cover the whole day.
  const regEnd = endOf(h.dates.registrationEnd);
  const evStart = t(h.dates.start);
  const evEnd = endOf(h.dates.end);
  const phases: Phase[] = [];

  let finaleStart = ok(evStart) ? evStart : evEnd;
  let finaleEnd = ok(evEnd) ? evEnd : finaleStart + DAY;
  let finaleFrom = h.dates.start;
  let finaleTo = h.dates.end;

  // Only an end date (no start, no registration close): the listing is open until then, so that is one open stage.
  if (!ok(regEnd) && !h.dates.start && ok(evEnd)) {
    const seen = t(h.firstSeen);
    const from = Math.min(ok(seen) ? seen : evEnd, evEnd - DAY, nowMs);
    phases.push({ kind: 'registration', name: 'Open', start: from, end: evEnd, to: h.dates.end });
    finaleStart = NaN;
  }

  // Registration that stays open until the event ends (Devpost style) is the same window as the event: draw the event only.
  const regCoversEvent = ok(regEnd) && ok(evStart) && ok(evEnd) && regEnd >= evEnd - DAY && (!ok(regStart) || regStart <= evStart + DAY);
  if (ok(regEnd) && !regCoversEvent) {
    const seen = t(h.firstSeen);
    const from = ok(regStart) ? regStart : Math.min(ok(seen) ? seen : regEnd, regEnd - DAY, nowMs);
    phases.push({ kind: 'registration', name: 'Registration', start: from, end: regEnd, from: h.dates.registrationStart, to: h.dates.registrationEnd });
  }

  const day = (v?: string) => v?.slice(0, 10);
  // Only stages the listing states with a date (checked when the data is collected). A stage that is the
  // event itself, or is named as the final, becomes the finale rather than another round.
  const evFrom = day(h.dates.start ?? h.dates.end);
  const evTo = day(h.dates.end ?? h.dates.start);
  // Same days as the event, or inside an event of three days or less.
  // Needs both a start and an end: an end date alone says nothing about how long the event is.
  const shortEvent = !!h.dates.start && !!h.dates.end && !!evFrom && !!evTo && Date.parse(evTo) - Date.parse(evFrom) <= 2 * DAY;
  const isEvent = (r: { start?: string; end?: string }) => {
    const a = day(r.start ?? r.end)!;
    const b = day(r.end ?? r.start)!;
    if (!evFrom || !evTo) return false;
    return (a === evFrom && b === evTo) || (shortEvent && a >= evFrom && b <= evTo);
  };
  const dated = (h.rounds ?? []).filter((r) => r.start || r.end);
  // One stage inside the event is the event itself and names the finale. Several stages inside a short event
  // ("Build Day", then "Submission") are its parts: they stay as stages and stand in for the finale.
  const inside = dated.filter(isEvent);
  const partsOfEvent = inside.length > 1;
  let rounds = partsOfEvent ? dated : dated.filter((r) => !isEvent(r));
  const eventLike = (n?: string) => !!n && /hack|build|final|challenge|competition|sprint|day|round|event|ideathon|summit/i.test(n);
  let finaleName: string | undefined = partsOfEvent || !eventLike(inside[0]?.name) ? undefined : inside[0]?.name;
  let finaleQuote: string | undefined = partsOfEvent || !eventLike(inside[0]?.name) ? undefined : inside[0]?.quote;
  if (partsOfEvent) finaleStart = NaN;
  const last = rounds[rounds.length - 1];
  if (last && /final/i.test(last.name)) {
    if (!ok(finaleStart)) {
      // No event dates: the final is the finale, on its own dates.
      finaleName = last.name;
      finaleQuote = last.quote;
      rounds = rounds.slice(0, -1);
      finaleStart = t(last.start ?? last.end);
      finaleEnd = endOf(last.end ?? last.start);
      finaleFrom = last.start;
      finaleTo = last.end;
    } else if (shortEvent) {
      // A short event is the final itself: it takes the final's name and quote.
      finaleName = last.name;
      finaleQuote = last.quote;
      rounds = rounds.slice(0, -1);
    }
    // A long event window is the whole season: the final stays its own dated stage after it starts.
  }
  for (const r of rounds) {
    const a = t(r.start ?? r.end);
    const b = t(r.end ?? r.start);
    phases.push({ kind: 'round', name: r.name, start: a, end: Math.max(b + DAY, a + DAY / 2), from: r.start, to: r.end, quote: r.quote });
  }

  if (ok(finaleStart)) {
    // "Finale" only when no stage comes after the event; otherwise it is the hackathon itself.
    const later = rounds.some((r) => t(r.start ?? r.end) > finaleStart);
    const plain = h.kind === 'ml-competition' ? 'Competition' : 'Hackathon';
    const name = finaleName ?? (rounds.length && !later ? 'Finale' : plain);
    phases.push({ kind: 'finale', name, start: finaleStart, end: Math.max(finaleEnd, finaleStart + DAY / 2), from: finaleFrom, to: finaleTo, quote: finaleQuote });
  }

  if (!phases.length) return null;
  phases.sort((a, b) => a.start - b.start || a.end - b.end);

  // Every boundary becomes a stop; each span between stops gets an even share plus a share by length.
  const stops = [...new Set(phases.flatMap((p) => [p.start, p.end]))].sort((a, b) => a - b);
  if (stops.length < 2) stops.push(stops[0] + DAY);
  const total = stops[stops.length - 1] - stops[0];
  const spans = stops.length - 1;
  const weights = stops.slice(1).map((s, i) => 0.6 / spans + (0.4 * (s - stops[i])) / total);
  const xs = [0];
  for (const w of weights) xs.push(xs[xs.length - 1] + w);

  const toX = (ms: number) => {
    if (ms <= stops[0]) return 0;
    if (ms >= stops[spans]) return 1;
    let i = 0;
    while (ms > stops[i + 1]) i++;
    return xs[i] + ((ms - stops[i]) / (stops[i + 1] - stops[i])) * (xs[i + 1] - xs[i]);
  };
  const toMs = (x: number) => {
    if (x <= 0) return stops[0];
    if (x >= 1) return stops[spans];
    let i = 0;
    while (x > xs[i + 1]) i++;
    return stops[i] + ((x - xs[i]) / (xs[i + 1] - xs[i])) * (stops[i + 1] - stops[i]);
  };

  return { phases, toX, toMs, now: toX(nowMs) };
}

/** The stage a moment falls in; between stages it is the next one coming up, after the last it is null. */
export function phaseAt(r: Route, ms: number): { phase: Phase | null; inside: boolean } {
  // While registration is open it is the stage that matters, even if a round has started alongside it.
  const all = r.phases.filter((p) => ms >= p.start && ms <= p.end);
  const inside = all.find((p) => p.kind === 'registration') ?? all[all.length - 1];
  if (inside) return { phase: inside, inside: true };
  return { phase: r.phases.find((p) => p.start > ms) ?? null, inside: false };
}

/** Dash's face at a point on the track. */
export function moodAt(r: Route, x: number, nowMs = Date.now()): Mood {
  const ms = r.toMs(x);
  const { phase, inside } = phaseAt(r, ms);
  if (!phase) return 'proud';
  if (!inside) return ms < r.phases[0].start ? 'sleepy' : 'focused';
  if (phase.kind === 'registration') return phase.end - nowMs < 3 * DAY && phase.end > nowMs ? 'panic' : 'happy';
  if (phase.kind === 'round') return 'focused';
  return 'hyped';
}

/** Dash's face for today, once it stops running. */
export function moodToday(r: Route, nowMs = Date.now()): Mood {
  if (nowMs < r.phases[0].start) return 'sleepy';
  if (nowMs > Math.max(...r.phases.map((p) => p.end))) return 'proud';
  return moodAt(r, r.now, nowMs);
}

/** Milestones Dash hops over: where each stage begins, and the finish. */
export function milestones(r: Route): number[] {
  return [...new Set([...r.phases.map((p) => r.toX(p.start)), 1])].filter((x) => x > 0.02);
}

export const MOOD_LINE: Record<Mood, string> = {
  sleepy: 'Zzz, waiting for kickoff',
  happy: 'Registration is open, slide in',
  panic: 'Last call to register',
  focused: 'Locked in, heads down',
  hyped: 'Final boss is live',
  proud: "GG, that's a wrap",
};
