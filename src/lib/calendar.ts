import type { Hackathon } from '../../shared/types.ts';

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const dateOnly = (iso: string) => !iso.includes('T') || /T00:00(:00(\.000)?)?(Z|\+00:00)$/.test(iso);
const day = (iso: string) => iso.slice(0, 10).replace(/-/g, '');
const nextDay = (iso: string) => day(new Date(Date.parse(iso.slice(0, 10)) + 86_400_000).toISOString());

interface Slot {
  title: string;
  /** All-day dates (YYYYMMDD, end exclusive) or exact times (UTC stamps). */
  allDay: boolean;
  from: string;
  to: string;
}

/** The event itself, when the listing gives its dates. Dates without a time become all-day entries. */
function eventSlot(h: Hackathon): Slot | undefined {
  const { start, end } = h.dates;
  if (!start) return undefined;
  // Already running: the useful entry is when it ends, not a start long in the past.
  if (end && Date.parse(start) < Date.now()) {
    const title = `Ends: ${h.title}`;
    if (dateOnly(end)) return { title, allDay: true, from: day(end), to: nextDay(end) };
    return { title, allDay: false, from: stamp(new Date(Date.parse(end) - 15 * 60_000).toISOString()), to: stamp(end) };
  }
  if (dateOnly(start) && (!end || dateOnly(end))) return { title: h.title, allDay: true, from: day(start), to: nextDay(end ?? start) };
  // Mixed: a date-only side becomes the start or end of that calendar day in the visitor's own time zone.
  const from = dateOnly(start) ? localStart(start) : start;
  const to = !end ? new Date(Date.parse(from) + 3_600_000).toISOString() : dateOnly(end) ? localEnd(end) : end;
  return { title: h.title, allDay: false, from: stamp(from), to: stamp(to) };
}

/** Local wall-clock helpers: a date without a time means that calendar day wherever the visitor is. */
const localStart = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0).toISOString();
};
const localEnd = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59).toISOString();
};

/** The registration deadline as its own short entry. */
function deadlineSlot(h: Hackathon): Slot | undefined {
  const d = h.dates.registrationEnd;
  if (!d) return undefined;
  const title = `Registration closes: ${h.title}`;
  if (dateOnly(d)) return { title, allDay: true, from: day(d), to: nextDay(d) };
  return { title, allDay: false, from: stamp(new Date(Date.parse(d) - 15 * 60_000).toISOString()), to: stamp(d) };
}

/** A listing with only an end date: one entry on that day. */
function endSlot(h: Hackathon): Slot | undefined {
  const e = h.dates.end;
  if (!e || h.dates.start || h.dates.registrationEnd) return undefined;
  const title = `${h.status === 'open' ? 'Closes' : 'Ends'}: ${h.title}`;
  if (dateOnly(e)) return { title, allDay: true, from: day(e), to: nextDay(e) };
  return { title, allDay: false, from: stamp(new Date(Date.parse(e) - 15 * 60_000).toISOString()), to: stamp(e) };
}

/** Google Calendar: the event when its dates are known, otherwise the registration deadline or the end date. */
export function googleCalendarUrl(h: Hackathon): string | undefined {
  const w = eventSlot(h) ?? deadlineSlot(h) ?? endSlot(h);
  if (!w) return undefined;
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: w.title,
    dates: `${w.from}/${w.to}`,
    details: `Register: ${h.registrationUrl}`,
    location: h.mode === 'online' ? 'Online' : (h.location?.text ?? ''),
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}

function vevent(uid: string, w: Slot, h: Hackathon, alarm?: string): string[] {
  const when = w.allDay ? [`DTSTART;VALUE=DATE:${w.from}`, `DTEND;VALUE=DATE:${w.to}`] : [`DTSTART:${w.from}`, `DTEND:${w.to}`];
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@hackathon-finder`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    ...when,
    `SUMMARY:${esc(w.title)}`,
    `DESCRIPTION:${esc(`Register: ${h.registrationUrl}`)}`,
    `LOCATION:${esc(h.mode === 'online' ? 'Online' : (h.location?.text ?? ''))}`,
    `URL:${h.registrationUrl}`,
    ...(alarm ? ['BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', `DESCRIPTION:${esc(alarm)}`, 'END:VALARM'] : []),
    'END:VEVENT',
  ];
}

/** An .ics file with the event (when its dates are known) and the registration deadline with a reminder the day before. */
export function icsFile(h: Hackathon): string | undefined {
  const event = eventSlot(h) ?? endSlot(h);
  const deadline = deadlineSlot(h);
  if (!event && !deadline) return undefined;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hackathon-finder//EN', 'CALSCALE:GREGORIAN'];
  if (event) lines.push(...vevent(h.id, event, h));
  if (deadline) lines.push(...vevent(`${h.id}-deadline`, deadline, h, `Registration closes tomorrow: ${h.title}`));
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadIcs(h: Hackathon) {
  const body = icsFile(h);
  if (!body) return;
  const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${h.title.replace(/[^\w-]+/g, '-').slice(0, 60)}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
