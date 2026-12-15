import { memo } from 'react';
import { motion } from 'motion/react';
import { IsoCube } from '../game/IsoCube.tsx';
import { motionTokens, springs } from '../lib/motion-tokens.ts';
import type { Hackathon } from '../../shared/types.ts';
import { countdown, deadlineDay, deadlineOf, prizeLine, range, shortDate } from '../lib/format.ts';
import { AUDIENCE_LABEL, DOMAIN_LABEL, MODE_LABEL, SOURCE_LABEL, STATUS_LABEL } from '../lib/labels.ts';
import { LEVEL, LEVEL_TONE, LOOT_COLOR, LOOT_LABEL, lootOf } from '../game/loot.ts';
import { Icon } from './Icon.tsx';
import { Logo } from './Logo.tsx';
import { QuestRoute } from './QuestRoute.tsx';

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
    <motion.article className="row" layout="position" transition={springs.gentle}>
      <Logo h={h} />
      <div className="row-main">
        <h3 className="row-title">
          <button className="row-open" onClick={() => onOpen(h)}>
            {h.title}
          </button>
        </h3>
        <p className="row-org">
          {h.organizer && <span>{h.organizer}</span>}
          <span className="muted">on {h.sources.map((s) => (s === 'curated' ? "the organiser's site" : SOURCE_LABEL[s])).join(' and ')}</span>
          {h.trust.level === 'verified' && (
            <span className="verified" title="Dates published, organiser named and no entry fee mentioned, checked automatically. No person has reviewed it.">
              <Icon name="check" size={14} />
              Auto-checked
            </span>
          )}
        </p>
        {h.ai?.summary && (
          <p className="row-summary">
            <span className="muted">AI summary: </span>
            {h.ai.summary}
          </p>
        )}

        <dl className="row-facts">
          <div>
            <dt className="sr-only">Status</dt>
            <dd>
              <span className={`status status-${h.status}`}>{STATUS_LABEL[h.status]}</span>
              {cd && (
                <span className={`cd k-${cd.kind}${cd.urgent ? ' urgent' : ''}`}>
                  {deadlineDay(deadlineOf(h))} · {cd.text}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="sr-only">Dates</dt>
            <dd className="mono">
              {h.dates.start
                ? range(h.dates.start, h.dates.end)
                : h.dates.end
                  ? `${h.status === 'open' && !h.dates.registrationEnd ? 'Closes' : 'Ends'} ${shortDate(h.dates.end)}`
                  : h.dates.registrationEnd
                    ? `Registration ${h.dates.registrationStart ? `${shortDate(h.dates.registrationStart)} to ` : 'until '}${deadlineDay(h.dates.registrationEnd)}`
                    : ''}
            </dd>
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
          <div>
            <dt className="sr-only">Prize</dt>
            <dd className="mono">
              <span className="loot-dot" style={{ background: LOOT_COLOR[loot] }} title={LOOT_LABEL[loot]} />
              {prize ?? <span className="muted">Prize not stated</span>}
            </dd>
          </div>
        </dl>

        <QuestRoute h={h} />

        <ul className="row-tags" aria-label="Labels">
          <li className="tier">
            <span className="iso-inline">
              <IsoCube tone={LEVEL_TONE[h.tier]} size={11} tilt={false} />
            </span>
            <span className="pixel lvl-n">{LEVEL[h.tier].n}</span> {LEVEL[h.tier].name}
          </li>
          {h.sources.includes('mlh') && <li className="flag flag-good">MLH member event</li>}
          {h.fee === 'paid' && <li className="flag flag-warn">Entry fee</li>}
          <li>{audience}</li>
          {h.domains.slice(0, 3).map((d) => (
            <li key={d}>{DOMAIN_LABEL[d]}</li>
          ))}
        </ul>
      </div>

      <div className="row-actions">
        <a className="btn" href={h.registrationUrl} target="_blank" rel="noopener noreferrer">
          Register
          <Icon name="external" size={15} />
          <span className="sr-only">for {h.title} (opens a new tab)</span>
        </a>
        <motion.button
          className={`btn accept${accepted ? ' is-on' : ''}`}
          aria-pressed={accepted}
          onClick={() => onAccept(h)}
          whileTap={{ scale: motionTokens.scale.press }}
          transition={springs.snappy}
        >
          {accepted ? 'In quest log' : 'Accept quest'}
        </motion.button>
      </div>
    </motion.article>
  );
});
