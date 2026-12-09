import { useEffect, useState } from 'react';
import type { Hackathon, Meta } from '../../shared/types.ts';
import { statusOf } from './status.ts';

export type DataState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'ready'; items: Hackathon[]; meta: Meta };

const base = import.meta.env.BASE_URL;

export function useData(): DataState {
  const [state, setState] = useState<DataState>({ phase: 'loading' });
  useEffect(() => {
    const ctrl = new AbortController();
    Promise.all([
      fetch(`${base}data/hackathons.json`, { signal: ctrl.signal }).then((r) => {
        if (!r.ok) throw new Error(`hackathons.json: HTTP ${r.status}`);
        return r.json() as Promise<Hackathon[]>;
      }),
      fetch(`${base}data/meta.json`, { signal: ctrl.signal }).then((r) => {
        if (!r.ok) throw new Error(`meta.json: HTTP ${r.status}`);
        return r.json() as Promise<Meta>;
      }),
    ])
      .then(([raw, meta]) => {
        // The data file can be a few hours old: re-derive status against the visitor's clock.
        const now = Date.now();
        const items = raw
          .map((h) => ({ ...h, status: statusOf(h.dates, now) }))
          .filter((h) => h.status !== 'closed');
        setState({ phase: 'ready', items, meta });
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setState({ phase: 'error', message: e.message });
      });
    return () => ctrl.abort();
  }, []);
  return state;
}
