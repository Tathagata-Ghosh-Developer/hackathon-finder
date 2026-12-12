import { AnimatePresence, motion } from 'motion/react';
import type { Mood } from '../lib/phases.ts';
import { springs } from '../lib/motion-tokens.ts';
import { block, type Px } from './Voxel.tsx';

// Dash: the site's own pixel dinosaur (round head, gold scarf, back plates), facing right.
// Two leg frames alternate while running; the face swaps with the mood of the stage it is in.

const BODY: Px[] = [...block(10, 14, 2, 2), ...block(9, 15, 3, 7), ...block(4, 11, 7, 11), [12, 9], [13, 9]];
const TAIL: Px[] = [[0, 6], [1, 6], [1, 7], [2, 7], [2, 8], [3, 8], [3, 9]];
const PLATES: Px[] = [[5, 6], [7, 6], [9, 6], [11, 1]];
const SCARF: Px[] = [[9, 8], [10, 8], [11, 8], [8, 9]];
const LEGS_A: Px[] = [[5, 12], [5, 13], [6, 13], [9, 12], [9, 13], [10, 13]];
const LEGS_B: Px[] = [[6, 12], [7, 13], [6, 13], [8, 12], [8, 13], [7, 12]];

const FACES: Record<Mood, { px: Px[]; fill: string }[]> = {
  sleepy: [{ px: [[12, 5], [13, 5]], fill: '#0d0e12' }, { px: [[14, 7]], fill: '#0d0e12' }],
  happy: [
    { px: [[12, 4], [13, 4], [12, 5], [13, 5]], fill: '#f2efe6' },
    { px: [[13, 4]], fill: '#0d0e12' },
    { px: [[13, 7], [14, 7], [15, 6]], fill: '#0d0e12' },
  ],
  panic: [
    { px: [[12, 4], [13, 4], [12, 5], [13, 5]], fill: '#f2efe6' },
    { px: [[12, 5]], fill: '#0d0e12' },
    { px: [[13, 6], [14, 6], [15, 6], [14, 7]], fill: '#0d0e12' },
    { px: [[8, 3], [8, 4]], fill: '#6c93ff' },
  ],
  focused: [
    { px: [[12, 3], [13, 4]], fill: '#0d0e12' },
    { px: [[12, 5], [13, 5]], fill: '#f2efe6' },
    { px: [[13, 5]], fill: '#0d0e12' },
    { px: [[14, 7], [15, 7]], fill: '#0d0e12' },
  ],
  hyped: [
    { px: [[12, 4], [13, 4], [12, 5], [13, 5]], fill: '#e8b04b' },
    { px: [[13, 6], [14, 6], [15, 6], [13, 7], [14, 7]], fill: '#0d0e12' },
    { px: [[15, 7]], fill: '#ff7a45' },
  ],
  proud: [
    { px: [[12, 4], [13, 4]], fill: '#0d0e12' },
    { px: [[13, 7], [14, 7], [15, 6]], fill: '#0d0e12' },
  ],
};

function Pixels({ px, fill }: { px: Px[]; fill: string }) {
  return (
    <g fill={fill}>
      {px.map(([x, y]) => (
        <rect key={`${x}.${y}`} x={x} y={y} width="1.02" height="1.02" />
      ))}
    </g>
  );
}

export function Dash({ mood, running, size = 28 }: { mood: Mood; running: boolean; size?: number }) {
  return (
    <span className={`dash${running ? ' is-running' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 16 16" width={size} height={size} shapeRendering="crispEdges">
        <Pixels px={TAIL} fill="#3fae85" />
        <Pixels px={BODY} fill="#5ed6a6" />
        <Pixels px={PLATES} fill="#e8b04b" />
        <Pixels px={SCARF} fill="#e8b04b" />
        <g className="dash-legs-a">
          <Pixels px={LEGS_A} fill="#3fae85" />
        </g>
        <g className="dash-legs-b">
          <Pixels px={LEGS_B} fill="#3fae85" />
        </g>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.g
            key={mood}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={springs.reward}
            style={{ transformOrigin: '13px 5px' }}
          >
            {FACES[mood].map((f, i) => (
              <Pixels key={i} px={f.px} fill={f.fill} />
            ))}
          </motion.g>
        </AnimatePresence>
      </svg>
      {mood === 'sleepy' && <span className="dash-z pixel">z</span>}
    </span>
  );
}
