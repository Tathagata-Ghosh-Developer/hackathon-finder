// One motion vocabulary for the whole site: every component imports from here, never inline numbers.
import { useReducedMotion } from 'motion/react';

export const motionTokens = {
  duration: { instant: 0.08, fast: 0.14, normal: 0.24, slow: 0.42, crawl: 1.2 },
  easing: {
    out: [0.16, 1, 0.3, 1] as [number, number, number, number],
    inOut: [0.65, 0, 0.35, 1] as [number, number, number, number],
    linear: 'linear' as const,
  },
  distance: { xs: 2, sm: 6, md: 12, lg: 24, xl: 48 },
  scale: { press: 0.97, pop: 1.04, hot: 1.08 },
  stagger: { tight: 0.03, normal: 0.06 },
} as const;

export const springs = {
  /** Buttons, toggles, chips: quick and settled. */
  snappy: { type: 'spring', stiffness: 520, damping: 34, mass: 0.8 },
  /** Panels and sheets entering. */
  gentle: { type: 'spring', stiffness: 260, damping: 30 },
  /** Pointer-following values: tilt, magnetic hover. */
  follow: { stiffness: 220, damping: 22, mass: 0.6 },
  /** A small celebratory overshoot for rewards (achievements, quest accepted). */
  reward: { type: 'spring', stiffness: 420, damping: 16 },
  /** Release after a drag. */
  release: { bounceStiffness: 400, bounceDamping: 32 },
} as const;

/** Entrance values that collapse to a plain fade when the visitor asked for reduced motion. */
export function useSafeMotion(distance: number = motionTokens.distance.md) {
  const reduce = useReducedMotion() ?? false;
  return {
    reduce,
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: distance },
    animate: { opacity: 1, y: 0 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, y: distance / 2 },
  };
}
