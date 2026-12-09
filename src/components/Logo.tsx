import { useState } from 'react';
import type { Hackathon } from '../../shared/types.ts';

const initials = (t: string) =>
  t
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^(the|of|and|for|hackathon|hack|20\d\d)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || 'H';

/** The listing's own image when it loads, else the event's initials on a flat tile. */
export function Logo({ h, size = 48 }: { h: Hackathon; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (h.image && !failed) {
    return (
      <img
        className="logo"
        src={h.image}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="logo logo-text" style={{ width: size, height: size }} aria-hidden="true">
      {initials(h.title)}
    </span>
  );
}
