import { useEffect, useRef, useState } from 'react';
import type { Hackathon } from '../../shared/types.ts';
import { downloadIcs, googleCalendarUrl } from '../lib/calendar.ts';
import { countdown, longDate, money, shortDate } from '../lib/format.ts';
import {
  AUDIENCE_LABEL, DOMAIN_LABEL, KIND_LABEL, MODE_LABEL, SOURCE_LABEL, STATUS_LABEL, TIER_HINT, TRUST_CHECK_LABEL,
} from '../lib/labels.ts';
import { Icon } from './Icon.tsx';
import { Ratings } from './Ratings.tsx';
import { ratingsEnabled } from '../game/ratings.ts';
import { LEVEL, LOOT_COLOR, LOOT_LABEL, LOOT_RANGE, lootOf } from '../game/loot.ts';
import { Logo } from './Logo.tsx';

export function DetailDialog({ item: h, onClose, accepted, onAccept, onShowOnGlobe }: {
  item: Hackathon;
  onClose: () => void;
  accepted: boolean;
  onAccept: () => void;
  onShowOnGlobe?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, [onClose]);

  const cd = countdown(h);
  const gcal = googleCalendarUrl(h);
  const share = async () => {
    const url = location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: h.title, url });
        return;
      } catch {
        /* the visitor closed the share sheet */
      }
    }
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const where =
    h.mode === 'online'
      ? 'Online'
      : [h.location?.text ?? h.location?.city, h.location?.country && !h.location?.text?.includes(h.location.country) ? h.location.country : '']
          .filter(Boolean)
          .join(', ');

  return (
    <dialog
      ref={ref}
      className="detail"
      aria-labelledby="detail-title"
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="detail-inner">
        <header className="detail-head">
          <Logo h={h} size={56} />
          <div>
            <h2 id="detail-title">{h.title}</h2>
            {h.organizer && <p className="muted">by {h.organizer}</p>}
            <p className="detail-status">
              <span className={`status status-${h.status}`}>{STATUS_LABEL[h.status]}</span>
              {cd && <span className={cd.urgent ? 'urgent' : 'muted'}>{cd.text}</span>}
            </p>
          </div>
          <button className="icon-btn detail-close" onClick={onClose} aria-label="Close details">
            <Icon name="close" />
          </button>
        </header>

        <div className="detail-actions">
          <a className="btn btn-primary" href={h.registrationUrl} target="_blank" rel="noopener noreferrer">
            Register on {SOURCE_LABEL[h.source]}
            <Icon name="external" size={15} />
          </a>
          {gcal && (
            <a className="btn" href={gcal} target="_blank" rel="noopener noreferrer">
              Add to Google Calendar
            </a>
          )}
          {gcal && (
            <button className="btn" onClick={() => downloadIcs(h)}>
              Download .ics
            </button>
          )}
          <button className={`btn accept${accepted ? ' is-on' : ''}`} aria-pressed={accepted} onClick={onAccept}>
            {accepted ? 'In quest log' : 'Accept quest'}
          </button>
          {onShowOnGlobe && (
            <button className="btn" onClick={onShowOnGlobe}>
              <Icon name="globe" size={15} />
              Show on globe
            </button>
          )}
          <button className="btn btn-quiet" onClick={share}>
            {copied ? 'Link copied' : 'Share link'}
          </button>
        </div>

        <Timeline h={h} />

        <dl className="facts">
          <Fact label="Format">{MODE_LABEL[h.mode]}{h.mode !== 'online' && where ? ` · ${where}` : ''}</Fact>
          <Fact label="Type">{KIND_LABEL[h.kind]}</Fact>
          <Fact label="Level">
            {LEVEL[h.tier].n} · {LEVEL[h.tier].name}
            <span className="fact-sub">{TIER_HINT[h.tier]}</span>
          </Fact>
          <Fact label="Who can join">
            {h.audience.includes('open') ? 'Open to all' : h.audience.map((a) => AUDIENCE_LABEL[a]).join(', ')}
            {h.eligibility && <span className="fact-sub">“{h.eligibility}”</span>}
          </Fact>
          <Fact label="Loot">
            <span className="loot-dot" style={{ background: LOOT_COLOR[lootOf(h)] }} />
            {LOOT_LABEL[lootOf(h)]}
            <span className="fact-sub">{LOOT_RANGE[lootOf(h)]}</span>
          </Fact>
          <Fact label="Prizes">
            {h.prize.amount && h.prize.currency ? (
              <>
                <span className="mono">{money(h.prize.amount, h.prize.currency)}</span>
                {h.prize.currency !== 'USD' && h.prize.usd ? <span className="muted"> ≈ {money(h.prize.usd)}</span> : null}
              </>
            ) : (
              (h.prize.text ?? 'Not stated')
            )}
            <span className="fact-sub">
              {[h.prize.hasCash && 'Cash', h.prize.hasGoodies && 'Swag or credits', h.prize.hasJobs && 'Internship or job offers']
                .filter(Boolean)
                .join(' · ')}
            </span>
          </Fact>
          {h.team && (
            <Fact label="Team size">
              {h.team.min && h.team.max && h.team.min !== h.team.max ? `${h.team.min} to ${h.team.max}` : `Up to ${h.team.max ?? h.team.min}`}
            </Fact>
          )}
          <Fact label="Entry fee">{h.fee === 'paid' ? 'Paid' : h.fee === 'free' ? 'Free' : 'Not stated'}</Fact>
          {h.participants ? <Fact label="Registered">{h.participants.toLocaleString('en')}</Fact> : null}
        </dl>

        {h.description && (
          <section className="detail-sec">
            <h3>About</h3>
            <p>{h.description}</p>
          </section>
        )}

        <section className="detail-sec">
          <h3>Domains and themes</h3>
          <ul className="row-tags">
            {h.domains.map((d) => (
              <li key={d}>{DOMAIN_LABEL[d]}</li>
            ))}
            {h.tags
              .filter((t) => !h.domains.some((d) => DOMAIN_LABEL[d].toLowerCase() === t.toLowerCase()))
              .slice(0, 8)
              .map((t) => (
                <li key={t} className="tag-raw">
                  {t}
                </li>
              ))}
          </ul>
        </section>

        {ratingsEnabled && <Ratings id={h.id} />}

        <section className="detail-sec">
          <h3>Automatic checks this listing passed</h3>
          <ul className="checks">
            {h.trust.checks.map((c) => (
              <li key={c}>
                <Icon name="check" size={14} />
                {TRUST_CHECK_LABEL[c] ?? c}
              </li>
            ))}
          </ul>
          <p className="muted small">
            Found on {h.sources.map((s) => SOURCE_LABEL[s]).join(', ')}. First seen {shortDate(h.firstSeen)}. These checks run
            automatically; no person has reviewed this event. Rules and dates can change: the registration page is the final word.
          </p>
          <p className="small">
            <a href={h.url} target="_blank" rel="noopener noreferrer">
              Original listing
            </a>
          </p>
        </section>
      </div>
    </dialog>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Timeline({ h }: { h: Hackathon }) {
  const steps = [
    ['Registration opens', h.dates.registrationStart],
    ['Registration closes', h.dates.registrationEnd],
    ['Event starts', h.dates.start],
    ['Event ends', h.dates.end],
  ].filter((s): s is [string, string] => Boolean(s[1]));
  if (!steps.length) return null;
  const now = Date.now();
  return (
    <ol className="timeline" aria-label="Timeline">
      {steps.map(([label, iso]) => {
        const past = Date.parse(iso) < now;
        return (
          <li key={label} className={past ? 'past' : ''}>
            <span className="tl-dot" aria-hidden="true" />
            <span className="tl-label">{label}</span>
            <time className="mono" dateTime={iso}>
              {longDate(iso)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
