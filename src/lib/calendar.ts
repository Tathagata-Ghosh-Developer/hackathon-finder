import type { Hackathon } from '../../shared/types.ts';

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

function window(h: Hackathon): { start: string; end: string } | undefined {
  const start = h.dates.start ?? h.dates.registrationEnd;
  if (!start) return undefined;
  const end = h.dates.end ?? new Date(Date.parse(start) + 3_600_000).toISOString();
  return { start, end };
}

export function googleCalendarUrl(h: Hackathon): string | undefined {
  const w = window(h);
  if (!w) return undefined;
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: h.title,
    dates: `${stamp(w.start)}/${stamp(w.end)}`,
    details: `Register: ${h.registrationUrl}`,
    location: h.mode === 'online' ? 'Online' : (h.location?.text ?? ''),
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}

/** An .ics file with the event, plus a separate all-day reminder for the registration deadline. */
export function icsFile(h: Hackathon): string | undefined {
  const w = window(h);
  if (!w) return undefined;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hackathon-finder//EN', 'CALSCALE:GREGORIAN'];
  lines.push(
    'BEGIN:VEVENT',
    `UID:${h.id}@hackathon-finder`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(w.start)}`,
    `DTEND:${stamp(w.end)}`,
    `SUMMARY:${esc(h.title)}`,
    `DESCRIPTION:${esc(`Register: ${h.registrationUrl}`)}`,
    `LOCATION:${esc(h.mode === 'online' ? 'Online' : (h.location?.text ?? ''))}`,
    `URL:${h.registrationUrl}`,
    'END:VEVENT',
  );
  if (h.dates.registrationEnd && h.dates.registrationEnd !== w.start) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${h.id}-deadline@hackathon-finder`,
      `DTSTAMP:${stamp(new Date().toISOString())}`,
      `DTSTART:${stamp(h.dates.registrationEnd)}`,
      `DTEND:${stamp(h.dates.registrationEnd)}`,
      `SUMMARY:${esc(`Registration closes: ${h.title}`)}`,
      `URL:${h.registrationUrl}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(`Registration closes tomorrow: ${h.title}`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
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
