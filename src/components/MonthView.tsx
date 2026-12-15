import { useEffect, useMemo, useRef, useState } from 'react';
import type { Hackathon } from '../../shared/types.ts';
import { dateOnly } from '../lib/format.ts';
import { localStatus } from '../lib/filters.ts';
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
const shortMonthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' });
const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The month on show survives the view unmounting (a search with no results), so clearing it returns to the same month. */
let lastCursor: { y: number; m: number } | null = null;
let lastPicked: string | null = null;

/** A month grid of the listings' key dates: registration opens and closes, starts, and ends. */
export function MonthView({ items, onOpen, onShowLive }: { items: Hackathon[]; onOpen: (h: Hackathon) => void; onShowLive: () => void }) {
  const today = new Date();
  const todayKey = keyOf(today.getFullYear(), today.getMonth(), today.getDate());
  const [cursor, setCursorState] = useState(() => lastCursor ?? { y: today.getFullYear(), m: today.getMonth() });
  const setCursor = (c: { y: number; m: number }) => {
    lastCursor = c;
    setCursorState(c);
  };
  // The chosen day comes back with its month; a fresh visit starts on today.
  const [picked, setPickedState] = useState<string | null>(() => (lastCursor ? lastPicked : todayKey));
  const setPicked = (k: string | null) => {
    lastPicked = k;
    setPickedState(k);
  };
  // Keyboard: one day is the tab stop (picked, else today, else the 1st); arrow keys move between days.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const grid = useRef<HTMLTableElement>(null);
  const list = useRef<HTMLHeadingElement>(null);
  // Bumped on every choice, so choosing the day that is already chosen still scrolls to and focuses its list.
  const [announceTick, setAnnounceTick] = useState(0);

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
      // Only an end date and still open: that date is when it closes, as on the row.
      if (!h.dates.start && !h.dates.registrationEnd && h.status === 'open') {
        add(h.dates.end, h, 'reg-close');
        continue;
      }
      add(h.dates.start, h, 'start');
      // A one-day event shows once, as its start.
      if (h.dates.end && (!h.dates.start || dayKey(h.dates.end, true) !== dayKey(h.dates.start, false))) add(h.dates.end, h, 'end');
    }
    for (const list of map.values()) list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    return map;
  }, [items]);

  // Live now in the visitor's own time zone: an end date already past here does not count, even if it is still open elsewhere.
  // Live now as this visitor sees it (same rule as the "Live now" filter the summary links to).
  const live = useMemo(() => {
    const now = Date.now();
    return items.filter((h) => localStatus(h, now) === 'ongoing');
  }, [items]);
  // Live events not already listed today under a dated mark (an event ending today shows once, as "Ends").
  const liveOther = useMemo(() => {
    const listed = new Set((byDay.get(todayKey) ?? []).map((m) => m.h.id));
    return live.filter((h) => !listed.has(h.id));
  }, [live, byDay, todayKey]);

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

  // Picking a day brings its list into view and moves focus there, so the click visibly does something.
  const pick = (key: string) => {
    setPicked(key);
    setFocusKey(key);
    setAnnounceTick((n) => n + 1);
  };
  useEffect(() => {
    if (!announceTick || !list.current) return;
    // Scroll the whole list section into view (below the sticky bars), not just its heading.
    (list.current.parentElement ?? list.current).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    list.current.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announceTick]);

  const tabKey = (() => {
    const inMonth = cells.filter((c) => c.inMonth).map((c) => c.key);
    for (const k of [focusKey, picked, todayKey]) if (k && inMonth.includes(k)) return k;
    return inMonth[0];
  })();
  const onGridKey = (e: React.KeyboardEvent) => {
    const [y, m, d] = tabKey.split('-').map(Number);
    const here = new Date(y, m - 1, d);
    const weekday = (here.getDay() + 6) % 7;
    // Arrows: a day or a week. Home/End: start or end of the week. Page Up/Down: the same day a month earlier or later.
    const target: Record<string, () => Date> = {
      ArrowLeft: () => new Date(y, m - 1, d - 1),
      ArrowRight: () => new Date(y, m - 1, d + 1),
      ArrowUp: () => new Date(y, m - 1, d - 7),
      ArrowDown: () => new Date(y, m - 1, d + 7),
      Home: () => new Date(y, m - 1, d - weekday),
      End: () => new Date(y, m - 1, d + 6 - weekday),
      PageUp: () => new Date(y, m - 2, Math.min(d, new Date(y, m - 1, 0).getDate())),
      PageDown: () => new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate())),
    };
    if (!target[e.key]) return;
    e.preventDefault();
    const n = target[e.key]();
    const key = keyOf(n.getFullYear(), n.getMonth(), n.getDate());
    if (n.getMonth() !== cursor.m) {
      setCursor({ y: n.getFullYear(), m: n.getMonth() });
      // A new month on screen: its list starts empty rather than showing a day from the old month.
      setPicked(null);
    }
    setFocusKey(key);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus());
  };

  const pickedMarks = picked ? (byDay.get(picked) ?? []) : [];
  const pickedDate = picked ? new Date(`${picked}T12:00:00`) : null;
  const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(cursor.y, cursor.m, 15));
  const monthCount = cells.filter((c) => c.inMonth).reduce((n, c) => n + (byDay.get(c.key)?.length ?? 0), 0);

  return (
    <div className="cal">
      <div className="cal-head">
        <div className="cal-nav">
          <button className="icon-btn" onClick={() => move(-1)} aria-label="Previous month">
            <Icon name="chevron-left" />
          </button>
          <h3 className="cal-title" aria-live="polite">
            <span className="m-long">{monthFmt.format(new Date(cursor.y, cursor.m, 15))}</span>
            <span className="m-short" aria-hidden="true">
              {shortMonthFmt.format(new Date(cursor.y, cursor.m, 15))}
            </span>
          </h3>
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
        <ul className="cal-legend" aria-label="Colour key">
          <li className="k-reg">Registration opens or closes</li>
          <li className="k-live">Starts, or live now</li>
          <li className="k-end">Ends</li>
        </ul>
      </div>
      <p className="muted small cal-sum">
        {monthCount
          ? `${monthCount.toLocaleString('en')} registration, start and end dates in ${monthName}. Select a day to list them.`
          : `No registration, start or end dates in ${monthName}.`}
      </p>

      <table className="cal-grid" ref={grid} aria-label={`Calendar for ${monthName} ${cursor.y}. Arrow keys move between days; Enter lists a day's events.`} onKeyDown={onGridKey}>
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
                if (isToday) counts.live += liveOther.length;
                const shown = marks.slice(0, 3);
                return (
                  <td key={c.key} className={`${c.inMonth ? '' : 'out '}${isToday ? 'today ' : ''}${picked === c.key ? 'picked' : ''}`}>
                    <button
                      className="cal-day"
                      data-day={c.key}
                      tabIndex={c.key === tabKey ? 0 : -1}
                      onClick={() => pick(c.key)}
                      aria-pressed={picked === c.key}
                      aria-label={`${dayFmt.format(new Date(`${c.key}T12:00:00`))}: ${marks.length} key ${marks.length === 1 ? 'date' : 'dates'}${isToday && liveOther.length ? `, ${liveOther.length} live now` : ''}`}
                    >
                      <span className="cal-n">{c.day}</span>
                      {/* Phones: coloured counts instead of titles */}
                      <span className="cal-dots" aria-hidden="true">
                        {(['reg', 'live', 'end'] as const).map((k) => (counts[k] ? <span key={k} className={`dot k-${k}`}>{counts[k]}</span> : null))}
                      </span>
                    </button>
                    <ul className="cal-marks">
                      {isToday && liveOther.length > 0 && (
                        <li>
                          <button className="cal-chip k-live" tabIndex={-1} onClick={() => pick(c.key)} aria-label={`${liveOther.length} events live now, today`}>
                            {liveOther.length} live now
                          </button>
                        </li>
                      )}
                      {shown.map((m, i) => (
                        <li key={`${m.h.id}-${m.kind}-${i}`}>
                          <button
                            className={`cal-chip k-${KIND_CLASS[m.kind]}`}
                            tabIndex={-1}
                            onClick={() => onOpen(m.h)}
                            title={`${KIND_LABEL[m.kind]}: ${m.h.title}`}
                            aria-label={`${KIND_LABEL[m.kind]}: ${m.h.title}, ${dayFmt.format(new Date(`${c.key}T12:00:00`))}`}
                          >
                            {m.h.title}
                          </button>
                        </li>
                      ))}
                      {marks.length > shown.length && (
                        <li>
                          <button
                            className="cal-more"
                            tabIndex={-1}
                            onClick={() => pick(c.key)}
                            aria-label={`${marks.length - shown.length} more dates on ${dayFmt.format(new Date(`${c.key}T12:00:00`))}`}
                          >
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
          <h4 ref={list} tabIndex={-1}>
            {dayFmt.format(pickedDate)}
          </h4>
          {pickedMarks.length === 0 && !(picked === todayKey && liveOther.length) ? (
            <p className="muted">No registration, start or end dates on this day.</p>
          ) : (
            <>
              {ORDER.map((kind) => {
                const group = pickedMarks.filter((m) => m.kind === kind);
                if (!group.length) return null;
                return (
                  <div key={kind} className="cal-group">
                    <span className={`cal-tag k-${KIND_CLASS[kind]}`}>
                      {KIND_LABEL[kind]} · {group.length}
                    </span>
                    <ul>
                      {group.map((m, i) => (
                        <li key={`${m.h.id}-${i}`}>
                          <button className="linkish" onClick={() => onOpen(m.h)}>
                            {m.h.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              {picked === todayKey && liveOther.length > 0 && (
                <div className="cal-group">
                  <span className="cal-tag k-live">Live now · {liveOther.length}</span>
                  <p>
                    {liveOther.length.toLocaleString('en')} more {liveOther.length === 1 ? 'event is' : 'events are'} running today.{' '}
                    <button className="linkish" onClick={onShowLive}>
                      Show them in the list
                    </button>
                  </p>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
