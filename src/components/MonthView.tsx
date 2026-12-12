import { useMemo, useState } from 'react';
import type { Hackathon } from '../../shared/types.ts';
import { dateOnly } from '../lib/format.ts';
import { Icon } from './Icon.tsx';

/** What a calendar mark means; each has one colour across the site (registration blue, live green, ending orange). */
type Kind = 'reg-open' | 'reg-close' | 'start' | 'end';
const KIND_CLASS: Record<Kind, 'reg' | 'live' | 'end'> = { 'reg-open': 'reg', 'reg-close': 'reg', start: 'live', end: 'end' };
const KIND_LABEL: Record<Kind, string> = { 'reg-open': 'Registration opens', 'reg-close': 'Registration closes', start: 'Starts', end: 'Ends' };
const ORDER: Kind[] = ['reg-close', 'end', 'start', 'reg-open'];

interface Mark {
  h: Hackathon;
  kind: Kind;
}

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/**
 * The calendar day a date falls on for this visitor. A date without a time is that calendar date everywhere; a timed
 * close or end at exactly local midnight belongs to the day that is ending.
 */
function dayKey(iso: string, closing: boolean): string {
  if (dateOnly(iso)) return iso.slice(0, 10);
  const d = new Date(Date.parse(iso) - (closing ? 60_000 : 0));
  return keyOf(d.getFullYear(), d.getMonth(), d.getDate());
}

const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** A month grid of the listings' key dates: registration opens and closes, starts, and ends. */
export function MonthView({ items, onOpen }: { items: Hackathon[]; onOpen: (h: Hackathon) => void }) {
  const today = new Date();
  const todayKey = keyOf(today.getFullYear(), today.getMonth(), today.getDate());
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [picked, setPicked] = useState<string | null>(todayKey);

  // Every key date of every listing, by calendar day.
  const byDay = useMemo(() => {
    const map = new Map<string, Mark[]>();
    const add = (iso: string | undefined, h: Hackathon, kind: Kind) => {
      if (!iso) return;
      const k = dayKey(iso, kind === 'reg-close' || kind === 'end');
      map.set(k, [...(map.get(k) ?? []), { h, kind }]);
    };
    for (const h of items) {
      add(h.dates.registrationStart, h, 'reg-open');
      add(h.dates.registrationEnd, h, 'reg-close');
      add(h.dates.start, h, 'start');
      // A one-day event shows once, as its start.
      if (h.dates.end && (!h.dates.start || dayKey(h.dates.end, true) !== dayKey(h.dates.start, false))) add(h.dates.end, h, 'end');
    }
    for (const list of map.values()) list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    return map;
  }, [items]);

  const live = useMemo(() => items.filter((h) => h.status === 'ongoing'), [items]);

  // Five or six rows of seven days, Monday first, covering the month.
  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const lead = (first.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(cursor.y, cursor.m, 1 - lead + i);
      return { key: keyOf(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), inMonth: d.getMonth() === cursor.m };
    });
  }, [cursor]);
  const rows = Array.from({ length: 6 }, (_, r) => cells.slice(r * 7, r * 7 + 7)).filter((w, r) => r < 5 || w.some((c) => c.inMonth));

  const move = (by: number) => {
    const d = new Date(cursor.y, cursor.m + by, 1);
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
    setPicked(null);
  };

  const pickedMarks = picked ? (byDay.get(picked) ?? []) : [];
  const pickedDate = picked ? new Date(`${picked}T12:00:00`) : null;
  const monthCount = cells.filter((c) => c.inMonth).reduce((n, c) => n + (byDay.get(c.key)?.length ?? 0), 0);

  return (
    <div className="cal">
      <div className="cal-head">
        <div className="cal-nav">
          <button className="icon-btn" onClick={() => move(-1)} aria-label="Previous month">
            <Icon name="chevron-left" />
          </button>
          <h2 className="cal-title" aria-live="polite">
            {monthFmt.format(new Date(cursor.y, cursor.m, 15))}
          </h2>
          <button className="icon-btn" onClick={() => move(1)} aria-label="Next month">
            <Icon name="chevron-right" />
          </button>
          <button
            className="btn btn-quiet"
            onClick={() => {
              setCursor({ y: today.getFullYear(), m: today.getMonth() });
              setPicked(todayKey);
            }}
          >
            Today
          </button>
        </div>
        <ul className="cal-legend" aria-label="Colours">
          <li className="k-reg">Registration opens or closes</li>
          <li className="k-live">Live: starts or running</li>
          <li className="k-end">Ending</li>
        </ul>
      </div>
      <p className="muted small cal-sum">
        {monthCount ? `${monthCount.toLocaleString('en')} dates this month.` : 'No dates this month.'} Select a day to see all its events.
      </p>

      <table className="cal-grid">
        <thead>
          <tr>
            {WEEKDAYS.map((w) => (
              <th key={w} scope="col">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((week, r) => (
            <tr key={r}>
              {week.map((c) => {
                const marks = byDay.get(c.key) ?? [];
                const isToday = c.key === todayKey;
                const counts = { reg: 0, live: 0, end: 0 };
                for (const m of marks) counts[KIND_CLASS[m.kind]]++;
                if (isToday) counts.live += live.length;
                const shown = marks.slice(0, 3);
                return (
                  <td key={c.key} className={`${c.inMonth ? '' : 'out '}${isToday ? 'today ' : ''}${picked === c.key ? 'picked' : ''}`}>
                    <button
                      className="cal-day"
                      onClick={() => setPicked(c.key)}
                      aria-pressed={picked === c.key}
                      aria-label={`${dayFmt.format(new Date(`${c.key}T12:00:00`))}: ${marks.length} ${marks.length === 1 ? 'date' : 'dates'}${isToday && live.length ? `, ${live.length} live now` : ''}`}
                    >
                      <span className="cal-n">{c.day}</span>
                      {/* Phones: coloured counts instead of titles */}
                      <span className="cal-dots" aria-hidden="true">
                        {(['reg', 'live', 'end'] as const).map((k) => (counts[k] ? <span key={k} className={`dot k-${k}`}>{counts[k]}</span> : null))}
                      </span>
                    </button>
                    <ul className="cal-marks">
                      {isToday && live.length > 0 && (
                        <li>
                          <button className="cal-chip k-live" onClick={() => setPicked(c.key)}>
                            {live.length} live now
                          </button>
                        </li>
                      )}
                      {shown.map((m, i) => (
                        <li key={`${m.h.id}-${m.kind}-${i}`}>
                          <button className={`cal-chip k-${KIND_CLASS[m.kind]}`} onClick={() => onOpen(m.h)} title={`${KIND_LABEL[m.kind]}: ${m.h.title}`}>
                            <span className="sr-only">{KIND_LABEL[m.kind]}: </span>
                            {m.h.title}
                          </button>
                        </li>
                      ))}
                      {marks.length > shown.length && (
                        <li>
                          <button className="cal-more" onClick={() => setPicked(c.key)}>
                            +{marks.length - shown.length} more
                          </button>
                        </li>
                      )}
                    </ul>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {pickedDate && (
        <section className="cal-day-list" aria-label={`Events on ${dayFmt.format(pickedDate)}`}>
          <h3>{dayFmt.format(pickedDate)}</h3>
          {pickedMarks.length === 0 && !(picked === todayKey && live.length) ? (
            <p className="muted">No registration, start or end dates on this day.</p>
          ) : (
            <ul>
              {pickedMarks.map((m, i) => (
                <li key={`${m.h.id}-${m.kind}-${i}`}>
                  <span className={`cal-tag k-${KIND_CLASS[m.kind]}`}>{KIND_LABEL[m.kind]}</span>
                  <button className="linkish" onClick={() => onOpen(m.h)}>
                    {m.h.title}
                  </button>
                </li>
              ))}
              {picked === todayKey &&
                live.map((h) => (
                  <li key={`live-${h.id}`}>
                    <span className="cal-tag k-live">Live now</span>
                    <button className="linkish" onClick={() => onOpen(h)}>
                      {h.title}
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
