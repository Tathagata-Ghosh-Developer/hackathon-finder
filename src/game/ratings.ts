// Client for the ratings API (worker/). The section stays hidden until both env values are set at build time.
import { useSyncExternalStore } from 'react';

export const RATINGS_API = import.meta.env.VITE_RATINGS_API?.replace(/\/$/, '');
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
export const ratingsEnabled = Boolean(RATINGS_API && TURNSTILE_SITE_KEY);

export interface Summary {
  n: number;
  /** Distinct networks that rated; legit and suspicious also count networks, not rows. */
  nets: number;
  stars: number;
  learn: number;
  legit: number;
  suspicious: number;
  took_part: number;
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  s5: number;
}

export interface Feedback {
  stars: number;
  learn: number;
  verdict: 'legit' | 'suspicious' | null;
  tookPart: number;
  comment: string;
  at: string;
}

let summary: Record<string, Summary> = {};
let requested = false;
/** True when the ratings service could not be reached, so "no ratings" is not claimed. */
let failed = false;
/** True once the summary has arrived (or failed), so the panel can tell "loading" from "no ratings". */
let settled = false;
const listeners = new Set<() => void>();

function load() {
  if (requested || !ratingsEnabled) return;
  requested = true;
  fetch(`${RATINGS_API}/summary`)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((s: Record<string, Summary>) => {
      summary = s;
      failed = false;
      settled = true;
      listeners.forEach((l) => l());
    })
    .catch(() => {
      requested = false;
      failed = true;
      settled = true;
      summary = { ...summary };
      listeners.forEach((l) => l());
    });
}

export function useSummary(): Record<string, Summary> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      load();
      return () => listeners.delete(l);
    },
    () => summary,
    () => summary,
  );
}

export const ratingsFailed = () => failed;
export const ratingsSettled = () => settled;

export async function fetchFeedback(id: string): Promise<Feedback[]> {
  const r = await fetch(`${RATINGS_API}/feedback?id=${encodeURIComponent(id)}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** A random ID kept in this browser so people on a shared network rate separately. Never sent anywhere else. */
function clientId(): string {
  const KEY = 'hf.client.v1';
  let id = localStorage.getItem(KEY);
  if (!id || !/^[a-f0-9-]{32,40}$/.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
  }
  return id;
}

export async function submitRating(body: {
  id: string;
  stars: number;
  learn: number;
  verdict: 'legit' | 'suspicious' | null;
  tookPart: boolean;
  comment: string;
  token: string;
}): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(`${RATINGS_API}/rate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, client: clientId() }),
  });
  const out = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (r.ok && out.ok) {
    requested = false; // refresh aggregates on next read
    load();
  }
  return { ok: Boolean(r.ok && out.ok), error: out.error ?? (r.ok ? undefined : `HTTP ${r.status}`) };
}

// ---- Turnstile ----

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;
export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile did not load')));
    s.onerror = () => reject(new Error('Turnstile did not load'));
    document.head.appendChild(s);
  });
  return scriptPromise;
}
