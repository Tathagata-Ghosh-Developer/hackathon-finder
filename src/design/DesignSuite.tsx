import { useEffect, useRef, useState } from 'react';
import { animate, AnimatePresence, motion, Reorder, useMotionValue, useTransform } from 'motion/react';
import type { Hackathon } from '../../shared/types.ts';
import { Lockup, Mark, Wordmark } from '../brand/Logo.tsx';
import { Countdown } from '../game/Countdown.tsx';
import { IsoCube } from '../game/IsoCube.tsx';
import { Mascot } from '../game/Mascot.tsx';
import { Bit, Clutch, Gob } from '../game/Voxel.tsx';
import { Dash } from '../game/Runner.tsx';
import type { Mood } from '../lib/phases.ts';
import { MOOD_LINE } from '../lib/phases.ts';
import { motionTokens, springs, useSafeMotion } from '../lib/motion-tokens.ts';
import { deadlineMs, deadlineOf, prizeLine } from '../lib/format.ts';

const RAMP: [string, string, string][] = [
  ['--night', '#0d0e12', 'Page'],
  ['--ink-1', '#14161b', 'Surface'],
  ['--ink-2', '#1b1e25', 'Raised'],
  ['--ink-3', '#2a2e38', 'Track'],
  ['--ink-4', '#3a3f4b', 'Shade'],
  ['--muted', '#8d93a3', 'Muted text'],
  ['--fog', '#bcc1cc', 'Secondary text'],
  ['--bone', '#f2efe6', 'Primary text'],
  ['--gold', '#e8b04b', 'Accent'],
];

const MEANING: { name: string; hex: string; role: string }[] = [
  { name: 'Gold', hex: '#e8b04b', role: 'Accent: prize money, the key figure, today and the current stage, Level 3' },
  { name: 'Mint', hex: '#5ed6a6', role: 'Live: events starting or running, XP, Level 1' },
  { name: 'Cobalt', hex: '#6c93ff', role: 'Registration: opens, closes and the Registering status, Level 2' },
  { name: 'Ember', hex: '#ff7a45', role: 'Ending: end dates and Ends countdowns, Specialist level' },
  { name: 'Silver', hex: '#c5cbd4', role: 'Silver loot, $5k to $25k' },
  { name: 'Bronze', hex: '#c4875a', role: 'Bronze loot, under $5k' },
];

/** WCAG contrast ratio of two hex colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

function Counter({ to, format }: { to: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { reduce } = useSafeMotion();
  useEffect(() => {
    if (!ref.current) return;
    if (reduce) {
      ref.current.textContent = format(to);
      return;
    }
    const c = animate(0, to, {
      duration: motionTokens.duration.crawl,
      ease: motionTokens.easing.out,
      onUpdate: (v) => ref.current && (ref.current.textContent = format(Math.round(v))),
    });
    return () => c.stop();
  }, [to, format, reduce]);
  return <span ref={ref} className="num" />;
}

/** The core loop in one sequence: press Accept, the shades drop, the bubble pops, XP fills, the toast lands. */
function AcceptDemo() {
  const [step, setStep] = useState(0);
  const { reduce } = useSafeMotion();
  const run = async () => {
    setStep(1);
    await new Promise((r) => setTimeout(r, reduce ? 0 : 450));
    setStep(2);
    await new Promise((r) => setTimeout(r, reduce ? 0 : 500));
    setStep(3);
  };
  return (
    <div className="panel" style={{ display: 'grid', gap: 24 }}>
      <div style={{ display: 'flex', gap: 32, alignItems: 'end', flexWrap: 'wrap', paddingTop: 48 }}>
        <Mascot size={112} cool={step >= 1} say={step >= 2 ? 'Challenge accepted' : undefined} />
        <div className="xp" style={{ flex: 1, minWidth: 220 }}>
          <div className="xp-line">
            <span>Explorer rank 2</span>
            <span className="pixel muted">{step >= 2 ? '850' : '650'} XP</span>
          </div>
          <div className="xp-bar">
            <motion.span className="xp-fill" initial={false} animate={{ width: step >= 2 ? '70%' : '30%' }} transition={springs.gentle} />
          </div>
          <span className="muted" style={{ fontSize: 13 }}>
            A Level 2 quest is worth 200 XP
          </span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <motion.button className="btn btn-gold" whileTap={{ scale: motionTokens.scale.press }} transition={springs.snappy} onClick={run} disabled={step > 0 && step < 3}>
          {step >= 1 ? 'In your quest log' : 'Accept quest'}
        </motion.button>
        <button className="btn btn-quiet" onClick={() => setStep(0)}>
          Reset the demo
        </button>
      </div>
      <AnimatePresence>
        {step >= 3 && (
          <motion.div
            className="toast"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={springs.reward}
          >
            <IsoCube tone="gold" size={22} tilt={false} />
            <div>
              <p className="pixel">Achievement unlocked</p>
              <p>First quest: you accepted your first hackathon</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SheetDemo() {
  const [open, setOpen] = useState(true);
  const y = useMotionValue(0);
  const opacity = useTransform(y, [0, 220], [1, 0.4]);
  const [on, setOn] = useState<string[]>(['Online']);
  const toggle = (c: string) => setOn((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  return (
    <div className="sheet-wrap">
      <div style={{ padding: 20 }}>
        <button className="btn" onClick={() => setOpen(true)}>
          Filters ({on.length})
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            className="sheet"
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            style={{ y, opacity }}
            initial={{ y: 260 }}
            animate={{ y: 0 }}
            exit={{ y: 260 }}
            transition={springs.gentle}
            onDragEnd={(_, info) => {
              if (info.offset.y > 100 || info.velocity.y > 500) setOpen(false);
            }}
          >
            <div className="grabber" />
            <p style={{ fontWeight: 600, marginBottom: 12 }}>Format</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[
                ['Online', 309],
                ['In person', 285],
                ['Hybrid', 59],
              ].map(([c, n]) => (
                <motion.button key={c} className="chip" aria-pressed={on.includes(c as string)} whileTap={{ scale: motionTokens.scale.press }} onClick={() => toggle(c as string)}>
                  {c} <span className="n pixel">{n}</span>
                </motion.button>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
              Drag the handle down, or flick, to close
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ReorderDemo() {
  const [items, setItems] = useState(['TreeHacks 2027', 'PennApps XXVII', 'HackIllinois 2027', 'START Hack 2027']);
  return (
    <Reorder.Group axis="y" values={items} onReorder={setItems} className="reorder">
      {items.map((it, i) => (
        <Reorder.Item key={it} value={it} whileDrag={{ scale: motionTokens.scale.pop, boxShadow: '0 16px 32px -12px rgb(0 0 0 / 0.7)' }}>
          <span className="pixel muted">{i + 1}</span>
          {it}
        </Reorder.Item>
      ))}
    </Reorder.Group>
  );
}

function RouteDemo() {
  const [k, setK] = useState(0);
  return (
    <div>
      <svg className="route" viewBox="0 0 400 160" key={k} aria-label="A route line drawing from a campus to a venue">
        <motion.path
          d="M 20 130 C 90 130 80 40 160 50 S 260 140 300 90 S 360 30 380 30"
          fill="none"
          stroke="var(--gold)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="1 0"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: motionTokens.duration.crawl, ease: motionTokens.easing.inOut }}
        />
        <circle cx="20" cy="130" r="6" fill="var(--bone)" />
        <motion.g initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ ...springs.reward, delay: motionTokens.duration.crawl }} style={{ originX: '380px', originY: '30px' }}>
          <rect x="372" y="22" width="16" height="16" fill="var(--gold)" transform="rotate(45 380 30)" />
        </motion.g>
      </svg>
      <button className="btn btn-quiet" onClick={() => setK((n) => n + 1)}>
        Replay the route
      </button>
    </div>
  );
}

export function DesignSuite() {
  const [sample, setSample] = useState<Hackathon | null>(null);
  const [pot, setPot] = useState(0);
  const [count, setCount] = useState(0);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/hackathons.json`)
      .then((r) => r.json())
      .then((all: Hackathon[]) => {
        const now = Date.now();
        const live = all.filter((h) => deadlineMs(deadlineOf(h)) > now);
        setCount(live.length);
        setPot(live.reduce((s, h) => s + (h.prize.usd ?? 0), 0));
        setSample(live.filter((h) => (h.prize.usd ?? 0) >= 25_000).sort((a, b) => deadlineMs(deadlineOf(a)) - deadlineMs(deadlineOf(b)))[0] ?? live[0] ?? null);
      })
      .catch(() => undefined);
  }, []);

  const usd = (n: number) => `$${n.toLocaleString('en')}`;

  return (
    <>
      <header className="ds-top">
        <Lockup size={30} />
        <span className="muted" style={{ fontSize: 14 }}>
          Design suite, version 2
        </span>
        <nav aria-label="Sections">
          {['Logo', 'Colour', 'Type', '3D pieces', 'Game layer', 'Cast', 'Components', 'Motion'].map((s) => (
            <a key={s} href={`#${s.toLowerCase().replace(/\s+/g, '-')}`}>
              {s}
            </a>
          ))}
        </nav>
      </header>

      <main className="ds-main">
        <section className="hero-ds" aria-labelledby="ds-title">
          <div>
            <h1 id="ds-title">
              Hackathons you can still enter, <span>played like a quest</span>
            </h1>
            <p className="lede">
              The visual system for Hackathon Finder: arcade pixels and isometric level blocks over a calm night interface, with prize
              money as the one gold thing on screen.
            </p>
            <dl className="direction">
              <div>
                <dt>Product</dt>
                <dd>A board and globe of open hackathons, with each one's level, prize and deadline, refreshed nightly</dd>
              </div>
              <div>
                <dt>Character</dt>
                <dd>Playful, exact, a little cheeky</dd>
              </div>
              <div>
                <dt>World</dt>
                <dd>An arcade at night: pixel sprites, level blocks, loot, a globe of pins</dd>
              </div>
              <div>
                <dt>Moments</dt>
                <dd>The 3D globe of loot pillars, the isometric level cubes, and Bit the pixel mascot</dd>
              </div>
              <div>
                <dt>Signature</dt>
                <dd>Pixel digits for anything you count: levels, XP and the deadline countdown</dd>
              </div>
            </dl>
          </div>
          <div className="hero-cubes" aria-label="Levels climb like a staircase: Level 1 to Specialist">
            <div className="stairs">
              <IsoCube tone="mint" size={64} label="LV 1" sub="Beginner" />
              <IsoCube tone="cobalt" size={64} label="LV 2" sub="Intermediate" />
              <IsoCube tone="gold" size={64} label="LV 3" sub="Advanced" />
              <IsoCube tone="ember" size={64} label="LV S" sub="Specialist" />
            </div>
          </div>
        </section>

        <section className="ds-sec" id="logo" aria-labelledby="logo-t">
          <header>
            <h2 id="logo-t">Logo</h2>
            <p>The mark is a level block, the isometric cube used for every level, with a pixel H set into its gold top. The wordmark is Bricolage Grotesque at 600, narrowed, with Finder in gold.</p>
          </header>
          <div className="grid-3">
            <div className="logo-stage on-night">
              <Lockup size={56} />
            </div>
            <div className="logo-stage on-ink">
              <Mark size={120} />
            </div>
            <div className="logo-stage on-bone">
              <Lockup size={56} />
            </div>
          </div>
          <div className="grid-2">
            <div className="panel">
              <h3>Sizes</h3>
              <div className="sizes">
                {[16, 24, 32, 48, 96].map((s) => (
                  <figure key={s}>
                    <Mark size={s} />
                    <figcaption>{s}px</figcaption>
                  </figure>
                ))}
              </div>
            </div>
            <div className="panel">
              <h3>Rules</h3>
              <ul className="donts">
                <li>Clear space on every side equals the height of the pixel H</li>
                <li>Flat colours only: no gradient, glow, outline or drop shadow</li>
                <li>Never stretch, tilt or recolour the faces; on light grounds the gold of Finder darkens to #8a5a12</li>
                <li>Below 24px use the mark alone, without the wordmark</li>
              </ul>
            </div>
          </div>
          <div className="panel">
            <Wordmark size={44} />
          </div>
        </section>

        <section className="ds-sec" id="colour" aria-labelledby="colour-t">
          <header>
            <h2 id="colour-t">Colour</h2>
            <p>A night ink ramp carries every surface, border and text. Gold is the accent. Blue, green and orange each mark one kind of date everywhere: registration, live and ending. Silver and bronze stay with loot.</p>
          </header>
          <div className="ramp">
            {RAMP.map(([v, hex, role]) => {
              const light = contrast(hex, '#0d0e12') > 6;
              return (
                <div key={v} style={{ background: hex, color: light ? '#0d0e12' : '#f2efe6' }}>
                  <strong style={{ fontWeight: 600 }}>{role}</strong>
                  <span className="pixel" style={{ fontSize: 16 }}>
                    {hex}
                  </span>
                  <span style={{ fontSize: 11, opacity: 0.75 }}>{contrast(hex, '#0d0e12').toFixed(1)}:1 on page</span>
                </div>
              );
            })}
          </div>
          <div className="swatches">
            {MEANING.map((m) => (
              <div key={m.name} className="swatch">
                <span style={{ background: m.hex }} />
                <span className="swatch-meta">
                  <strong>{m.name}</strong>
                  <span className="pixel muted" style={{ fontSize: 11 }}>
                    {m.hex} · {contrast(m.hex, '#0d0e12').toFixed(1)}:1
                  </span>
                  <span className="fog">{m.role}</span>
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="ds-sec" id="type" aria-labelledby="type-t">
          <header>
            <h2 id="type-t">Type</h2>
            <p>Bricolage Grotesque runs the interface, narrowed for headlines and at its normal width for reading. Silkscreen, a pixel face, is the partner for figures you count. Weights 400, 500 and 600. Sentence case everywhere.</p>
          </header>
          <div>
            {[
              ['Display 72', 72, 600, 80, 'Quest board'],
              ['Heading 48', 48, 600, 85, 'Biggest prize pools'],
              ['Heading 32', 32, 600, 90, 'Closing this week'],
              ['Title 20', 20, 600, 100, 'Smart India Hackathon 2026'],
              ['Body 16', 16, 400, 100, 'Teams of up to four build for 36 hours on any open theme; the jury favours a working demo over slides.'],
              ['Small 14', 14, 400, 100, 'Online · Bachelor’s, Master’s · AI and ML'],
            ].map(([label, size, w, wd, text]) => (
              <div key={label as string} className="type-row">
                <span>{label as string}</span>
                <span style={{ fontSize: size as number, fontWeight: w as number, lineHeight: 1.15, letterSpacing: (size as number) >= 32 ? '-0.03em' : 0, fontVariationSettings: `'wdth' ${wd}` }}>
                  {text as string}
                </span>
              </div>
            ))}
            <div className="type-row">
              <span>Pixel 32 / 16 / 12</span>
              <span style={{ display: 'flex', gap: 24, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <span className="pixel" style={{ fontSize: 32, color: 'var(--gold)' }}>
                  06:14:32
                </span>
                <span className="pixel" style={{ fontSize: 16 }}>
                  LV 3 · 1,200 XP
                </span>
                <span className="pixel" style={{ fontSize: 12 }}>
                  Achievement unlocked
                </span>
              </span>
            </div>
          </div>
        </section>

        <section className="ds-sec" id="3d-pieces" aria-labelledby="iso-t">
          <header>
            <h2 id="iso-t">3D pieces</h2>
            <p>Three-dimensional elements carry meaning, never decoration. Level cubes lean toward your pointer. Loot is a cube in the prize metal. The globe on the home page uses the same palette, with pillars as tall as the prize.</p>
          </header>
          <div className="grid-2">
            <div className="panel">
              <h3>Loot</h3>
              <div className="cube-row">
                <IsoCube tone="gold" size={48} label="Gold" sub="$25k+" />
                <IsoCube tone="silver" size={48} label="Silver" sub="$5k–25k" />
                <IsoCube tone="bronze" size={48} label="Bronze" sub="under $5k" />
                <IsoCube tone="slate" size={48} label="Swag" sub="no cash" />
              </div>
            </div>
            <div className="panel">
              <h3>Prize money on the board right now</h3>
              <p style={{ fontSize: 56, fontWeight: 600, letterSpacing: '-0.03em', color: 'var(--gold)', fontVariationSettings: "'wdth' 85" }}>
                <Counter to={Math.round(pot)} format={usd} />
              </p>
              <p className="fog">
                across <Counter to={count} format={(n) => n.toLocaleString('en')} /> open hackathons, counted from the live data
              </p>
            </div>
          </div>
        </section>

        <section className="ds-sec" id="game-layer" aria-labelledby="game-t">
          <header>
            <h2 id="game-t">Game layer</h2>
            <p>Four original pixel characters. Bit puts on its shades when you accept a quest, Clutch shows up when a deadline is close, Gob guards the biggest prize pools, and Dash runs each hackathon's quest route to today. The countdown ticks in the text face, since the pixel font's 2 and 5 read as Z and S. Every reward uses one spring with a small overshoot.</p>
          </header>
          <div className="grid-2">
            <AcceptDemo />
            <div className="panel" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
              <h3>Deadline countdown</h3>
              {sample && deadlineOf(sample) ? (
                <>
                  <p className="fog">{sample.title}</p>
                  <div className="countdown-wrap k-reg">
                    <Countdown to={deadlineOf(sample)!} label={`Time left to register for ${sample.title}`} />
                  </div>
                </>
              ) : (
                <p className="muted">Loading a live deadline</p>
              )}
              <p className="muted" style={{ fontSize: 13 }}>
                Takes the colour of the date it counts to: blue to a registration close, green to a start, orange to an end. Ticks once a second and stops in background tabs
              </p>
            </div>
          </div>
        </section>

        <section className="ds-sec" id="cast" aria-labelledby="cast-t">
          <header>
            <h2 id="cast-t">Cast and quest route</h2>
            <p>
              Every listing shows its stages on one track: registration in blue, the event and its rounds in green, and ending dates in orange, the same colours as the calendar. Dash runs to today
              once per listing in the list and every time a detail panel opens, hops the stage flags, and changes face with the stage. Rounds
              appear only when the listing states their dates.
            </p>
          </header>
          <div className="panel" style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {[
              ['Bit', <Bit key="b" size={56} />],
              ['Clutch', <Clutch key="c" size={56} />],
              ['Gob', <Gob key="g" size={56} />],
            ].map(([name, el]) => (
              <figure key={name as string} style={{ display: 'grid', justifyItems: 'center', gap: 8, margin: 0 }}>
                {el}
                <figcaption className="pixel" style={{ fontSize: 16 }}>
                  {name}
                </figcaption>
              </figure>
            ))}
          </div>
          <ul className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 18, listStyle: 'none', margin: '12px 0 0' }}>
            {(['sleepy', 'happy', 'panic', 'focused', 'hyped', 'proud'] as Mood[]).map((m) => (
              <li key={m} style={{ display: 'grid', gap: 8, justifyItems: 'start', alignContent: 'start' }}>
                <Dash mood={m} running={false} size={44} />
                <span className="pixel" style={{ fontSize: 16 }}>{m}</span>
                <span className="muted" style={{ fontSize: 13 }}>{MOOD_LINE[m]}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="ds-sec" id="components" aria-labelledby="comp-t">
          <header>
            <h2 id="comp-t">Components</h2>
            <p>Quiet chrome: night surfaces, hairline borders, one bone-white primary button per screen and gold only where money or a key figure is shown.</p>
          </header>
          <div className="panel" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <motion.button className="btn btn-primary" whileTap={{ scale: motionTokens.scale.press }}>
              Register
            </motion.button>
            <motion.button className="btn btn-gold" whileTap={{ scale: motionTokens.scale.press }}>
              Accept quest
            </motion.button>
            <motion.button className="btn" whileTap={{ scale: motionTokens.scale.press }}>
              Show on globe
            </motion.button>
            <motion.button className="btn btn-quiet" whileTap={{ scale: motionTokens.scale.press }}>
              Clear filters
            </motion.button>
          </div>
          {sample && (
            <article className="row-demo">
              <IsoCube tone={sample.tier === 'beginner' ? 'mint' : sample.tier === 'intermediate' ? 'cobalt' : sample.tier === 'advanced' ? 'gold' : 'ember'} size={26} tilt={false} />
              <div>
                <h4>{sample.title}</h4>
                <div className="meta">
                  <span>{sample.organizer ?? sample.source}</span>
                  <span className="num">{prizeLine(sample)}</span>
                  <span>{sample.mode === 'online' ? 'Online' : sample.location?.city ?? sample.location?.country}</span>
                </div>
              </div>
              <div className="actions" style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary">Register</button>
                <button className="btn">Accept quest</button>
              </div>
            </article>
          )}
        </section>

        <section className="ds-sec" id="motion" aria-labelledby="motion-t">
          <header>
            <h2 id="motion-t">Motion</h2>
            <p>One easing curve, four springs, and a rule: motion explains a change or rewards an action, never loops for attention. Dash plays its idle move a few times in the detail panel, then rests. Every piece below falls back to a fade when the device asks for reduced motion.</p>
          </header>
          <div className="grid-2">
            <div className="panel">
              <h3>Tokens</h3>
              <table className="tokens">
                <thead>
                  <tr>
                    <th scope="col">Token</th>
                    <th scope="col">Value</th>
                    <th scope="col">Used for</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Ease out</td><td className="pixel">0.16 1 0.3 1</td><td>Everything that enters</td></tr>
                  <tr><td>Fast</td><td className="pixel">140ms</td><td>Hover and colour changes</td></tr>
                  <tr><td>Normal</td><td className="pixel">240ms</td><td>Digits, chips, menus</td></tr>
                  <tr><td>Spring snappy</td><td className="pixel">520 / 34</td><td>Press, toggle</td></tr>
                  <tr><td>Spring gentle</td><td className="pixel">260 / 30</td><td>Sheets, drawers, bars</td></tr>
                  <tr><td>Spring reward</td><td className="pixel">420 / 16</td><td>Achievements, shades drop</td></tr>
                </tbody>
              </table>
            </div>
            <div className="panel">
              <h3>Route to the venue</h3>
              <RouteDemo />
            </div>
            <div className="panel">
              <h3>Quest log, drag to reorder</h3>
              <ReorderDemo />
            </div>
            <div className="panel">
              <h3>Mobile filters, drag to dismiss</h3>
              <SheetDemo />
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
