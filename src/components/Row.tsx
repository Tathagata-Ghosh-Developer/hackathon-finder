import { memo } from 'react';
import type { Hackathon } from '../../shared/types.ts';
import { countdown, prizeLine, range } from '../lib/format.ts';
import { AUDIENCE_LABEL, DOMAIN_LABEL, MODE_LABEL, SOURCE_LABEL, STATUS_LABEL } from '../lib/labels.ts';
import { LEVEL, LOOT_COLOR, LOOT_LABEL, lootOf } from '../game/loot.ts';
import { Icon } from './Icon.tsx';
import { Logo } from './Logo.tsx';

export const Row = memo(function Row({ h, onOpen, onAccept, accepted }: {
  h: Hackathon;
  onOpen: (h: Hackathon) => void;
  onAccept: (h: Hackathon) => void;
  accepted: boolean;
}) {
  const loot = lootOf(h);
  const cd = countdown(h);
  const prize = prizeLine(h);
  const where = h.mode === 'online' ? 'Online' : (h.location?.city ?? h.location?.text ?? h.location?.country ?? MODE_LABEL[h.mode]);
  const country = h.mode !== 'online' && h.location?.country && h.location.country !== where ? `, ${h.location.country}` : '';
  const audience = h.audience.includes('open') ? 'Open to all' : h.audience.map((a) => AUDIENCE_LABEL[a]).join(', ');

  return (
    <article className="row">
      <Logo h={h} />
      <div className="row-main">
        <h3 className="row-title">
          <button className="row-open" onClick={() => onOpen(h)}>
            {h.title}
          </button>
        </h3>
        <p className="row-org">
          {h.organizer && <span>{h.organizer}</span>}
          <span className="muted">on {h.sources.map((s) => SOURCE_LABEL[s]).join(' + ')}</span>
          {h.trust.level === 'verified' && (
            <span className="verified" title="Passed every automatic listing check; no person has reviewed it">
              <Icon name="check" size={14} />
              Auto-checked
            </span>
          )}
        </p>

        <dl className="row-facts">
          <div>
            <dt className="sr-only">Status</dt>
            <dd>
              <span className={`status status-${h.status}`}>{STATUS_LABEL[h.status]}</span>
              {cd && <span className={cd.urgent ? 'urgent' : 'muted'}>{cd.text}</span>}
            </dd>
          </div>
          <div>
            <dt className="sr-only">Dates</dt>
            <dd className="mono">{range(h.dates.start, h.dates.end) || range(h.dates.registrationStart, h.dates.registrationEnd)}</dd>
          </div>
          <div>
            <dt className="sr-only">Where</dt>
            <dd>
              <Icon name={h.mode === 'online' ? 'globe' : 'pin'} size={15} />
              {where}
              {country}
              {h.mode === 'hybrid' && <span className="muted"> · hybrid</span>}
            </dd>
          </div>
          {prize && (
            <div>
              <dt className="sr-only">Prize</dt>
              <dd className="mono">
                <span className="loot-dot" style={{ background: LOOT_COLOR[loot] }} title={LOOT_LABEL[loot]} />
                {prize}
              </dd>
            </div>
          )}
        </dl>

        <ul className="row-tags" aria-label="Labels">
          <li className="tier">
            <span className="lvl">{LEVEL[h.tier].n}</span> {LEVEL[h.tier].name}
          </li>
          <li>{audience}</li>
          {h.domains.slice(0, 3).map((d) => (
            <li key={d}>{DOMAIN_LABEL[d]}</li>
          ))}
        </ul>
      </div>

      <div className="row-actions">
        <a className="btn btn-primary" href={h.registrationUrl} target="_blank" rel="noopener noreferrer">
          Register
          <Icon name="external" size={15} />
          <span className="sr-only">for {h.title} (opens a new tab)</span>
        </a>
        <button className={`btn btn-quiet accept${accepted ? ' is-on' : ''}`} aria-pressed={accepted} onClick={() => onAccept(h)}>
          {accepted ? 'In quest log' : 'Accept quest'}
        </button>
      </div>
    </article>
  );
});
