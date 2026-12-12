import { useEffect, useRef } from 'react';
import { animate, AnimatePresence, motion, useInView, useMotionValue, useSpring, useTransform } from 'motion/react';
import './voxel.css';
import { motionTokens, springs, useSafeMotion } from '../lib/motion-tokens.ts';

// Voxel characters: 16x16 pixel sprites extruded into 3D by stacking the sprite in depth.
// The stack turns toward the pointer and sways slowly while on screen; it rests under reduced motion.

export type Px = [number, number];
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const block = (x0: number, x1: number, y0: number, y1: number): Px[] =>
  range(x0, x1).flatMap((x) => range(y0, y1).map((y) => [x, y] as Px));

export interface Layer {
  px: Px[];
  fill: string;
}

function Sprite({ layers, shade }: { layers: Layer[]; shade: number }) {
  return (
    <svg viewBox="0 0 16 16" className="vx-svg" shapeRendering="crispEdges" aria-hidden="true" style={shade ? { filter: `brightness(${1 - shade})` } : undefined}>
      {layers.map((l, i) => (
        <g key={i} fill={l.fill}>
          {l.px.map(([x, y]) => (
            <rect key={`${x}.${y}`} x={x} y={y} width="1.02" height="1.02" />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** Extrudes a sprite into a voxel figure with pointer tilt and an idle sway. `overlay` renders on the front face only. */
export function Voxel({ layers, overlay, size = 64, label, depth = 5, say }: {
  layers: Layer[];
  overlay?: React.ReactNode;
  size?: number;
  label: string;
  depth?: number;
  say?: string;
}) {
  const { reduce } = useSafeMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '120px' });
  const sway = useMotionValue(0);
  const tiltX = useMotionValue(0);
  const tiltY = useMotionValue(0);
  const rotY = useSpring(useTransform([sway, tiltY], ([s, t]: number[]) => s + t), springs.follow);
  const rotX = useSpring(tiltX, springs.follow);

  useEffect(() => {
    if (reduce || !inView) return;
    // A few sways when the character comes into view, then it rests facing front: no endless loop keeping the page busy.
    const c = animate(sway, [0, -16, 16, -10, 0], { duration: 6, ease: motionTokens.easing.inOut });
    const onVis = () => (document.visibilityState === 'hidden' ? c.pause() : c.play());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      c.stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [reduce, inView, sway]);

  const onMove = (e: React.PointerEvent) => {
    if (reduce || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    tiltY.set((((e.clientX - r.left) / r.width) * 2 - 1) * 24);
    tiltX.set(-(((e.clientY - r.top) / r.height) * 2 - 1) * 14);
  };
  const onLeave = () => {
    tiltX.set(0);
    tiltY.set(0);
  };

  const unit = size / 16;
  return (
    <div ref={ref} className="vx" style={{ width: size, height: size }} onPointerMove={onMove} onPointerLeave={onLeave} role="img" aria-label={say ? `${label} says: ${say}` : label}>
      <AnimatePresence>
        {say && (
          <motion.p
            key={say}
            className="bubble"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: motionTokens.distance.sm, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: motionTokens.duration.fast } }}
            transition={springs.reward}
          >
            {say}
          </motion.p>
        )}
      </AnimatePresence>
      <motion.div className="vx-body" style={{ rotateY: rotY, rotateX: rotX, transformPerspective: size * 8 }}>
        {Array.from({ length: depth }, (_, i) => (
          <div key={i} className="vx-layer" style={{ transform: `translateZ(${-i * unit * 0.55}px)` }}>
            <Sprite layers={layers} shade={i === 0 ? 0 : 0.28 + (i / depth) * 0.22} />
          </div>
        ))}
        {overlay && <div className="vx-layer vx-overlay" style={{ transform: `translateZ(${unit * 0.3}px)` }}>{overlay}</div>}
      </motion.div>
    </div>
  );
}

// ---------------- the cast ----------------

/** Bit: the site's robot. Wears pixel shades once a quest is accepted. */
export const BIT: Layer[] = [
  { px: [[7, 1], [8, 1], [7, 2], [8, 2], ...block(2, 3, 10, 11), ...block(12, 13, 10, 11), ...block(5, 6, 14, 15), ...block(9, 10, 14, 15)], fill: '#3a3f4b' },
  { px: [[7, 0], [8, 0]], fill: '#e8b04b' },
  { px: block(3, 12, 3, 8), fill: '#f2efe6' },
  { px: [[5, 5], [6, 5], [9, 5], [10, 5], [6, 7], [7, 7], [8, 7], [9, 7]], fill: '#0d0e12' },
  { px: block(4, 11, 9, 13), fill: '#4a5060' },
  { px: [[7, 10], [8, 10], [7, 11], [8, 11]], fill: '#e8b04b' },
];

export const BIT_SHADES: Layer[] = [
  { px: [...block(3, 12, 4, 4), ...block(4, 7, 5, 5), ...block(8, 11, 5, 5)], fill: '#0d0e12' },
  { px: [[5, 5], [9, 5]], fill: '#f2efe6' },
];

/** Clutch: the deadline ghost, sweating, for anything that closes within 72 hours. */
export const CLUTCH: Layer[] = [
  { px: [...block(5, 10, 1, 1), ...block(4, 11, 2, 2), ...block(3, 12, 3, 12), [3, 13], [4, 13], [7, 13], [8, 13], [11, 13], [12, 13]], fill: '#f2efe6' },
  { px: [[6, 6], [6, 7], [9, 6], [9, 7], [7, 10], [8, 10], [7, 9], [8, 9]], fill: '#0d0e12' },
  { px: [[5, 9], [10, 9]], fill: '#ff9a7a' },
  { px: [[13, 4], [13, 5], [14, 5]], fill: '#6c93ff' },
];

/** Gob: the loot goblin, holding a gold coin, for prize pools of $25k and above. */
export const GOB: Layer[] = [
  { px: [[2, 5], [3, 5], [3, 6], [12, 5], [13, 5], [12, 6], ...block(4, 11, 4, 10)], fill: '#5ed6a6' },
  { px: [[6, 7], [9, 7]], fill: '#0d0e12' },
  { px: [[6, 6], [9, 6]], fill: '#f2efe6' },
  { px: [[6, 9], [7, 9], [8, 9], [9, 9]], fill: '#f2efe6' },
  { px: block(5, 10, 11, 14), fill: '#3a3f4b' },
  { px: [...block(11, 13, 11, 13), [12, 10], [12, 14], [10, 12], [14, 12]], fill: '#e8b04b' },
  { px: [[12, 12]], fill: '#a06c12' },
];

export function Bit({ size = 64, cool = false, say }: { size?: number; cool?: boolean; say?: string }) {
  const { reduce } = useSafeMotion();
  return (
    <Voxel
      layers={BIT}
      size={size}
      say={say}
      label={cool ? 'Bit, the pixel robot, wearing sunglasses' : 'Bit, the pixel robot'}
      overlay={
        <motion.svg
          viewBox="0 0 16 16"
          className="vx-svg"
          shapeRendering="crispEdges"
          aria-hidden="true"
          initial={false}
          animate={cool ? { y: 0, opacity: 1 } : { y: reduce ? 0 : -size / 3, opacity: 0 }}
          transition={cool ? springs.reward : { duration: motionTokens.duration.fast }}
        >
          {BIT_SHADES.map((l, i) => (
            <g key={i} fill={l.fill}>
              {l.px.map(([x, y]) => (
                <rect key={`${x}.${y}`} x={x} y={y} width="1.02" height="1.02" />
              ))}
            </g>
          ))}
        </motion.svg>
      }
    />
  );
}

export const Clutch = ({ size = 56, say }: { size?: number; say?: string }) => (
  <Voxel layers={CLUTCH} size={size} say={say} label="Clutch, the deadline ghost, sweating" />
);

export const Gob = ({ size = 56, say }: { size?: number; say?: string }) => (
  <Voxel layers={GOB} size={size} say={say} label="Gob, the loot goblin, holding a gold coin" />
);
