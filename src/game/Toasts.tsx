import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Achievement } from './questLog.ts';

const EVENT = 'hf:achievement';

export function announce(list: Achievement[]) {
  if (list.length) dispatchEvent(new CustomEvent<Achievement[]>(EVENT, { detail: list }));
}

/** Achievement unlocks slide in at the bottom of the screen and leave after five seconds. */
export function AchievementToasts() {
  const [items, setItems] = useState<(Achievement & { key: number })[]>([]);

  useEffect(() => {
    const on = (e: Event) => {
      const list = (e as CustomEvent<Achievement[]>).detail.map((a, i) => ({ ...a, key: Date.now() + i }));
      setItems((cur) => [...cur, ...list]);
      for (const a of list) setTimeout(() => setItems((cur) => cur.filter((x) => x.key !== a.key)), 5000);
    };
    addEventListener(EVENT, on);
    return () => removeEventListener(EVENT, on);
  }, []);

  return (
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence>
        {items.map((a) => (
          <motion.div
            key={a.key}
            className="toast-ach"
            layout
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          >
            <svg className="ach-mark" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
              <path d="M7 4h10v4a5 5 0 0 1-10 0V4Z" fill="var(--gold)" />
              <path d="M12 13v4M8.5 20h7M7 6H4c0 2.5 1.4 4 3.2 4.3M17 6h3c0 2.5-1.4 4-3.2 4.3" stroke="var(--gold)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            </svg>
            <div>
              <p className="ach-title">Achievement unlocked: {a.name}</p>
              <p className="ach-detail">{a.detail}</p>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
