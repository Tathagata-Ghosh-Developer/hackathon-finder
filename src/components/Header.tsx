import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.tsx';
import { rankOf } from '../game/loot.ts';
import { useQuests, xpOf } from '../game/questLog.ts';

type Theme = 'light' | 'dark';

function initialTheme(): Theme {
  const saved = localStorage.getItem('theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return 'dark';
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

  useEffect(() => setText(q), [q]);

  useEffect(() => {
    const t = setTimeout(() => onSearch(text.trim()), 160);
    return () => clearTimeout(t);
  }, [text, onSearch]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0c0d0f' : '#f1f2f0');
  }, [theme]);

  // "/" focuses search, as on most developer sites.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey) return;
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
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <rect x="1" y="1" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M6 6v10M16 6v10M6 11h10" stroke="var(--accent)" strokeWidth="2.4" />
          </svg>
          <span>Hackathon Finder</span>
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
            placeholder="Name, city or theme"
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
              <span className="updated-text">Updated {new Date(updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </button>
          )}
          <button className="rank-chip" onClick={onQuestLog} aria-label={`Quest log: rank ${rank}, ${xp} XP, ${quests.length} quests`}>
            <span className="rank-n">R{rank}</span>
            <span className="rank-bar" aria-hidden="true">
              <span style={{ width: `${(into / need) * 100}%` }} />
            </span>
            <span className="rank-q">{quests.length}</span>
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
