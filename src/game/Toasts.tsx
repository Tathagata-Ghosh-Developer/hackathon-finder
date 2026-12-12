import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { motionTokens, springs, useSafeMotion } from '../lib/motion-tokens.ts';
import { IsoCube } from './IsoCube.tsx';
import { Mascot } from './Mascot.tsx';
import type { Achievement } from './questLog.ts';

const EVENT = 'hf:toast';

type Toast =
  | { kind: 'accepted'; key: number; title: string; xp: number }
  | { kind: 'achievement'; key: number; name: string; detail: string };

type ToastInput = { kind: 'accepted'; title: string; xp: number } | { kind: 'achievement'; name: string; detail: string };

function emit(list: ToastInput[]) {
  if (list.length) dispatchEvent(new CustomEvent<ToastInput[]>(EVENT, { detail: list }));
}

/** Called after a quest is accepted: Bit puts on its shades, then any unlocked achievements follow. */
export function announce(accepted: { title: string; xp: number } | null, achievements: Achievement[]) {
  emit([
    ...(accepted ? [{ kind: 'accepted' as const, ...accepted }] : []),
    ...achievements.map((a) => ({ kind: 'achievement' as const, name: a.name, detail: a.detail })),
  ]);
}

/** Bottom-corner toasts. Each leaves after five seconds; the newest sits at the bottom. */
export function AchievementToasts() {
  const [items, setItems] = useState<Toast[]>([]);
  const { reduce } = useSafeMotion();

  useEffect(() => {
    const on = (e: Event) => {
      const list = (e as CustomEvent<ToastInput[]>).detail.map((t, i) => ({ ...t, key: Date.now() + i }) as Toast);
      setItems((cur) => [...cur, ...list].slice(-3));
      for (const t of list) setTimeout(() => setItems((cur) => cur.filter((x) => x.key !== t.key)), 5000);
    };
    addEventListener(EVENT, on);
    return () => removeEventListener(EVENT, on);
  }, []);

  return (
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence>
        {items.map((t, i) => (
          <motion.div
            key={t.key}
            className="toast-ach"
            layout
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: motionTokens.distance.lg, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: motionTokens.duration.fast } }}
            // Position springs; opacity fades plainly so it never dips. Toasts from one action arrive a beat apart.
            transition={{
              ...springs.reward,
              opacity: { duration: motionTokens.duration.fast, ease: motionTokens.easing.out },
              delay: Math.min(i, 3) * motionTokens.stagger.normal,
            }}
          >
            {t.kind === 'accepted' ? (
              <>
                <Mascot size={44} cool />
                <div>
                  <p className="ach-title">Challenge accepted</p>
                  <p className="ach-detail">
                    {t.title} is in your quest log. <span className="pixel">+{t.xp} XP</span>
                  </p>
                </div>
              </>
            ) : (
              <>
                <IsoCube tone="gold" size={20} tilt={false} />
                <div>
                  <p className="ach-title">
                    <span className="pixel ach-tag">Unlocked</span> {t.name}
                  </p>
                  <p className="ach-detail">{t.detail}</p>
                </div>
              </>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
