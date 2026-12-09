import type { Hackathon, Status } from '../../shared/types.ts';

const DAY = 86_400_000;

/** Same rule as the collector pipeline (scripts/lib/normalize.ts), kept dependency-free for the browser. */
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
