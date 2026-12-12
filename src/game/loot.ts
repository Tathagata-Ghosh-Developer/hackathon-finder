import type { Hackathon, Tier } from '../../shared/types.ts';

/** Prize pools sorted into loot tiers. One source of truth for the list, the globe and the map. */
export type Loot = 'gold' | 'silver' | 'bronze' | 'none';

export const LOOT_LABEL: Record<Loot, string> = {
  gold: 'Gold loot',
  silver: 'Silver loot',
  bronze: 'Bronze loot',
  none: 'No cash prize stated',
};

export const LOOT_RANGE: Record<Loot, string> = {
  gold: '$25k and above',
  silver: '$5k to $25k',
  bronze: 'under $5k',
  none: 'swag, credits or not stated',
};

/** sRGB hex; also used as 3D material colours. */
export const LOOT_COLOR: Record<Loot, string> = {
  gold: '#e8b04b',
  silver: '#c5cbd4',
  bronze: '#c4875a',
  none: '#6e7179',
};

export function lootOf(h: Hackathon): Loot {
  const usd = h.prize.usd ?? 0;
  if (usd >= 25_000) return 'gold';
  if (usd >= 5_000) return 'silver';
  if (usd > 0) return 'bronze';
  return 'none';
}

/** Levels read like a game: the tier is the level a hackathon asks of you. */
export const LEVEL: Record<Tier, { n: string; name: string }> = {
  beginner: { n: 'Lv 1', name: 'Beginner' },
  intermediate: { n: 'Lv 2', name: 'Intermediate' },
  advanced: { n: 'Lv 3', name: 'Advanced' },
  specialised: { n: 'Lv S', name: 'Specialist' },
};

/** The isometric cube colour for each level (see design.html). */
export const LEVEL_TONE: Record<Tier, 'mint' | 'cobalt' | 'gold' | 'ember'> = {
  beginner: 'mint',
  intermediate: 'cobalt',
  advanced: 'gold',
  specialised: 'ember',
};

/** Experience points for accepting a quest, by level. */
export const XP: Record<Tier, number> = { beginner: 100, intermediate: 200, advanced: 350, specialised: 300 };

/** Explorer rank from total XP: every 500 XP is a rank. */
export function rankOf(xp: number): { rank: number; into: number; need: number } {
  const rank = Math.floor(xp / 500) + 1;
  return { rank, into: xp % 500, need: 500 };
}
