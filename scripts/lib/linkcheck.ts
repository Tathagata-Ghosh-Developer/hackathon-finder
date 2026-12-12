// Registration-link check. A listing is dropped only when its page is gone (404 or 410) or its host no longer
// exists; sites that block bots (401/403/429) or fail for a moment keep their listing. Results are reused for 3 days.
import type { Hackathon } from '../../shared/types.ts';
import { BROWSER_UA, sleep } from './http.ts';

const REUSE_MS = 3 * 86_400_000;
const CONCURRENCY = 6;
const PER_HOST_GAP_MS = 400;

const lastHit = new Map<string, number>();

async function status(url: string): Promise<number> {
  const host = new URL(url).host;
  const wait = (lastHit.get(host) ?? 0) + PER_HOST_GAP_MS - Date.now();
  lastHit.set(host, Date.now() + Math.max(wait, 0));
  if (wait > 0) await sleep(wait);
  const init: RequestInit = { redirect: 'follow', headers: { 'user-agent': BROWSER_UA, accept: 'text/html,*/*' } };
  try {
    let res = await fetch(url, { ...init, method: 'HEAD', signal: AbortSignal.timeout(12_000) });
    // Some servers refuse HEAD; ask once more with GET before judging.
    if (res.status === 405 || res.status === 403 || res.status === 404) {
      res = await fetch(url, { ...init, method: 'GET', signal: AbortSignal.timeout(15_000) });
      await res.body?.cancel();
    }
    return res.status;
  } catch (e) {
    const code = (e as { cause?: { code?: string } }).cause?.code ?? '';
    // DNS failure means the site is gone; timeouts and resets are treated as "could not tell".
    return code === 'ENOTFOUND' ? 0 : -1;
  }
}

export interface LinkReport {
  checked: number;
  reused: number;
  dead: { id: string; url: string; status: number }[];
  unsure: number;
}

// 402 here is a hosting provider's "deployment disabled" page (Vercel), not a paywall on a registration form.
const isDead = (s: number) => s === 404 || s === 410 || s === 402 || s === 0;

export async function checkLinks(items: Hackathon[], previous: Map<string, Hackathon>): Promise<{ alive: Hackathon[]; report: LinkReport }> {
  const report: LinkReport = { checked: 0, reused: 0, dead: [], unsure: 0 };
  const now = Date.now();
  const todo: Hackathon[] = [];
  for (const h of items) {
    const prev = previous.get(h.id)?.link;
    if (prev && now - Date.parse(prev.at) < REUSE_MS && prev.status > 0 && !isDead(prev.status)) {
      h.link = prev;
      report.reused++;
    } else todo.push(h);
  }

  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const h = todo[next++];
      const s = await status(h.registrationUrl);
      report.checked++;
      if (s === -1) report.unsure++;
      else h.link = { status: s, at: new Date().toISOString() };
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const alive = items.filter((h) => {
    if (h.link && isDead(h.link.status)) {
      report.dead.push({ id: h.id, url: h.registrationUrl, status: h.link.status });
      return false;
    }
    if (h.link && h.link.status >= 200 && h.link.status < 400 && !h.trust.checks.includes('link-ok')) h.trust.checks.push('link-ok');
    return true;
  });
  return { alive, report };
}
