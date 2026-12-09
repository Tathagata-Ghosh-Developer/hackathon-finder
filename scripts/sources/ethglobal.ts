import type { CollectedItem } from '../../shared/types.ts';
import { BROWSER_UA } from '../lib/http.ts';

// ethglobal.com answers every route (events page, robots.txt, sitemap, /api) with a
// Cloudflare managed challenge (HTTP 403, cf-mitigated: challenge) that needs a real
// browser to pass. Their public Luma calendar lists conferences, not the hackathons.
// The collector checks the page once per run so the health report shows when this changes.
const EVENTS_URL = 'https://ethglobal.com/events';

export async function collect(): Promise<CollectedItem[]> {
  let res: Response;
  try {
    res = await fetch(EVENTS_URL, {
      headers: { 'user-agent': BROWSER_UA, 'accept-language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(25_000),
    });
    await res.body?.cancel();
  } catch (e) {
    throw new Error(`ethglobal: unreachable: ${(e as Error).message}`);
  }

  if (res.status === 403 || res.headers.get('cf-mitigated') === 'challenge') {
    throw new Error(`ethglobal: blocked: Cloudflare managed challenge (HTTP ${res.status}) on all ethglobal.com routes`);
  }
  throw new Error(
    `ethglobal: blocked: events page now answers HTTP ${res.status} but no parser exists yet (page shape was never visible)`,
  );
}
