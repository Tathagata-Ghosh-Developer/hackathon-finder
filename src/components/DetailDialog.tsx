import { useEffect, useRef, useState } from 'react';
import { useReturnFocus } from '../lib/focus.ts';
import type { Hackathon } from '../../shared/types.ts';
import { downloadIcs, googleCalendarUrl } from '../lib/calendar.ts';
import { countdown, dateOnly, daysLeft, deadlineMs, deadlineOf, deadlineVerb, devpostDates, devpostPrize, hostOf, longDate, money, shortDate } from '../lib/format.ts';
import { motion } from 'motion/react';
import { Countdown } from '../game/Countdown.tsx';
import { IsoCube } from '../game/IsoCube.tsx';
import { Bit, Clutch, Gob } from '../game/Voxel.tsx';
import { motionTokens, springs } from '../lib/motion-tokens.ts';
import {
  AUDIENCE_LABEL, DOMAIN_LABEL, KIND_LABEL, MODE_LABEL, SOURCE_LABEL, STATUS_LABEL, TIER_HINT, TRUST_CHECK_LABEL,
} from '../lib/labels.ts';
import { Icon } from './Icon.tsx';
import { Ratings } from './Ratings.tsx';
import { ratingsEnabled } from '../game/ratings.ts';
import { LEVEL, LEVEL_TONE, LOOT_COLOR, LOOT_LABEL, LOOT_RANGE, lootOf } from '../game/loot.ts';
import { Logo } from './Logo.tsx';
import { QuestRoute } from './QuestRoute.tsx';
import { routeOf } from '../lib/phases.ts';

const AI_FLAG: Record<string, string> = {
  'pay-to-enter': 'Asks for payment to take part',
  'guaranteed-job-claim': 'Promises a guaranteed job or placement',
  'no-organiser': 'No organiser named',
  'contact-off-platform': 'Asks you to register off the platform',
  'unclear-prize': 'Prize is unclear',
};

export function DetailDialog({ item: h, onClose, accepted, onAccept, onShowOnGlobe }: {
  item: Hackathon;
  onClose: () => void;
  accepted: boolean;
  onAccept: () => void;
  onShowOnGlobe?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  useReturnFocus();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) {
      d.showModal();
      // Toasts already on screen re-stack above the panel that just opened.
      dispatchEvent(new Event('hf:modal-open'));
    }
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, [onClose]);

  const cd = countdown(h);
  const deadline = deadlineOf(h);
  const verb = deadlineVerb(h);
  const reportUrl = `https://github.com/Tathagata-Ghosh-Developer/hackathon-finder/issues/new?${new URLSearchParams({
    title: `Listing problem: ${h.title}`,
    body: `Listing: ${h.title}\nID: ${h.id}\nSource page: ${h.url}\n\nWhat is wrong (fake, closed, wrong dates, wrong prize, fee not shown...):\n`,
    labels: 'listing-report',
  })}`;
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
            {h.organizer && <p className="muted detail-org">by {h.organizer}</p>}
            <p className="detail-status">
              <span className={`status status-${h.status}`}>{STATUS_LABEL[h.status]}</span>
              {cd && <span className={`cd k-${cd.kind}${cd.urgent ? ' urgent' : ''}`}>{cd.text}</span>}
            </p>
          </div>
          <button className="icon-btn detail-close" onClick={onClose} aria-label="Close details">
            <Icon name="close" />
          </button>
        </header>

        <div className="detail-actions">
          <a className="btn btn-primary" href={h.registrationUrl} target="_blank" rel="noopener noreferrer">
            Register on {hostOf(h.registrationUrl)}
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
          <motion.button
            className={`btn accept${accepted ? ' is-on' : ''}`}
            aria-pressed={accepted}
            onClick={onAccept}
            whileTap={{ scale: motionTokens.scale.press }}
            transition={springs.snappy}
          >
            {accepted ? 'In quest log' : 'Accept quest'}
          </motion.button>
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

        {/* The route comes first after the actions, so Dash's run is in view when the panel opens. */}
        {routeOf(h) ? (
          <section className="detail-sec" aria-labelledby="route-title">
            <h3 id="route-title">Quest route</h3>
            <QuestRoute h={h} full />
          </section>
        ) : (
          <Timeline h={h} />
        )}

        {h.ai && (
          <section className="detail-sec ai-notes" aria-labelledby="ai-title">
            <div className="ai-head">
              <Bit size={40} />
              <h3 id="ai-title">Summary and prep tips</h3>
            </div>
            <p>{h.ai.summary}</p>
            {h.ai.tips.length > 0 && (
              <ol className="ai-tips">
                {h.ai.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            )}
            {h.ai.flags.length > 0 && (
              <div className="flags">
                {h.ai.flags.map((f) => (
                  <span key={f} className="flag flag-warn">
                    {AI_FLAG[f] ?? f}
                  </span>
                ))}
              </div>
            )}
            <p className="muted small">
              Written by an AI model ({h.ai.model.replace(/:free$/, '')}) from the listing text{h.past?.editions.length ? ' and past Devpost results' : ' only'},
              so it can be wrong. Check the registration page before you rely on it.
            </p>
          </section>
        )}

        {h.past && h.past.editions.length > 0 && (
          <section className="detail-sec past" aria-labelledby="past-title">
            <h3 id="past-title">Previous editions</h3>
            {h.past.editions.map((e) => (
              <div key={e.url} className="past-ed">
                <p className="past-head">
                  <a href={e.url} target="_blank" rel="noopener noreferrer">
                    {e.title}
                  </a>
                  <span className="muted small">
                    {[devpostDates(e.dates), e.projects ? `${e.projects.toLocaleString('en')} projects` : '', e.registrations ? `${e.registrations.toLocaleString('en')} registered` : '', devpostPrize(e.prize) ? `${devpostPrize(e.prize)} in prizes` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </p>
                {e.winners.length > 0 && (
                  <ul className="past-winners">
                    {e.winners.slice(0, 4).map((w) => (
                      <li key={w.url || w.name}>
                        <span className="iso-inline">
                          <IsoCube tone="gold" size={9} tilt={false} />
                        </span>
                        <span>
                          <a href={w.url} target="_blank" rel="noopener noreferrer">
                            {w.name}
                          </a>
                          {w.awards[0] && <span className="muted small"> · {w.awards[0]}</span>}
                          {w.tagline && <span className="past-tag">{w.tagline}</span>}
                          {w.tech.length > 0 && <span className="past-tech">{w.tech.slice(0, 6).join(' · ')}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            <p className="muted small">Winners as listed in each edition's Devpost gallery.</p>
          </section>
        )}

        {deadline && deadlineMs(deadline) > Date.now() && (
          <section className="detail-sec" aria-label="Time left">
            <h3>
              {(daysLeft(deadline) ?? 0) < 0
                ? verb === 'Closes'
                  ? 'Registration deadline'
                  : verb === 'Starts'
                    ? 'Start date'
                    : 'End date'
                : verb === 'Closes'
                  ? 'Time left to register'
                  : verb === 'Starts'
                    ? 'Time until it starts'
                    : 'Time until it ends'}
            </h3>
            {dateOnly(deadline) ? (
              // No time given: a ticking timer would guess one. Say the date plainly, then the safe reading.
              <>
                <p className={`deadline-date k-${cd?.kind ?? 'reg'}${cd?.urgent ? ' urgent' : ''}`}>
                  {longDate(deadline)} · {cd?.text}
                </p>
                <p className="deadline-when">
                  {(() => {
                    const d = daysLeft(deadline) ?? 0;
                    const act = verb === 'Closes' ? 'register' : verb === 'Starts' ? 'be ready' : 'submit';
                    if (d < 0) return 'The listing gives a date but no time, and that date has passed where you are. Check the event page before you rely on it.';
                    if (d === 0) return `The listing gives a date but no time, so ${act === 'be ready' ? 'be ready early today' : `${act} as early today as you can`}.`;
                    return `The listing gives a date but no time, so to be safe, ${act} by the end of the day before.`;
                  })()}
                </p>
              </>
            ) : (
              <>
                <div className={`countdown-wrap k-${cd?.kind ?? 'reg'}${cd?.urgent ? ' urgent' : ''}`}>
                  <Countdown to={deadline} label={verb === 'Closes' ? `Time left to register for ${h.title}` : verb === 'Starts' ? `Time until ${h.title} starts` : `Time until ${h.title} ends`} />
                </div>
                <p className="deadline-when">
                  {(() => {
                    // Midnight closes the day before: say which day, not the next date at 00:00.
                    const t = new Date(deadline);
                    return t.getHours() === 0 && t.getMinutes() === 0
                      ? `Midnight at the end of ${longDate(new Date(Date.parse(deadline) - 60_000).toISOString()).replace(/,\s*\d\d:\d\d$/, '')} (your local time)`
                      : `${longDate(deadline)} (your local time)`;
                  })()}
                </p>
              </>
            )}
            {cd?.urgent && (
              <div className="cameo">
                <Clutch
                  size={52}
                  say={(() => {
                    const d = daysLeft(deadline) ?? 7;
                    if (d < 0) return 'Check the page, quick';
                    if (verb === 'Ends') return d <= 1 ? 'Final stretch, ship it' : `${d} days left, keep shipping`;
                    if (verb === 'Starts') return d <= 1 ? 'Kickoff is close' : `Kickoff in ${d} days`;
                    return d === 0 ? 'Entries close today' : d === 1 ? 'Entries close tomorrow' : `Entries close in ${d} days`;
                  })()}
                />
              </div>
            )}
          </section>
        )}

        {(h.sources.includes('mlh') || h.fee === 'paid' || h.trust.checks.includes('community-flagged')) && (
          <div className="flags" aria-label="Flags">
            {h.sources.includes('mlh') && <span className="flag flag-good">MLH member event: free to enter, published rules</span>}
            {h.fee === 'paid' && <span className="flag flag-warn">Entry fee: check what it pays for before you register</span>}
            {h.trust.checks.includes('community-flagged') && <span className="flag flag-warn">Reported as suspicious by visitors</span>}
          </div>
        )}


        <dl className="facts">
          <Fact label="Format">{MODE_LABEL[h.mode]}{h.mode !== 'online' && where ? ` · ${where}` : ''}</Fact>
          <Fact label="Type">{KIND_LABEL[h.kind]}</Fact>
          <Fact label="Level">
            <span className="iso-inline">
              <IsoCube tone={LEVEL_TONE[h.tier]} size={12} tilt={false} />
            </span>{' '}
            <span className="pixel">{LEVEL[h.tier].n}</span> · {LEVEL[h.tier].name}
            <span className="fact-sub">{TIER_HINT[h.tier]}</span>
          </Fact>
          <Fact label="Who can join">
            {h.audience.includes('open') ? 'Open to all' : h.audience.map((a) => AUDIENCE_LABEL[a]).join(', ')}
            {h.eligibility && <span className="fact-sub">“{h.eligibility}”</span>}
          </Fact>
          {lootOf(h) === 'gold' && (
            <div className="fact cameo-fact">
              <Gob size={48} say="Gold loot spotted" />
            </div>
          )}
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
          <Fact label="Entry fee">
            {h.fee === 'paid' ? 'Paid' : h.fee === 'free' ? 'Free' : h.sources.includes('mlh') ? 'Free (MLH member event)' : 'Not stated'}
          </Fact>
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
          <h3>Checks this listing passed</h3>
          <ul className="checks">
            {/* Warnings are not passes: they show as flags above, never with a tick here. */}
            {h.trust.checks.filter((c) => c !== 'ai-flagged' && c !== 'community-flagged').map((c) => (
              <li key={c}>
                <Icon name="check" size={14} />
                {TRUST_CHECK_LABEL[c] ?? c}
              </li>
            ))}
          </ul>
          <p className="muted small">
            Found on {h.sources.map((s) => (s === 'curated' ? "the organiser's official site" : SOURCE_LABEL[s])).join(' and ')}. First seen{' '}
            {shortDate(h.firstSeen)}. These checks run each night, from the listing and from visitor ratings; no person has reviewed this event.
            Rules and dates can change: the registration page is the final word.
          </p>
          <p className="small">
            <a href={h.url} target="_blank" rel="noopener noreferrer">
              Original listing
            </a>
            <span aria-hidden="true"> · </span>
            <a href={reportUrl} target="_blank" rel="noopener noreferrer">
              Report a problem with this listing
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
