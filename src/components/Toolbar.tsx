import type { Filters, SortKey } from '../lib/filters.ts';
import { plural } from '../lib/format.ts';
import {
  AUDIENCE_LABEL, DOMAIN_LABEL, KIND_LABEL, MODE_LABEL, SOURCE_LABEL, STATUS_LABEL, TIER_LABEL,
} from '../lib/labels.ts';
import { Icon } from './Icon.tsx';
import { useEffect, useRef } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { motionTokens, springs } from '../lib/motion-tokens.ts';

export type View = 'list' | 'map' | 'months';

const SORTS: [SortKey, string][] = [
  ['deadline', 'Closing soonest'],
  ['start', 'Starting soonest'],
  ['prize', 'Biggest prize'],
  ['new', 'Newly listed'],
  ['popular', 'Most registrations'],
];

const VIEWS: [View, string, 'list' | 'map' | 'calendar'][] = [
  ['list', 'List', 'list'],
  ['map', 'Map', 'map'],
  ['months', 'Calendar', 'calendar'],
];

interface Chip {
  key: string;
  label: string;
  remove: () => void;
}

function chips(f: Filters, update: (p: Partial<Filters>) => void): Chip[] {
  const out: Chip[] = [];
  const list = <K extends keyof Filters>(k: K, labels: Record<string, string>) => {
    for (const v of f[k] as string[]) {
      out.push({
        key: `${String(k)}:${v}`,
        label: labels[v] ?? v,
        remove: () => update({ [k]: (f[k] as string[]).filter((x) => x !== v) } as Partial<Filters>),
      });
    }
  };
  list('status', STATUS_LABEL);
  list('audience', AUDIENCE_LABEL);
  list('mode', MODE_LABEL);
  list('continent', {});
  list('tier', TIER_LABEL);
  list('domain', DOMAIN_LABEL);
  list('kind', KIND_LABEL);
  list('source', SOURCE_LABEL);
  if (f.country) out.push({ key: 'country', label: f.country, remove: () => update({ country: '' }) });
  if (f.closingSoon) out.push({ key: 'soon', label: 'Deadline within 7 days', remove: () => update({ closingSoon: false }) });
  if (f.cash) out.push({ key: 'cash', label: 'Cash prize', remove: () => update({ cash: false }) });
  if (f.goodies) out.push({ key: 'goodies', label: 'Swag, credits or goodies', remove: () => update({ goodies: false }) });
  if (f.jobs) out.push({ key: 'jobs', label: 'Internship or job offers', remove: () => update({ jobs: false }) });
  if (f.minPrize) out.push({ key: 'min', label: `Prize ≥ $${f.minPrize.toLocaleString('en')}`, remove: () => update({ minPrize: 0 }) });
  if (f.verified) out.push({ key: 'verified', label: 'Auto-checked', remove: () => update({ verified: false }) });
  if (f.free) out.push({ key: 'free', label: 'No entry fee mentioned', remove: () => update({ free: false }) });
  return out;
}

/** The result count rolls to its new value instead of jumping. */
function Tween({ value }: { value: number }) {
  const ref = useRef<HTMLElement>(null);
  const last = useRef(value);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = value.toLocaleString('en');
      last.current = value;
      return;
    }
    const c = animate(last.current, value, {
      duration: motionTokens.duration.slow,
      ease: motionTokens.easing.out,
      onUpdate: (n) => (el.textContent = Math.round(n).toLocaleString('en')),
    });
    last.current = value;
    return () => c.stop();
  }, [value, reduce]);
  return (
    <strong ref={ref} data-value={value}>
      {value.toLocaleString('en')}
    </strong>
  );
}

export function Toolbar({
  count,
  total,
  filters,
  update,
  reset,
  view,
  setView,
  onOpenFilters,
  activeFilters,
}: {
  count: number;
  total: number;
  filters: Filters;
  update: (p: Partial<Filters>) => void;
  reset: () => void;
  view: View;
  setView: (v: View) => void;
  onOpenFilters: () => void;
  activeFilters: number;
}) {
  const active = chips(filters, update);
  return (
    <div className="toolbar">
      <div className="toolbar-row">
        <p className="count" aria-live="polite">
          <Tween value={count} />
          <span className="muted"> of {plural(total, 'hackathon')}</span>
        </p>

        <button className="btn btn-quiet filters-btn" onClick={onOpenFilters}>
          <Icon name="filter" />
          Filters{activeFilters ? ` (${activeFilters})` : ''}
        </button>

        <div className="seg" role="group" aria-label="View">
          {VIEWS.map(([v, label, icon]) => (
            <motion.button key={v} aria-pressed={view === v} onClick={() => setView(v)} whileTap={{ scale: motionTokens.scale.press }}>
              {view === v && <motion.span layoutId="seg-pill" className="seg-pill" transition={springs.snappy} />}
              <Icon name={icon} />
              <span>{label}</span>
            </motion.button>
          ))}
        </div>

        <label className="sort">
          <span className="sr-only">Sort by</span>
          <select value={filters.sort} onChange={(e) => update({ sort: e.target.value as SortKey })}>
            {SORTS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {active.length > 0 && (
        <ul className="active-chips" aria-label="Active filters">
          {active.map((c) => (
            <li key={c.key}>
              <button className="chip chip-on" onClick={c.remove} aria-label={`Remove filter: ${c.label}`}>
                {c.label}
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
          <li>
            <button className="linkish" onClick={reset}>
              Clear all
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
