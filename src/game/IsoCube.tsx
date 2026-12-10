import { useRef } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { springs, useSafeMotion } from '../lib/motion-tokens.ts';

export type CubeTone = 'mint' | 'cobalt' | 'gold' | 'ember' | 'silver' | 'bronze' | 'slate';

/**
 * A CSS 3D cube in isometric pose. Leaning toward the pointer is driven by springs on motion values,
 * so it tilts without re-rendering React. Static under reduced motion.
 */
export function IsoCube({ tone, size = 72, label, sub, tilt = true }: {
  tone: CubeTone;
  size?: number;
  label?: string;
  sub?: string;
  tilt?: boolean;
}) {
  const { reduce } = useSafeMotion();
  const ref = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rx = useSpring(useTransform(py, [-1, 1], [-56, -24]), springs.follow);
  const ry = useSpring(useTransform(px, [-1, 1], [-62, -28]), springs.follow);
  const lift = useSpring(0, springs.follow);

  const live = tilt && !reduce;
  const onMove = (e: React.PointerEvent) => {
    if (!live || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    px.set(((e.clientX - r.left) / r.width) * 2 - 1);
    py.set(((e.clientY - r.top) / r.height) * 2 - 1);
  };

  return (
    <div
      ref={ref}
      className={`iso iso-${tone}`}
      style={{ '--s': `${size}px` } as React.CSSProperties}
      onPointerMove={onMove}
      onPointerEnter={() => live && lift.set(-6)}
      onPointerLeave={() => {
        px.set(0);
        py.set(0);
        lift.set(0);
      }}
    >
      <div className="iso-stage" aria-hidden="true">
        <motion.div className="iso-cube" style={live ? { rotateX: rx, rotateY: ry, y: lift } : undefined}>
          <span className="iso-face iso-top" />
          <span className="iso-face iso-front" />
          <span className="iso-face iso-side" />
          <span className="iso-face iso-back" />
          <span className="iso-face iso-left" />
          <span className="iso-face iso-bottom" />
        </motion.div>
      </div>
      {label && (
        <span className="iso-label">
          <span className="pixel">{label}</span>
          {sub && <span className="iso-sub">{sub}</span>}
        </span>
      )}
    </div>
  );
}
