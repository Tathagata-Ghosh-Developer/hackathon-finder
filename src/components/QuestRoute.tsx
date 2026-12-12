import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useInView, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from 'motion/react';
import type { Hackathon } from '../../shared/types.ts';
import { MOOD_LINE, moodAt, moodToday, phaseAt, routeOf, type Mood, type Phase, type Route } from '../lib/phases.ts';
import { motionTokens, springs } from '../lib/motion-tokens.ts';
import { daysLeft, deadlineDay, range, shortDate } from '../lib/format.ts';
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

/** Listings whose list-row run already played this visit, so remounts (view switch, filters) show Dash at rest. */
const ranInList = new Set<string>();
let batch = { at: 0, n: 0 };

function hopAt(marks: number[], x: number) {
  let up = 0;
  for (const m of marks) {
    const d = Math.abs(x - m) / HOP;
    if (d < 1) up = Math.max(up, 1 - d * d);
  }
  return up;
}

function when(p: Phase) {
  // End dates print as the day that is ending when the time is exactly midnight (see deadlineDay).
  if (!p.from && p.to) return p.kind === 'registration' ? `Until ${deadlineDay(p.to)}` : deadlineDay(p.to);
  if (p.from && p.to && p.to !== p.from) {
    const a = shortDate(p.from);
    const b = deadlineDay(p.to);
    return a === b ? a : `${a} to ${b}`;
  }
  return range(p.from);
}

function stateOf(p: Phase, now: number) {
  if (now > p.end) return 'done';
  if (now >= p.start) return 'now';
  return 'next';
}

const STATE_LABEL = { done: 'Done', now: 'Now', next: 'Up next', passed: 'Passed here', running: 'In progress' } as const;

function caption(route: Route, now: number) {
  const { phase, inside } = phaseAt(route, now);
  if (!phase) return 'Wrapped up';
  // A date-only close that has passed where the visitor is: say so rather than "now".
  if (inside && phase.to && daysLeft(phase.to) !== undefined && daysLeft(phase.to)! < 0)
    return `${phase.name}: ${phase.kind === 'registration' ? 'closing' : 'end'} date passed here`;
  if (inside) return phase.to ? `${phase.name} now, until ${deadlineDay(phase.to)}` : `${phase.name} now`;
  const at = phase.from ?? phase.to;
  return at ? `Next: ${phase.name}, ${shortDate(at)}` : `Next: ${phase.name}`;
}

function Track({ h, route, full }: { h: Hackathon; route: Route; full: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -8% 0px' });
  const reduce = useReducedMotion() ?? false;
  const nowMs = useMemo(() => Date.now(), []);
  const today = useMemo(() => moodToday(route, nowMs), [route, nowMs]);

  // Where each stage is drawn: overlapping stages sit end to end. Dash, the flags and the "now" ring all use these spans.
  const spans = useMemo(() => {
    let prev = 0;
    return route.phases.map((p) => {
      const a = Math.max(route.toX(p.start), prev);
      const b = Math.max(route.toX(p.end), a);
      prev = b;
      return [a, b] as const;
    });
  }, [route]);
  const current = useMemo(() => {
    const at = phaseAt(route, nowMs);
    return at.inside ? at.phase : null;
  }, [route, nowMs]);
  // Today inside the current stage's drawn span, so Dash stops on the stage marked Now.
  const dest = useMemo(() => {
    const i = current ? route.phases.indexOf(current) : -1;
    if (i < 0) return route.now;
    const p = route.phases[i];
    const [a, b] = spans[i];
    const f = Math.min(1, Math.max(0, (nowMs - p.start) / (p.end - p.start || 1)));
    return a + (b - a) * f;
  }, [current, route, spans, nowMs]);
  const marks = useMemo(() => [...new Set([...spans.map((s) => s[0]), 1])].filter((m) => m > 0.02), [spans]);

  // List rows run once per listing per visit; the detail panel runs every time it opens. Nothing runs before the route starts.
  const still = reduce || dest < 0.005 || (!full && ranInList.has(h.id));
  const x = useMotionValue(still ? dest : 0);
  const [mood, setMood] = useState<Mood>(still ? today : moodAt(route, 0, nowMs));
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(still);
  // Hops fade out near the destination, so Dash never comes to rest in mid-air beside a flag.
  const lift = useTransform(x, (v) => -hopAt(marks, v) * Math.min(1, Math.abs(dest - v) / HOP) * (full ? 14 : 8));
  // The bubble leans left as Dash nears the finish, so it never spills past the track.
  const lean = useTransform(x, (v) => `${-v * 100}%`);

  useMotionValueEvent(x, 'change', (v) => setMood(moodAt(route, v, nowMs)));

  useEffect(() => {
    if (!inView) return;
    if (!full) ranInList.add(h.id);
    if (still) {
      x.set(dest);
      setMood(today);
      setDone(true);
      return;
    }
    setRunning(true);
    // Rows that come into view together start a beat apart instead of in lockstep.
    const t = performance.now();
    batch = t - batch.at < 60 ? { at: batch.at, n: batch.n + 1 } : { at: t, n: 0 };
    const run = animate(x, dest, {
      duration: full ? 0.5 + dest * 1.1 : 0.4 + dest * 0.8,
      delay: full ? 0 : Math.min(batch.n, 6) * 0.05,
      ease: motionTokens.easing.inOut,
      onComplete: () => {
        setRunning(false);
        setMood(today);
        setDone(true);
      },
    });
    return () => run.stop();
    // `still` is read once at mount on purpose: the list run must not restart when the set changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, reduce, route, x, full, today, dest]);
  const passedHere = !!current?.to && (daysLeft(current.to) ?? 0) < 0;
  const summary = route.phases.map((p) => `${p.name}: ${when(p)}`).join('; ');
  const size = full ? 44 : 28;

  return (
    <div ref={ref} className={full ? 'qr qr-full' : 'qr'} data-mood={mood} data-done={done ? '' : undefined}>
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
          const [a, b] = spans[i];
          const state = p === current ? 'now' : stateOf(p, nowMs) === 'now' ? 'next' : stateOf(p, nowMs);
          return (
            <span
              key={`${p.name}-${i}`}
              className={`qr-seg qr-${p.kind} is-${state}`}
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
            {full && done && !passedHere && (
              <motion.span
                key={today}
                className="qr-say"
                style={{ x: lean, originY: 1 }}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={springs.snappy}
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
              // A date-only close that has passed where the visitor is (time zones ahead of UTC) is not "Now".
              // One stage is "Now" (the one Dash stands on); others running at the same time read "In progress".
              const raw = stateOf(p, nowMs);
              const st = raw === 'now' && p.to && (daysLeft(p.to) ?? 0) < 0 ? 'passed' : raw === 'now' && p !== current ? 'running' : raw;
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
            {h.source === 'curated' ? (
              <>
                Dates from the{' '}
                <a href={h.url} target="_blank" rel="noopener noreferrer">
                  organiser&apos;s official site
                </a>
                .
              </>
            ) : (
              <>
                Dates from the{' '}
                <a href={h.url} target="_blank" rel="noopener noreferrer">
                  listing on {h.sources.map((x) => SOURCE_LABEL[x]).join(' and ')}
                </a>
                .
              </>
            )}
            {route.phases.some((p) => p.quote)
              ? " A round appears only when the listing states its date; the quote under each round is the listing's own text."
              : ' The listing states no dated rounds, so the route shows only the dates it gives.'}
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
