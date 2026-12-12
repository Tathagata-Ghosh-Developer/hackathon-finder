import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { motionTokens, useSafeMotion } from '../lib/motion-tokens.ts';
import { deadlineMs } from '../lib/format.ts';

const pad = (n: number) => String(Math.max(0, n)).padStart(2, '0');

function parts(target: number, now: number) {
  const s = Math.max(0, Math.floor((target - now) / 1000));
  return { d: Math.floor(s / 86_400), h: Math.floor((s % 86_400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/** One digit that rolls up when it changes, like an arcade score counter. */
function Digit({ char, reduce, still }: { char: string; reduce: boolean; still?: boolean }) {
  // Seconds change every tick and reduced motion asks for no movement: both swap in place.
  if (reduce || still) return <span className="cd-digit">{char}</span>;
  return (
    <span className="cd-digit">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={char}
          initial={reduce ? { opacity: 0 } : { y: '100%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { y: '-100%', opacity: 0 }}
          transition={{ duration: motionTokens.duration.normal, ease: motionTokens.easing.out }}
        >
          {char}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Pixel countdown to a deadline: days, hours, minutes, seconds. Ticks once a second, pauses in hidden tabs. */
export function Countdown({ to, label }: { to: string; label: string }) {
  const { reduce } = useSafeMotion();
  const target = deadlineMs(to);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let id = 0;
    const start = () => {
      window.clearInterval(id);
      id = window.setInterval(() => setNow(Date.now()), 1000);
    };
    const onVis = () => (document.visibilityState === 'hidden' ? window.clearInterval(id) : (setNow(Date.now()), start()));
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  if (Number.isNaN(target)) return null;
  const p = parts(target, now);
  const units: [string, string][] = [
    [pad(p.d), 'days'],
    [pad(p.h), 'hours'],
    [pad(p.m), 'min'],
    [pad(p.s), 'sec'],
  ];
  return (
    <div className="countdown" role="timer" aria-label={`${label}: ${p.d} days ${p.h} hours ${p.m} minutes left`}>
      {units.map(([v, u], i) => (
        <div key={u} className="cd-unit">
          <span className="cd-value pixel" aria-hidden="true">
            {v.split('').map((c, j) => (
              <Digit key={j} char={c} reduce={reduce} still={u === 'sec'} />
            ))}
          </span>
          <span className="cd-label" aria-hidden="true">{u}</span>
          {i < units.length - 1 && <span className="cd-sep pixel" aria-hidden="true">:</span>}
        </div>
      ))}
    </div>
  );
}
