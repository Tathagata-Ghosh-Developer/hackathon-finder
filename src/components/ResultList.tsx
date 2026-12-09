import { useEffect, useRef, useState } from 'react';
import type { Hackathon } from '../../shared/types.ts';
import { Row } from './Row.tsx';

const PAGE = 40;

/** Renders results in pages of 40; the next page loads as the end of the list comes into view. */
export function ResultList({ items, onOpen, onAccept, accepted, resetKey }: {
  items: Hackathon[];
  onOpen: (h: Hackathon) => void;
  onAccept: (h: Hackathon) => void;
  accepted: Set<string>;
  resetKey: string;
}) {
  const [shown, setShown] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => setShown(PAGE), [resetKey]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setShown((n) => Math.min(n + PAGE, items.length));
      },
      { rootMargin: '800px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [items.length]);

  return (
    <>
      <div className="rows">
        {items.slice(0, shown).map((h) => (
          <Row key={h.id} h={h} onOpen={onOpen} onAccept={onAccept} accepted={accepted.has(h.id)} />
        ))}
      </div>
      {shown < items.length && (
        <div ref={sentinel} className="more">
          <button className="btn" onClick={() => setShown((n) => n + PAGE)}>
            Show {Math.min(PAGE, items.length - shown)} more
          </button>
        </div>
      )}
    </>
  );
}
