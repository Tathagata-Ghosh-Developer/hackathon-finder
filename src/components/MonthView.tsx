import { useMemo } from 'react';
import type { Hackathon } from '../../shared/types.ts';
import { dateOnly, deadlineDay, prizeLine, shortDate } from '../lib/format.ts';
import { MODE_LABEL, STATUS_LABEL } from '../lib/labels.ts';

const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

/** Groups events by the month they start (live events under "Happening now"). */
export function MonthView({ items, onOpen }: { items: Hackathon[]; onOpen: (h: Hackathon) => void }) {
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; sortKey: number; items: Hackathon[] }>();
    for (const h of items) {
      let key: string;
      let label: string;
      let sortKey: number;
      if (h.status === 'ongoing') {
        key = 'now';
        label = 'Happening now';
        sortKey = 0;
      } else if (h.dates.start) {
        // A date without a time is a calendar date: group it by its own month, not the visitor's local one.
        const d = new Date(h.dates.start);
        const utc = dateOnly(h.dates.start);
        const y = utc ? d.getUTCFullYear() : d.getFullYear();
        const mo = utc ? d.getUTCMonth() : d.getMonth();
        key = `${y}-${mo}`;
        label = monthFmt.format(new Date(Date.UTC(y, mo, 15)));
        sortKey = y * 12 + mo;
      } else {
        key = 'tba';
        label = 'Start date not announced';
        sortKey = Number.MAX_SAFE_INTEGER;
      }
      const g = m.get(key) ?? { label, sortKey, items: [] };
      g.items.push(h);
      m.set(key, g);
    }
    const endOf = (h: Hackathon) => Date.parse(h.dates.end ?? h.dates.registrationEnd ?? '') || Number.MAX_SAFE_INTEGER;
    for (const [key, g] of m)
      g.items.sort((a, b) => (key === 'now' ? endOf(a) - endOf(b) : Date.parse(a.dates.start ?? '') - Date.parse(b.dates.start ?? '')));
    return [...m.values()].sort((a, b) => a.sortKey - b.sortKey);
  }, [items]);

  return (
    <div className="months">
      {groups.map((g) => (
        <section key={g.label} className="month" aria-label={g.label}>
          <h2 className="month-title">
            {g.label} <span className="muted">{g.items.length}</span>
          </h2>
          <ul className="month-list">
            {g.items.map((h) => (
              <li key={h.id}>
                <button className="month-row" onClick={() => onOpen(h)}>
                  <time className="mono month-date">
                    {h.status === 'ongoing' && (h.dates.end ?? h.dates.registrationEnd)
                      ? `Ends ${deadlineDay(h.dates.end ?? h.dates.registrationEnd)}`
                      : h.dates.start
                        ? shortDate(h.dates.start)
                        : h.dates.registrationEnd
                          ? `Closes ${deadlineDay(h.dates.registrationEnd)}`
                          : h.dates.end
                            ? `Ends ${deadlineDay(h.dates.end)}`
                            : 'TBA'}
                  </time>
                  <span className="month-name">{h.title}</span>
                  <span className="month-meta muted">
                    {h.mode === 'online' ? 'Online' : (h.location?.city ?? h.location?.country ?? MODE_LABEL[h.mode])}
                    {prizeLine(h) ? ` · ${prizeLine(h)}` : ''}
                  </span>
                  <span className={`status status-${h.status}`}>{STATUS_LABEL[h.status]}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
