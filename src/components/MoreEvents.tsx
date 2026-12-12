import { useState } from 'react';
import { Icon } from './Icon.tsx';

/**
 * Public Luma calendars run by hackathon organisers, shown through Luma's own embed (luma.com/embed/calendar/<id>/events).
 * Nothing is copied into our data: Luma renders the list and handles registration. The iframe loads only after the
 * visitor asks for it, so opening the site makes no request to Luma.
 */
const CALENDARS = [
  { name: 'WeMakeDevs', id: 'cal-G9rNvcoz3r4AGfv', page: 'https://luma.com/wemakedevs' },
  { name: 'The AI Collective', id: 'cal-E74MDlDKBaeAwXK', page: 'https://luma.com/genai-collective' },
  { name: 'AI Tinkerers', id: 'cal-UCNcNUQEeTHdcnt', page: 'https://luma.com/aitinkerers' },
  { name: 'ETHGlobal', id: 'cal-4BIGfE8WhTFQj9H', page: 'https://luma.com/ethglobal' },
] as const;

export function MoreEvents() {
  const [open, setOpen] = useState(false);
  const [cal, setCal] = useState<(typeof CALENDARS)[number]>(CALENDARS[0]);

  return (
    <section className="more-events wrap" aria-labelledby="more-title">
      <h2 id="more-title" className="display">
        More places to find events
      </h2>
      <p className="muted">
        Listings run by other people, not checked by this site. Try them for meetups, talks and community hackathons that Devpost,
        Unstop and the other sources here do not list.
      </p>

      <ul className="more-links">
        <li>
          <a href="https://www.heapheaphurray.com" target="_blank" rel="noopener noreferrer">
            Heap Heap Hurray
            <Icon name="external" size={14} />
          </a>
          <span className="muted">A free newsletter of tech events in India: conferences, meetups and hackathons.</span>
        </li>
        <li>
          <a href="https://luma.com/discover" target="_blank" rel="noopener noreferrer">
            Luma Discover
            <Icon name="external" size={14} />
          </a>
          <span className="muted">Community events worldwide, browsable by city and topic.</span>
        </li>
      </ul>

      <div className="luma-panel">
        <div className="luma-head">
          <h3>Organiser calendars on Luma</h3>
          {!open && (
            <button
              className="btn"
              onClick={() => {
                setOpen(true);
                // The button disappears once the calendars show, so keyboard focus moves to the first calendar choice.
                requestAnimationFrame(() => document.querySelector<HTMLElement>('.luma-tabs button')?.focus());
              }}
            >
              Show Luma calendars
            </button>
          )}
        </div>
        <p className="muted small">
          Four organisers' public calendars, shown by Luma exactly as posted. They mix meetups and talks with hackathons and are not in
          this site's checks, filters, map, calendar or quest routes. Showing them loads content from luma.com.
        </p>
        {open && (
          <>
            <div className="luma-tabs" role="group" aria-label="Organiser calendars">
              {CALENDARS.map((c) => (
                <button key={c.id} aria-pressed={c.id === cal.id} className={c.id === cal.id ? 'chip chip-on' : 'chip'} onClick={() => setCal(c)}>
                  {c.name}
                </button>
              ))}
            </div>
            <iframe
              key={cal.id}
              className="luma-frame"
              src={`https://luma.com/embed/calendar/${cal.id}/events`}
              title={`${cal.name} events on Luma`}
              loading="lazy"
              referrerPolicy="no-referrer"
              allow="fullscreen; payment"
            />
            <p className="small">
              <a href={cal.page} target="_blank" rel="noopener noreferrer">
                Open {cal.name} on Luma
              </a>
            </p>
            <p className="muted small luma-credit">
              Calendar and event pages by{' '}
              <a href="https://luma.com" target="_blank" rel="noopener noreferrer">
                Luma
              </a>
              . Events belong to their organisers.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
