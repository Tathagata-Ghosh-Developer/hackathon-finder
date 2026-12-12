import { useEffect, useMemo, useRef, useState } from 'react';
import { useFocusTrap } from '../lib/focus.ts';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { motionTokens, springs, useSafeMotion } from '../lib/motion-tokens.ts';
import { AUDIENCES, DOMAINS, KINDS, TIERS, type Hackathon } from '../../shared/types.ts';
import { facetCounts, type Filters } from '../lib/filters.ts';
import { plural } from '../lib/format.ts';
import {
  AUDIENCE_LABEL, CONTINENTS, DOMAIN_LABEL, KIND_LABEL, MODE_LABEL, SOURCE_LABEL, STATUS_LABEL, TIER_HINT, TIER_LABEL,
} from '../lib/labels.ts';
import { Icon } from './Icon.tsx';

const AUDIENCE_OPTIONS = AUDIENCES.filter((a) => a !== 'open');
const PRIZE_STEPS = [0, 1_000, 5_000, 10_000, 50_000];

type ListKey = 'status' | 'audience' | 'mode' | 'continent' | 'tier' | 'domain' | 'kind' | 'source';

interface Props {
  items: Hackathon[];
  filters: Filters;
  index: Map<string, string>;
  now: number;
  update: (p: Partial<Filters>) => void;
  reset: () => void;
  open: boolean;
  onClose: () => void;
  resultCount: number;
}

export function FilterPanel({ items, filters: f, index, now, update, reset, open, onClose, resultCount }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  const drag = useDragControls();
  const { reduce } = useSafeMotion();
  const [sheet, setSheet] = useState(() => matchMedia('(max-width: 1023px)').matches);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const mq = matchMedia('(max-width: 1023px)');
    const on = () => setSheet(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useFocusTrap(dialog, sheet && open);

  // On small screens the panel is a bottom sheet: lock the page behind it, close on Escape,
  // and let the phone's Back button close it instead of leaving the page.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    addEventListener('keydown', onKey);
    dialog.current?.querySelector<HTMLElement>('button, input, select')?.focus();
    history.pushState({ ...(history.state ?? {}), hfSheet: true }, '');
    const onPop = () => closeRef.current();
    addEventListener('popstate', onPop);
    return () => {
      document.body.style.overflow = prev;
      removeEventListener('keydown', onKey);
      removeEventListener('popstate', onPop);
      if (history.state?.hfSheet) history.back();
    };
  }, [open]);

  const sources = useMemo(() => [...new Set(items.flatMap((h) => h.sources))].sort(), [items]);
  const countries = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of items) if (h.location?.country) m.set(h.location.country, (m.get(h.location.country) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const counts = (key: ListKey, options: readonly string[]) => facetCounts(items, f, key, options, index, now);
  const toggle = (key: ListKey, v: string) => {
    const cur = f[key] as string[];
    update({ [key]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] } as Partial<Filters>);
  };

  const group = (key: ListKey, title: string, options: readonly string[], labels: Record<string, string>, hints?: Record<string, string>) => {
    const c = counts(key, options);
    return (
      <fieldset className="fgroup">
        <legend>{title}</legend>
        <div className="chips">
          {options.map((o) => {
            const on = (f[key] as string[]).includes(o);
            const n = c[o] ?? 0;
            return (
              <button
                key={o}
                type="button"
                className={`chip${on ? ' chip-on' : ''}`}
                aria-pressed={on}
                disabled={!on && n === 0}
                onClick={() => toggle(key, o)}
                title={hints?.[o]}
              >
                {labels[o] ?? o}
                <span className="chip-n">{n}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  };

  return (
    <>
    <AnimatePresence>
      {sheet && open && (
        <motion.div
          key="backdrop"
          className="filters-backdrop"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionTokens.duration.fast }}
        />
      )}
    </AnimatePresence>
    <motion.aside
      className={`filters${open ? ' filters-open' : ''}`}
      aria-label="Filters"
      inert={sheet && !open}
      drag={sheet ? 'y' : false}
      dragListener={false}
      dragControls={drag}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.7 }}
      onDragEnd={(_, info) => {
        if (info.offset.y > 120 || info.velocity.y > 500) onClose();
      }}
      initial={false}
      animate={sheet ? { y: open ? 0 : '104%', rotateX: open || reduce ? 0 : 8 } : { y: 0, rotateX: 0 }}
      transition={springs.gentle}
      style={{ transformPerspective: 1200 }}
    >
      {sheet && <div className="filters-grab" onPointerDown={(e) => drag.start(e)} aria-hidden="true" />}
      <div
        ref={dialog}
        className="filters-inner"
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-labelledby="filters-title"
      >
        <div className="filters-head">
          <h2 id="filters-title">Filters</h2>
          <button className="linkish" onClick={reset}>
            Reset
          </button>
          <button className="icon-btn filters-close" onClick={onClose} aria-label="Close filters">
            <Icon name="close" />
          </button>
        </div>

        {group('status', 'Status', ['ongoing', 'open', 'upcoming'], STATUS_LABEL)}
        <label className="toggle">
          <input type="checkbox" checked={f.closingSoon} onChange={(e) => update({ closingSoon: e.target.checked })} />
          <span>Deadline within 7 days</span>
        </label>

        {group('audience', 'Who can join', AUDIENCE_OPTIONS, AUDIENCE_LABEL)}
        <p className="fnote">Events open to everyone appear under every choice.</p>

        {group('mode', 'Format', ['online', 'offline', 'hybrid'], MODE_LABEL)}

        {group('continent', 'Region', CONTINENTS, {})}
        <label className="field">
          <span>Country</span>
          <select value={f.country} onChange={(e) => update({ country: e.target.value })}>
            <option value="">Any country</option>
            {countries.map(([name, n]) => (
              <option key={name} value={name}>
                {name} ({n})
              </option>
            ))}
          </select>
        </label>

        <fieldset className="fgroup">
          <legend>Prizes</legend>
          <label className="toggle">
            <input type="checkbox" checked={f.cash} onChange={(e) => update({ cash: e.target.checked })} />
            <span>Cash prize</span>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={f.goodies} onChange={(e) => update({ goodies: e.target.checked })} />
            <span>Swag, credits or goodies</span>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={f.jobs} onChange={(e) => update({ jobs: e.target.checked })} />
            <span>Internship or job offers</span>
          </label>
          <label className="field">
            <span>Prize pool at least</span>
            <select value={f.minPrize} onChange={(e) => update({ minPrize: Number(e.target.value) })}>
              {PRIZE_STEPS.map((v) => (
                <option key={v} value={v}>
                  {v ? `$${v.toLocaleString('en')} (USD)` : 'Any amount'}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        {group('tier', 'Level', TIERS, TIER_LABEL, TIER_HINT)}
        <details className="fnote">
          <summary>What the levels mean</summary>
          <dl>
            {TIERS.map((t) => (
              <div key={t}>
                <dt>{TIER_LABEL[t]}</dt>
                <dd>{TIER_HINT[t]}</dd>
              </div>
            ))}
          </dl>
        </details>

        {group('domain', 'Domain', DOMAINS, DOMAIN_LABEL)}
        {group('kind', 'Type', KINDS, KIND_LABEL)}
        {group('source', 'Listed on', sources, SOURCE_LABEL)}

        <fieldset className="fgroup">
          <legend>Checks</legend>
          <label className="toggle">
            <input type="checkbox" checked={f.verified} onChange={(e) => update({ verified: e.target.checked })} />
            <span>Auto-checked: dates, organiser, no entry fee mentioned</span>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={f.free} onChange={(e) => update({ free: e.target.checked })} />
            <span>No entry fee mentioned</span>
          </label>
        </fieldset>

        <div className="filters-foot">
          <button className="btn btn-primary" onClick={onClose}>
            Show {plural(resultCount, 'hackathon')}
          </button>
        </div>
      </div>
    </motion.aside>
    </>
  );
}
