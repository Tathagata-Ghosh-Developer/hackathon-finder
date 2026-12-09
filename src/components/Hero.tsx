import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import type { Hackathon, Meta } from '../../shared/types.ts';
import { LEVEL, LOOT_COLOR, LOOT_LABEL, LOOT_RANGE, lootOf, type Loot } from '../game/loot.ts';
import { ago, countdown, money, plural, prizeLine } from '../lib/format.ts';

const World = lazy(() => import('../three/World.tsx'));

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** A number that counts up once when it first shows; static under reduced motion. */
function Tally({ value, format }: { value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = format(value);
      return;
    }
    const controls = animate(0, value, {
      duration: 1.4,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (n) => (el.textContent = format(Math.round(n))),
    });
    return () => controls.stop();
  }, [value, format, reduce]);
  return <span ref={ref}>{format(value)}</span>;
}

const usd = (n: number) => money(n, 'USD');
const int = (n: number) => n.toLocaleString('en');

export function Hero({ items, meta, focus, onOpen, onBrowse, onQuestLog, questCount }: {
  items: Hackathon[];
  meta: Meta;
  focus: Hackathon | null;
  onOpen: (h: Hackathon) => void;
  onBrowse: () => void;
  onQuestLog: () => void;
  questCount: number;
}) {
  const reduce = useReducedMotion() ?? false;
  const stage = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [gl] = useState(webglAvailable);
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 900px), (pointer: coarse)').matches);
  const [tip, setTip] = useState<{ h: Hackathon; x: number; y: number } | null>(null);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    const mq = matchMedia('(max-width: 900px), (pointer: coarse)');
    const onMq = () => setCompact(mq.matches);
    mq.addEventListener('change', onMq);
    return () => {
      io.disconnect();
      mq.removeEventListener('change', onMq);
    };
  }, []);

  const stats = useMemo(() => {
    const pot = items.reduce((s, h) => s + (h.prize.usd ?? 0), 0);
    const countries = new Set(items.map((h) => h.location?.country).filter(Boolean)).size;
    const soon = items.filter((h) => countdown(h)?.urgent).length;
    const loot: Record<Loot, number> = { gold: 0, silver: 0, bronze: 0, none: 0 };
    for (const h of items) loot[lootOf(h)]++;
    const top = [...items].filter((h) => h.prize.usd).sort((a, b) => (b.prize.usd ?? 0) - (a.prize.usd ?? 0)).slice(0, 5);
    return { pot, countries, soon, loot, top };
  }, [items]);

  const platforms = meta.sources.filter((s) => s.count > 0).length;

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <h1 id="hero-title" className="display">
          Hackathons you can still enter, <em>worldwide</em>
        </h1>
        <p className="lede">
          {plural(items.length, 'open quest')} from {plural(platforms, 'platform')}, each with its level, its loot and its deadline.
          Accept a quest to track it and earn XP. Refreshed nightly; last update {ago(meta.generatedAt)}.
        </p>

        <dl className="tallies">
          <div>
            <dt>Prize money on the table</dt>
            <dd className="display">
              <Tally value={Math.round(stats.pot)} format={usd} />
            </dd>
          </div>
          <div>
            <dt>Open quests</dt>
            <dd className="display">
              <Tally value={items.length} format={int} />
            </dd>
          </div>
          <div>
            <dt>Closing within 7 days</dt>
            <dd className="display">
              <Tally value={stats.soon} format={int} />
            </dd>
          </div>
          <div>
            <dt>Countries</dt>
            <dd className="display">
              <Tally value={stats.countries} format={int} />
            </dd>
          </div>
        </dl>

        <div className="hero-actions">
          <button className="btn btn-primary btn-lg" onClick={onBrowse}>
            Browse the quest board
          </button>
          <button className="btn btn-lg" onClick={onQuestLog}>
            Open my quest log{questCount ? ` (${questCount})` : ''}
          </button>
        </div>

        <section className="board-top" aria-labelledby="lb-title">
          <h2 id="lb-title" className="eyebrowless">Biggest prize pools</h2>
          <ol className="leaderboard">
            {stats.top.map((h, i) => (
              <li key={h.id}>
                <span className="lb-rank mono">{i + 1}</span>
                <button className="lb-name" onClick={() => onOpen(h)}>
                  {h.title}
                </button>
                <span className="lb-prize mono">{prizeLine(h)}</span>
                <span className="lb-lvl">{LEVEL[h.tier].n}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="hero-stage" ref={stage}>
        {gl ? (
          <Suspense fallback={<div className="stage-wait" aria-hidden="true" />}>
            <World
              items={items}
              focus={focus}
              active={visible}
              reducedMotion={reduce}
              compact={compact}
              onHover={(h, x, y) => setTip(h ? { h, x, y } : null)}
              onPick={onOpen}
            />
          </Suspense>
        ) : (
          <div className="stage-wait" />
        )}
        <ul className="legend" aria-label="Globe legend">
          {(['gold', 'silver', 'bronze', 'none'] as Loot[]).map((l) => (
            <li key={l}>
              <span className="loot-dot" style={{ background: LOOT_COLOR[l] }} />
              {LOOT_LABEL[l]} <span className="muted">{LOOT_RANGE[l]} · {stats.loot[l]}</span>
            </li>
          ))}
          <li className="legend-note muted">Pillars stand on in-person events; gems on the ring are online. {compact ? 'Tap' : 'Drag to turn, click'} one for details.</li>
        </ul>
        {tip && (
          <div className="globe-tip" style={{ left: tip.x, top: tip.y }} role="tooltip">
            <p className="tip-title">{tip.h.title}</p>
            <p className="tip-meta">
              <span style={{ color: LOOT_COLOR[lootOf(tip.h)] }}>{prizeLine(tip.h) ?? LOOT_LABEL[lootOf(tip.h)]}</span>
              <span> · {LEVEL[tip.h.tier].n}</span>
              {countdown(tip.h) && <span> · {countdown(tip.h)!.text}</span>}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
