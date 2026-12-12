import type { Hackathon, Status } from '../../shared/types.ts';
import { deadlineMs } from './format.ts';

const DAY = 86_400_000;

/** Same rule as the collector pipeline (scripts/lib/normalize.ts), kept dependency-free for the browser. */
export function statusOf(d: Hackathon['dates'], now: number): Status {
  const t = (s?: string) => (s ? Date.parse(s) : undefined);
  // End dates without a time last the whole day (see deadlineMs).
  const until = (s?: string) => (s ? deadlineMs(s) : undefined);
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
