import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useInView, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from 'motion/react';
import type { Hackathon } from '../../shared/types.ts';
import { MOOD_LINE, milestones, moodAt, moodToday, phaseAt, routeOf, type Mood, type Phase, type Route } from '../lib/phases.ts';
import { motionTokens, springs } from '../lib/motion-tokens.ts';
import { range, shortDate } from '../lib/format.ts';
import { Dash } from '../game/Runner.tsx';
import { LEVEL } from '../game/loot.ts';
import { SOURCE_LABEL } from '../lib/labels.ts';

/** A hackathon's stages on one track, with Dash running to today. Compact in the list, full in the detail panel. */
export function QuestRoute({ h, full = false }: { h: Hackathon; full?: boolean }) {
  const route = useMemo(() => routeOf(h), [h]);
  if (!route) return null;
  return <Track h={h} route={route} full={full} />;
}

const HOP = 0.035;

function hopAt(marks: number[], x: number) {
  let up = 0;
  for (const m of marks) {
    const d = Math.abs(x - m) / HOP;
    if (d < 1) up = Math.max(up, 1 - d * d);
  }
  return up;
}

function when(p: Phase) {
  if (!p.from && p.to) return p.kind === 'registration' ? `Until ${shortDate(p.to)}` : shortDate(p.to);
  return range(p.from, p.to !== p.from ? p.to : undefined);
}

function stateOf(p: Phase, now: number) {
  if (now > p.end) return 'done';
  if (now >= p.start) return 'now';
  return 'next';
}

const STATE_LABEL = { done: 'Done', now: 'Now', next: 'Up next' } as const;

function caption(route: Route, now: number) {
  const { phase, inside } = phaseAt(route, now);
  if (!phase) return 'Wrapped up';
  if (inside) return phase.to ? `${phase.name} now, until ${shortDate(phase.to)}` : `${phase.name} now`;
  const at = phase.from ?? phase.to;
  return at ? `Next: ${phase.name}, ${shortDate(at)}` : `Next: ${phase.name}`;
}

function Track({ h, route, full }: { h: Hackathon; route: Route; full: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -8% 0px' });
  const reduce = useReducedMotion() ?? false;
  const nowMs = useMemo(() => Date.now(), []);
  const marks = useMemo(() => milestones(route), [route]);
  const today = useMemo(() => moodToday(route, nowMs), [route, nowMs]);

  const x = useMotionValue(reduce ? route.now : 0);
  const [mood, setMood] = useState<Mood>(reduce ? today : moodAt(route, 0, nowMs));
  const [running, setRunning] = useState(false);
  const lift = useTransform(x, (v) => -hopAt(marks, v) * (full ? 14 : 8));
  // The bubble leans left as Dash nears the finish, so it never spills past the track.
  const lean = useTransform(x, (v) => `${-v * 100}%`);

  useMotionValueEvent(x, 'change', (v) => setMood(moodAt(route, v, nowMs)));

  useEffect(() => {
    if (!inView) return;
    if (reduce || route.now < 0.005) {
      x.set(route.now);
      setMood(today);
      return;
    }
    setRunning(true);
    const run = animate(x, route.now, {
      duration: 0.6 + route.now * (full ? 2.2 : 1.6),
      ease: motionTokens.easing.inOut,
      onComplete: () => {
        setRunning(false);
        setMood(today);
      },
    });
    return () => run.stop();
  }, [inView, reduce, route, x, full, today]);

  const summary = route.phases.map((p) => `${p.name}: ${when(p)}`).join('; ');
  const size = full ? 44 : 28;

  return (
    <div ref={ref} className={full ? 'qr qr-full' : 'qr'} data-mood={mood}>
      {full && (
        <div className="qr-head">
          <div className="qr-tile">
            <span className="pixel qr-tile-lvl">
              {LEVEL[h.tier].n} {LEVEL[h.tier].name}
            </span>
            <strong className="qr-tile-name">{h.title}</strong>
            <span className="qr-tile-meta">
              {route.phases.length} {route.phases.length === 1 ? 'stage' : 'stages'}
            </span>
          </div>
        </div>
      )}

      <div className="qr-track" aria-hidden="true" style={{ ['--dash' as string]: `${size}px` }}>
        <span className="qr-rail" />
        {route.phases.map((p, i) => {
          const a = route.toX(p.start);
          const b = route.toX(p.end);
          return (
            <span
              key={`${p.name}-${i}`}
              className={`qr-seg qr-${p.kind} is-${stateOf(p, nowMs)}`}
              style={{
                left: `${a * 100}%`,
                width: `${Math.max(b - a, 0.012) * 100}%`,
              }}
            />
          );
        })}
        {marks.map((m) => (
          <span key={m} className={m === 1 ? 'qr-flag qr-finish' : 'qr-flag'} style={{ left: `${m * 100}%` }} />
        ))}
        <motion.span className="qr-lane" style={{ ['--p' as string]: x }}>
          <motion.span className="qr-runner" style={{ y: lift }}>
            <Dash mood={mood} running={running} size={size} />
          </motion.span>
          <AnimatePresence>
            {full && !running && inView && (
              <motion.span
                key={today}
                className="qr-say"
                style={{ x: lean }}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={springs.reward}
              >
                {MOOD_LINE[today]}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.span>
      </div>

      {full && <p className="sr-only">Today: {MOOD_LINE[today]}.</p>}
      {full ? (
        <>
          <ol className="qr-legend" aria-label={`Stages of ${h.title}`}>
            {route.phases.map((p, i) => {
              const st = stateOf(p, nowMs);
              return (
                <li key={`${p.name}-${i}`} className={`is-${st}`}>
                  <span className={`qr-chip qr-${p.kind}`} aria-hidden="true" />
                  <span className="qr-l-name">{p.name}</span>
                  <span className="qr-l-when">{when(p)}</span>
                  <span className={`qr-l-state pixel is-${st}`}>{STATE_LABEL[st]}</span>
                  {p.quote && (
                    <q className="qr-l-quote" cite={h.url}>
                      {p.quote}
                    </q>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="qr-source">
            Dates from the{' '}
            <a href={h.url} target="_blank" rel="noopener noreferrer">
              listing on {h.sources.map((x) => SOURCE_LABEL[x]).join(' and ')}
            </a>
            .
            {route.phases.some((p) => p.quote)
              ? " A round appears only when the listing states its date; the quote under each round is the listing's own text."
              : ' The listing states no dated rounds, so the route shows registration and the event only.'}
          </p>
        </>
      ) : (
        <p className="qr-cap">
          <span className="sr-only">Stages: {summary}. </span>
          {caption(route, nowMs)}
        </p>
      )}
    </div>
  );
}
