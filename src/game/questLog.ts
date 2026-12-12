// The visitor's quest log: hackathons they plan to enter, kept in this browser only (localStorage).
import { useSyncExternalStore } from 'react';
import type { Domain, Hackathon, Tier } from '../../shared/types.ts';
import { deadlineOf, deadlineVerb } from '../lib/format.ts';
import { lootOf, XP, type Loot } from './loot.ts';

export interface Quest {
  id: string;
  title: string;
  url: string;
  deadline?: string;
  /** What the deadline is, for its colour: registration close, start or end (older saved quests have none: registration). */
  kind?: 'reg' | 'live' | 'end';
  tier: Tier;
  loot: Loot;
  domains: Domain[];
  country?: string;
  acceptedAt: string;
}

export interface Achievement {
  id: string;
  name: string;
  detail: string;
}

export const ACHIEVEMENTS: (Achievement & { test: (q: Quest[]) => boolean })[] = [
  { id: 'first', name: 'First quest', detail: 'Accepted your first hackathon.', test: (q) => q.length >= 1 },
  { id: 'party', name: 'Full party', detail: 'Five hackathons in your quest log.', test: (q) => q.length >= 5 },
  { id: 'gold', name: 'Gold hunter', detail: 'Accepted a quest with $25k or more in prizes.', test: (q) => q.some((x) => x.loot === 'gold') },
  {
    id: 'polymath',
    name: 'Polymath',
    detail: 'Three different domains in your quest log.',
    test: (q) => new Set(q.flatMap((x) => x.domains.filter((d) => d !== 'open-innovation'))).size >= 3,
  },
  {
    id: 'globetrotter',
    name: 'Globetrotter',
    detail: 'In-person quests in three countries.',
    test: (q) => new Set(q.map((x) => x.country).filter(Boolean)).size >= 3,
  },
  {
    id: 'early',
    name: 'Early bird',
    detail: 'Accepted a quest two weeks or more before its deadline.',
    test: (q) => q.some((x) => x.deadline && Date.parse(x.deadline) - Date.parse(x.acceptedAt) >= 14 * 86_400_000),
  },
];

const KEY = 'hf.quests.v1';
const SEEN = 'hf.achievements.v1';
const listeners = new Set<() => void>();
let cache: Quest[] | null = null;

function read(): Quest[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Quest[];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: Quest[]) {
  cache = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

addEventListener('storage', (e) => {
  if (e.key === KEY) {
    cache = null;
    listeners.forEach((l) => l());
  }
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useQuests(): Quest[] {
  return useSyncExternalStore(subscribe, read, () => []);
}

export const xpOf = (quests: Quest[]) => quests.reduce((sum, q) => sum + XP[q.tier], 0);

export function isAccepted(id: string): boolean {
  return read().some((q) => q.id === id);
}

/** Adds or removes a quest. Returns achievements unlocked by this change, for the toast. */
export function toggleQuest(h: Hackathon): Achievement[] {
  const quests = read();
  if (quests.some((q) => q.id === h.id)) {
    write(quests.filter((q) => q.id !== h.id));
    return [];
  }
  const next: Quest[] = [
    ...quests,
    {
      id: h.id,
      title: h.title,
      url: h.registrationUrl,
      deadline: deadlineOf(h),
      kind: ({ Closes: 'reg', Starts: 'live', Ends: 'end' } as const)[deadlineVerb(h)],
      tier: h.tier,
      loot: lootOf(h),
      domains: h.domains,
      country: h.mode !== 'online' ? h.location?.country : undefined,
      acceptedAt: new Date().toISOString(),
    },
  ];
  write(next);
  const seen = new Set<string>(JSON.parse(localStorage.getItem(SEEN) ?? '[]'));
  const fresh = ACHIEVEMENTS.filter((a) => !seen.has(a.id) && a.test(next));
  if (fresh.length) localStorage.setItem(SEEN, JSON.stringify([...seen, ...fresh.map((a) => a.id)]));
  return fresh.map(({ id, name, detail }) => ({ id, name, detail }));
}

/** Saves the order the visitor dragged the quests into. */
export function reorderQuests(ids: string[]) {
  const byId = new Map(read().map((q) => [q.id, q]));
  write(ids.map((id) => byId.get(id)).filter((q): q is Quest => Boolean(q)));
}

export function sortQuestsByDeadline() {
  write([...read()].sort((a, b) => Date.parse(a.deadline ?? '9999') - Date.parse(b.deadline ?? '9999')));
}

export function unlockedAchievements(quests: Quest[]): Set<string> {
  return new Set(ACHIEVEMENTS.filter((a) => a.test(quests)).map((a) => a.id));
}
