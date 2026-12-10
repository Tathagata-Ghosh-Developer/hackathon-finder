import { AnimatePresence, motion } from 'motion/react';
import { motionTokens, springs, useSafeMotion } from '../lib/motion-tokens.ts';

// "Bit", the site's mascot: a 16x16 pixel robot with a loot gem on its chest.
// Its one trick is the meme: when you accept a quest, the pixel shades drop onto its face.

type Px = [number, number];
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const block = (x0: number, x1: number, y0: number, y1: number): Px[] => range(x0, x1).flatMap((x) => range(y0, y1).map((y) => [x, y] as Px));

const ANTENNA: Px[] = [[7, 1], [8, 1], [7, 2], [8, 2]];
const ANTENNA_TIP: Px[] = [[7, 0], [8, 0]];
const HEAD: Px[] = block(3, 12, 3, 8);
const EYES: Px[] = [[5, 5], [6, 5], [9, 5], [10, 5]];
const MOUTH: Px[] = [[6, 7], [7, 7], [8, 7], [9, 7]];
const BODY: Px[] = block(4, 11, 9, 13);
const GEM: Px[] = [[7, 10], [8, 10], [7, 11], [8, 11]];
const ARMS: Px[] = [...block(2, 3, 10, 11), ...block(12, 13, 10, 11)];
const LEGS: Px[] = [...block(5, 6, 14, 15), ...block(9, 10, 14, 15)];
const SHADES: Px[] = [...block(3, 12, 4, 4), ...block(4, 7, 5, 5), ...block(8, 11, 5, 5)];
const GLINT: Px[] = [[5, 5], [9, 5]];

function Pixels({ px, fill }: { px: Px[]; fill: string }) {
  return (
    <>
      {px.map(([x, y]) => (
        <rect key={`${x}.${y}`} x={x} y={y} width="1.02" height="1.02" fill={fill} />
      ))}
    </>
  );
}

export function Mascot({ size = 96, cool = false, say }: { size?: number; cool?: boolean; say?: string }) {
  const { reduce } = useSafeMotion();
  return (
    <div className="mascot" style={{ width: size }}>
      <AnimatePresence>
        {say && (
          <motion.p
            key={say}
            className="bubble"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: motionTokens.distance.sm, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: motionTokens.duration.fast } }}
            transition={springs.reward}
          >
            {say}
          </motion.p>
        )}
      </AnimatePresence>
      <svg viewBox="0 0 16 16" width={size} height={size} shapeRendering="crispEdges" role="img" aria-label="Bit, the pixel robot mascot">
        <Pixels px={ANTENNA} fill="var(--ink-3)" />
        <Pixels px={ANTENNA_TIP} fill="var(--gold)" />
        <Pixels px={HEAD} fill="var(--bone)" />
        <Pixels px={EYES} fill="var(--night)" />
        <Pixels px={MOUTH} fill="var(--night)" />
        <Pixels px={BODY} fill="var(--ink-4)" />
        <Pixels px={GEM} fill="var(--gold)" />
        <Pixels px={ARMS} fill="var(--ink-3)" />
        <Pixels px={LEGS} fill="var(--ink-3)" />
        <motion.g
          initial={false}
          animate={cool ? { y: 0, opacity: 1 } : { y: reduce ? 0 : -6, opacity: 0 }}
          transition={cool ? { ...springs.reward, delay: reduce ? 0 : 0.05 } : { duration: motionTokens.duration.fast }}
        >
          <Pixels px={SHADES} fill="var(--night)" />
          <Pixels px={GLINT} fill="var(--bone)" />
        </motion.g>
      </svg>
    </div>
  );
}
