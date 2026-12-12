import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from './Icon.tsx';
import { ago } from '../lib/format.ts';
import { Lockup } from '../brand/Logo.tsx';
import { rankOf } from '../game/loot.ts';
import { useQuests, xpOf } from '../game/questLog.ts';

type Theme = 'light' | 'dark';

const NARROW = '(max-width: 480px)';
const watchNarrow = (cb: () => void) => {
  const mq = matchMedia(NARROW);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

function initialTheme(): Theme {
  const saved = localStorage.getItem('theme');
  if (saved === 'light' || saved === 'dark') return saved;
  // No saved choice: follow the device, as the boot script in index.html does.
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function Header({
  q,
  onSearch,
  onSources,
  onQuestLog,
  updated,
}: {
  q: string;
  onSearch: (q: string) => void;
  onSources: () => void;
  onQuestLog: () => void;
  updated?: string;
}) {
  const quests = useQuests();
  const xp = xpOf(quests);
  const { rank, into, need } = rankOf(xp);
  const [text, setText] = useState(q);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const input = useRef<HTMLInputElement>(null);
  // The full placeholder is clipped on small phones; the label still says "Search hackathons".
  const narrow = useSyncExternalStore(watchNarrow, () => matchMedia(NARROW).matches, () => false);

  useEffect(() => setText(q), [q]);

  // Debounce on the text alone; the latest callback is read from a ref so a new function never re-arms the timer.
  const searchRef = useRef(onSearch);
  searchRef.current = onSearch;
  useEffect(() => {
    const t = setTimeout(() => searchRef.current(text.trim()), 160);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.theme && root.dataset.theme !== theme) {
      root.dataset.themeSwitching = '';
      requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.themeSwitching));
    }
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0d0e12' : '#f3f3f0');
  }, [theme]);

  // With no saved choice, follow the device when its light or dark setting changes.
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: light)');
    const on = () => {
      if (!localStorage.getItem('theme')) setTheme(mq.matches ? 'light' : 'dark');
    };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // "/" focuses search, as on most developer sites, unless a panel or sheet is open over the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey) return;
      if (document.querySelector('dialog[open], .filters-open, .questlog')) return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
      e.preventDefault();
      input.current?.focus();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('theme', next);
    setTheme(next);
  };

  return (
    <header className="top">
      <div className="top-inner wrap">
        <a className="mark" href="./" aria-label="Hackathon Finder, home">
          <Lockup size={30} />
        </a>

        <form className="search" role="search" onSubmit={(e) => e.preventDefault()}>
          <Icon name="search" />
          <label className="sr-only" htmlFor="q">
            Search hackathons
          </label>
          <input
            ref={input}
            id="q"
            type="search"
            placeholder={narrow ? 'Search' : 'Search hackathons'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            enterKeyHint="search"
          />
          <kbd aria-hidden="true">/</kbd>
        </form>

        <div className="top-actions">
          {updated && (
            <button className="updated" onClick={onSources} title="See each source's status">
              <span className="pulse" aria-hidden="true" />
              <span className="updated-text">Updated {ago(updated)}</span>
            </button>
          )}
          <button className="rank-chip" onClick={onQuestLog} aria-label={`Quest log: rank ${rank}, ${xp} XP, ${quests.length} quests`}>
            <span className="rank-n pixel">R{rank}</span>
            <span className="rank-bar" aria-hidden="true">
              <span style={{ width: `${(into / need) * 100}%` }} />
            </span>
            <span className="rank-q pixel">{quests.length}</span>
          </button>
          <button
            className="icon-btn"
            onClick={toggle}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </div>
    </header>
  );
}
