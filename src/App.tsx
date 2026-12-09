import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { Hackathon } from '../shared/types.ts';
import { DetailDialog } from './components/DetailDialog.tsx';
import { FilterPanel } from './components/FilterPanel.tsx';
import { Header } from './components/Header.tsx';
import { Icon } from './components/Icon.tsx';
import { ResultList } from './components/ResultList.tsx';
import { MonthView } from './components/MonthView.tsx';
import { SourcesDialog } from './components/SourcesDialog.tsx';
import { Toolbar, type View } from './components/Toolbar.tsx';
import { EMPTY, activeCount, fromQuery, matches, searchText, sortItems, toQuery, type Filters } from './lib/filters.ts';
import { ago, plural } from './lib/format.ts';
import { useData } from './lib/useData.ts';

const MapView = lazy(() => import('./components/MapView.tsx'));

function readUrl() {
  const p = new URLSearchParams(location.search);
  const view = (['list', 'map', 'months'].includes(p.get('view') ?? '') ? p.get('view') : 'list') as View;
  return { filters: fromQuery(location.search), view, id: p.get('id') };
}

export function App() {
  const data = useData();
  const initial = useMemo(readUrl, []);
  const [filters, setFilters] = useState<Filters>(initial.filters);
  const [view, setView] = useState<View>(initial.view);
  const [openId, setOpenId] = useState<string | null>(initial.id);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const deferred = useDeferredValue(filters);

  // Keep the address bar in step so every view can be bookmarked and shared.
  useEffect(() => {
    const q = new URLSearchParams(toQuery(filters));
    if (view !== 'list') q.set('view', view);
    if (openId) q.set('id', openId);
    const next = `${location.pathname}${q.size ? `?${q}` : ''}`;
    if (next !== `${location.pathname}${location.search}`) history.replaceState(null, '', next);
  }, [filters, view, openId]);

  useEffect(() => {
    const onPop = () => {
      const u = readUrl();
      setFilters(u.filters);
      setView(u.view);
      setOpenId(u.id);
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  const items = data.phase === 'ready' ? data.items : [];
  const index = useMemo(() => new Map(items.map((h) => [h.id, searchText(h)])), [items]);
  const now = useMemo(() => Date.now(), [items]);

  const results = useMemo(
    () => sortItems(items.filter((h) => matches(h, deferred, index, now)), deferred.sort),
    [items, deferred, index, now],
  );

  const open = useCallback((h: Hackathon) => setOpenId(h.id), []);
  const openItem = openId ? items.find((h) => h.id === openId) : undefined;
  const update = useCallback((patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch })), []);
  const reset = useCallback(() => setFilters((f) => ({ ...EMPTY, sort: f.sort })), []);

  const countries = useMemo(() => new Set(items.map((h) => h.location?.country).filter(Boolean)).size, [items]);
  const platforms = data.phase === 'ready' ? data.meta.sources.filter((s) => s.count > 0).length : 0;

  return (
    <>
      <a className="skip" href="#results">Skip to results</a>
      <Header
        q={filters.q}
        onSearch={(q) => update({ q })}
        onSources={() => setSourcesOpen(true)}
        updated={data.phase === 'ready' ? data.meta.generatedAt : undefined}
      />

      {data.phase === 'ready' && (
        <section className="intro wrap" aria-labelledby="intro-title">
          <h1 id="intro-title">
            Hackathons you can still enter, <span className="muted">worldwide</span>
          </h1>
          <p className="lede">
            {plural(items.length, 'event')} open or upcoming in {plural(countries, 'country', 'countries')}, pulled from{' '}
            {plural(platforms, 'platform')} and refreshed every night at midnight India time. Last update {ago(data.meta.generatedAt)}.
          </p>
        </section>
      )}

      <div className="layout wrap">
        <FilterPanel
          items={items}
          filters={deferred}
          index={index}
          now={now}
          update={update}
          reset={reset}
          open={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          resultCount={results.length}
        />

        <main id="results" className="results" tabIndex={-1}>
          {data.phase === 'loading' && <Skeleton />}
          {data.phase === 'error' && (
            <div className="empty" role="alert">
              <h2>The listings did not load</h2>
              <p>{data.message}. Check your connection and reload the page.</p>
            </div>
          )}
          {data.phase === 'ready' && (
            <>
              <Toolbar
                count={results.length}
                total={items.length}
                filters={filters}
                update={update}
                reset={reset}
                view={view}
                setView={setView}
                onOpenFilters={() => setFiltersOpen(true)}
                activeFilters={activeCount(filters)}
              />
              {results.length === 0 ? (
                <div className="empty">
                  <h2>No hackathons match all of these filters</h2>
                  <p>Remove a filter or two; online events also count for every region you have not picked.</p>
                  <button className="btn" onClick={reset}>
                    Clear filters
                  </button>
                </div>
              ) : view === 'map' ? (
                <Suspense fallback={<div className="map-shell" aria-busy="true" />}>
                  <MapView items={results} onOpen={open} />
                </Suspense>
              ) : view === 'months' ? (
                <MonthView items={results} onOpen={open} />
              ) : (
                <ResultList items={results} onOpen={open} resetKey={JSON.stringify(deferred)} />
              )}
            </>
          )}
        </main>
      </div>

      <footer className="site-foot wrap">
        <p>
          Listings come from public pages of Devpost, MLH, Unstop, Devfolio, DoraHacks, ETHGlobal, HackerEarth, Kaggle and
          others, and from organisers' own sites. Always confirm rules and dates on the registration page.
        </p>
        <p>
          <button className="linkish" onClick={() => setSourcesOpen(true)}>
            Source status
          </button>
          <span aria-hidden="true"> · </span>
          <a href="./privacy.html">Privacy notice</a>
          <span aria-hidden="true"> · </span>
          <a href="./terms.html">Terms of use</a>
          <span aria-hidden="true"> · </span>
          <a href="https://github.com/Tathagata-Ghosh-Developer/hackathon-finder">Code on GitHub</a>
          <span aria-hidden="true"> · </span>
          Map data © OpenStreetMap contributors, tiles © CARTO
        </p>
      </footer>

      {openItem && <DetailDialog item={openItem} onClose={() => setOpenId(null)} />}
      {sourcesOpen && data.phase === 'ready' && <SourcesDialog meta={data.meta} onClose={() => setSourcesOpen(false)} />}
      {data.phase === 'ready' && openId && !openItem && <Missing onClose={() => setOpenId(null)} />}
    </>
  );
}

function Skeleton() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading listings">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="skeleton-row" />
      ))}
    </div>
  );
}

function Missing({ onClose }: { onClose: () => void }) {
  return (
    <div className="toast" role="status">
      <Icon name="info" />
      <span>That hackathon has closed or left the listings.</span>
      <button className="icon-btn" onClick={onClose} aria-label="Dismiss">
        <Icon name="close" />
      </button>
    </div>
  );
}
