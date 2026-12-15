import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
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
import { Hero } from './components/Hero.tsx';
import { MoreEvents } from './components/MoreEvents.tsx';
import { Mascot } from './game/Mascot.tsx';
import { QuestLog } from './game/QuestLog.tsx';
import { AchievementToasts, announce } from './game/Toasts.tsx';
import { isAccepted, reorderQuests, toggleQuest, useQuests } from './game/questLog.ts';
import { XP } from './game/loot.ts';
import { useData } from './lib/useData.ts';

// With a MapTiler key the map view is a MapLibre 3D globe; without one it falls back to the Leaflet map.
const MapView = lazy(() =>
  import.meta.env.VITE_MAPTILER_KEY ? import('./components/MapLibreView.tsx') : import('./components/MapView.tsx'),
);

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
  const [logOpen, setLogOpen] = useState(false);
  const [focus, setFocus] = useState<Hackathon | null>(null);
  const quests = useQuests();
  const deferred = useDeferredValue(filters);

  // Keep the address bar in step so every view can be bookmarked and shared.
  const urlOf = (f: Filters, v: View, id: string | null) => {
    const q = new URLSearchParams(toQuery(f));
    if (v !== 'list') q.set('view', v);
    if (id) q.set('id', id);
    return `${location.pathname}${q.size ? `?${q}` : ''}`;
  };
  const current = useRef({ filters, view });
  current.current = { filters, view };
  useEffect(() => {
    const next = urlOf(filters, view, openId);
    if (next !== `${location.pathname}${location.search}`) history.replaceState(history.state, '', next);
  }, [filters, view, openId]);

  // The only history entries the site adds are for overlays (the filter sheet and the detail panel). Going back
  // closes the overlay; the filters and view chosen while it was open stay, and the address bar is brought up to date.
  useEffect(() => {
    const onPop = () => {
      const id = readUrl().id;
      setOpenId(id);
      if (!history.state?.questlog) setLogOpen(false);
      history.replaceState(history.state, '', urlOf(current.current.filters, current.current.view, id));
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

  // Opening details adds a history entry, so the phone's Back button closes them instead of leaving the site.
  const openDetail = useCallback((id: string) => {
    if (!history.state?.detail) history.pushState({ ...history.state, detail: id }, '', location.href);
    else history.replaceState({ ...history.state, detail: id }, '', location.href);
    setOpenId(id);
  }, []);
  const closeDetail = useCallback(() => {
    if (history.state?.detail) history.back();
    else setOpenId(null);
  }, []);
  const open = useCallback((h: Hackathon) => openDetail(h.id), [openDetail]);
  const openItem = openId ? items.find((h) => h.id === openId) : undefined;
  // Returns the same object when nothing changed, so a no-op update never re-renders the app.
  const update = useCallback(
    (patch: Partial<Filters>) =>
      setFilters((f) => ((Object.keys(patch) as (keyof Filters)[]).every((k) => Object.is(f[k], patch[k])) ? f : { ...f, ...patch })),
    [],
  );
  const onSearch = useCallback((q: string) => update({ q }), [update]);
  // The quest log gets its own history entry too, so Back on a phone closes it instead of leaving the site.
  const openLog = useCallback(() => {
    if (!history.state?.questlog) history.pushState({ ...history.state, questlog: true }, '', location.href);
    setLogOpen(true);
  }, []);
  const closeLog = useCallback(() => {
    if (history.state?.questlog) history.back();
    else setLogOpen(false);
  }, []);
  const reset = useCallback(() => setFilters((f) => ({ ...EMPTY, sort: f.sort })), []);

  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const acceptedIds = useMemo(() => new Set(quests.map((q) => q.id)), [quests]);
  const accept = useCallback((h: Hackathon) => {
    const wasOn = isAccepted(h.id);
    const unlocked = toggleQuest(h);
    if (!wasOn) announce({ title: h.title, xp: XP[h.tier] }, unlocked);
  }, []);
  const showOnGlobe = useCallback((h: Hackathon) => {
    closeDetail();
    setFocus(h);
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [closeDetail]);
  const browse = useCallback(() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' }), []);

  return (
    <>
      <a className="skip" href="#results">Skip to results</a>
      <Header
        q={filters.q}
        onSearch={onSearch}
        onSources={() => setSourcesOpen(true)}
        onQuestLog={openLog}
        updated={data.phase === 'ready' ? data.meta.generatedAt : undefined}
      />

      {data.phase === 'ready' && (
        <Hero
          items={items}
          meta={data.meta}
          focus={focus}
          onOpen={open}
          onBrowse={browse}
          onQuestLog={openLog}
          questCount={quests.length}
        />
      )}

      <div className="board-head wrap">
        <h2 className="display">Quest board</h2>
      </div>
      <div className="layout wrap">
        <FilterPanel
          items={items}
          // The panel shows the filters as clicked; only the result list uses the deferred copy.
          filters={filters}
          index={index}
          now={now}
          update={update}
          reset={reset}
          open={filtersOpen}
          onClose={closeFilters}
          resultCount={results.length}
        />

        <main id="results" className="results" tabIndex={-1} aria-labelledby="results-title">
          <h2 id="results-title" className="sr-only">
            Results
          </h2>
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
                  <div className="cameo">
                    <Mascot size={64} say={filters.q ? 'Zero matches. Try fewer words' : 'Zero matches. Drop a filter'} />
                  </div>
                  {filters.q ? (
                    <>
                      <h2>No hackathons match "{filters.q}"</h2>
                      <p>Check the spelling or search fewer words.</p>
                    </>
                  ) : (
                    <>
                      <h2>No hackathons match all of these filters</h2>
                      <p>Remove a filter or two. Picking a region hides online events, since they have no location.</p>
                    </>
                  )}
                  <button
                    className="btn"
                    onClick={() => {
                      reset();
                      requestAnimationFrame(() => document.getElementById('results')?.focus());
                    }}
                  >
                    {filters.q ? 'Clear search and filters' : 'Clear filters'}
                  </button>
                </div>
              ) : view === 'map' ? (
                <Suspense fallback={<div className="map-shell" aria-busy="true" />}>
                  <MapView items={results} onOpen={open} />
                </Suspense>
              ) : view === 'months' ? (
                <MonthView
                  items={results}
                  onOpen={open}
                  onShowLive={() => {
                    update({ status: ['ongoing'] });
                    setView('list');
                    requestAnimationFrame(() => document.getElementById('results')?.focus());
                  }}
                />
              ) : (
                <ResultList items={results} onOpen={open} onAccept={accept} accepted={acceptedIds} resetKey={JSON.stringify(deferred)} />
              )}
            </>
          )}
        </main>
      </div>

      <MoreEvents />

      <footer className="site-foot wrap">
        <p>
          Listings come from public pages of Devpost, MLH, Unstop, Devfolio, Internshala, Kaggle, DoraHacks and others, and from
          organisers' own sites. Always confirm rules and dates on the registration page.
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
          {import.meta.env.VITE_MAPTILER_KEY ? 'Map © MapTiler © OpenStreetMap contributors' : 'Map data © OpenStreetMap contributors, tiles © CARTO'}
          <span aria-hidden="true"> · </span>
          Organiser calendars by{' '}
          <a href="https://luma.com" target="_blank" rel="noopener noreferrer">
            Luma
          </a>
        </p>
      </footer>

      {openItem && (
        <DetailDialog
          item={openItem}
          onClose={closeDetail}
          accepted={quests.some((q) => q.id === openItem.id)}
          onAccept={() => accept(openItem)}
          onShowOnGlobe={openItem.mode !== 'online' && openItem.location?.lat !== undefined ? () => showOnGlobe(openItem) : undefined}
        />
      )}
      <QuestLog
        open={logOpen}
        onClose={closeLog}
        onOpenId={(id) => {
          // Swap the quest log's history entry for the detail panel's, so one Back closes the panel.
          setLogOpen(false);
          if (history.state?.questlog) {
            history.replaceState({ ...history.state, questlog: false, detail: id }, '', location.href);
            setOpenId(id);
          } else openDetail(id);
        }}
        onRemove={(id) => {
          const h = items.find((x) => x.id === id);
          if (h) toggleQuest(h);
          // The hackathon has left the listings: drop the saved quest through the quest store so the log updates at once.
          else reorderQuests(quests.filter((q) => q.id !== id).map((q) => q.id));
        }}
      />
      <AchievementToasts />
      {sourcesOpen && data.phase === 'ready' && <SourcesDialog meta={data.meta} onClose={() => setSourcesOpen(false)} />}
      {data.phase === 'ready' && openId && !openItem && <Missing onClose={closeDetail} />}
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
