import type { CollectedItem } from '../../shared/types.ts';
import { BROWSER_UA, fetchJson, absUrl, sleep, toIso } from '../lib/http.ts';

const BASE = 'https://www.kaggle.com';
const LIST_URL = `${BASE}/api/i/competitions.CompetitionService/ListCompetitions`;
const V1_URL = `${BASE}/api/v1/competitions/list`;
const PAGE_SIZE = 50;
const MAX_PAGES = 20;

// Kaggle host segments as the site labels them.
const SEGMENTS: Record<number, string> = {
  1: 'Featured',
  2: 'Research',
  3: 'Recruitment',
  5: 'Getting Started',
  8: 'Playground',
};

interface Category {
  id?: number;
  name?: string;
  fullPath?: string;
  displayName?: string;
}

interface Competition {
  id: number;
  competitionName: string;
  title: string;
  briefDescription?: string;
  dateEnabled?: string;
  deadline?: string;
  prohibitNewEntrantsExplicitDeadline?: string;
  competitionHostSegmentId?: number;
  maxTeamSize?: number;
  categories?: Category[];
  organization?: { slug?: string; name?: string; thumbnailImageUrl?: string; profileUrl?: string };
  hostName?: string;
  totalCompetitors?: number;
  totalTeams?: number;
  totalJoinedUsers?: number;
  reward?: { id?: string; quantity?: number; clarification?: string };
  hackathon?: boolean;
}

interface ListResponse {
  competitions?: Competition[];
  nextPageToken?: string;
  thumbnailImageUrls?: Record<string, string>;
  headerImageUrls?: Record<string, string>;
}

let lastHit = 0;
async function pace() {
  const wait = lastHit + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit = Date.now();
}

/** Anonymous session: a plain GET of the listing page sets XSRF-TOKEN and a session cookie. */
async function anonymousSession(): Promise<{ cookie: string; xsrf: string }> {
  await pace();
  const res = await fetch(`${BASE}/competitions`, {
    headers: { 'user-agent': BROWSER_UA, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html' },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${BASE}/competitions`);
  await res.arrayBuffer();
  const pairs = res.headers.getSetCookie().map((c) => c.split(';')[0].trim()).filter(Boolean);
  const xsrf = pairs.find((p) => p.startsWith('XSRF-TOKEN='))?.slice('XSRF-TOKEN='.length);
  if (!xsrf) throw new Error('no XSRF-TOKEN cookie on the listing page');
  return { cookie: pairs.join('; '), xsrf };
}

async function listAnonymous(): Promise<CollectedItem[]> {
  const { cookie, xsrf } = await anonymousSession();
  const items: CollectedItem[] = [];
  let pageToken = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    await pace();
    const res = await fetchJson<ListResponse>(LIST_URL, {
      method: 'POST',
      headers: {
        cookie,
        'x-xsrf-token': decodeURIComponent(xsrf),
        'content-type': 'application/json',
        origin: BASE,
        referer: `${BASE}/competitions`,
      },
      body: JSON.stringify({
        selector: {
          competitionIds: [],
          listOption: 'LIST_OPTION_ACTIVE',
          sortOption: 'SORT_OPTION_NEWEST',
          hostSegmentIdFilter: 0,
          searchQuery: '',
          prestigeFilter: 'PRESTIGE_FILTER_UNSPECIFIED',
          participationFilter: 'PARTICIPATION_FILTER_UNSPECIFIED',
          tagIds: [],
          requireSimulations: false,
        },
        pageToken,
        pageSize: PAGE_SIZE,
      }),
    });
    if (!Array.isArray(res.competitions)) throw new Error('unexpected ListCompetitions response');
    for (const c of res.competitions) {
      const it = fromInternal(c, res);
      if (it) items.push(it);
    }
    if (!res.nextPageToken || !res.competitions.length || items.length >= 2000) break;
    pageToken = res.nextPageToken;
  }
  return items;
}

function rewardFields(id: string | undefined, quantity: number | undefined, note?: string) {
  const out: Pick<CollectedItem, 'prizeText' | 'prizeAmount' | 'prizeCurrency'> = {};
  if (!id) return out;
  const code = id.toUpperCase();
  if (/^[A-Z]{3}$/.test(code) && quantity && quantity > 0) {
    const amount = code === 'USD' ? `$${quantity.toLocaleString('en-US')}` : `${code} ${quantity.toLocaleString('en-US')}`;
    out.prizeText = note?.trim() ? `${amount} (${note.trim()})` : amount;
    out.prizeAmount = quantity;
    out.prizeCurrency = code;
  } else {
    // Knowledge, Kudos, Swag and similar non-cash rewards.
    const label = code.charAt(0) + code.slice(1).toLowerCase();
    out.prizeText = note?.trim() ? `${label} (${note.trim()})` : label;
  }
  return out;
}

function fromInternal(c: Competition, res: ListResponse): CollectedItem | undefined {
  const end = toIso(c.deadline);
  if (!c.competitionName || !c.title || !end || Date.parse(end) < Date.now()) return undefined;

  const tags: string[] = [];
  const segment = c.competitionHostSegmentId ? SEGMENTS[c.competitionHostSegmentId] : undefined;
  if (segment) tags.push(segment);
  if (c.hackathon) tags.push('Hackathon');
  for (const cat of c.categories ?? []) {
    // Categories without an id are metric labels; "admin >" ones are internal.
    if (!cat.id || !cat.displayName || /^admin\b/i.test(cat.fullPath ?? '')) continue;
    if (!tags.includes(cat.displayName)) tags.push(cat.displayName);
  }
  const beginner = c.competitionHostSegmentId === 5 || (c.categories ?? []).some((x) => x.name === 'beginner');

  const start = toIso(c.dateEnabled);
  const key = String(c.id);
  const item: CollectedItem = {
    sourceId: c.competitionName,
    title: c.title.trim(),
    url: `${BASE}/competitions/${c.competitionName}`,
    organizer: (c.organization?.name ?? c.hostName)?.trim() || undefined,
    organizerUrl: absUrl(c.organization?.profileUrl, BASE),
    description: c.briefDescription?.trim() || undefined,
    image: absUrl(res.headerImageUrls?.[key] ?? res.thumbnailImageUrls?.[key] ?? c.organization?.thumbnailImageUrl, BASE),
    mode: 'online',
    start: start && Date.parse(start) <= Date.parse(end) ? start : undefined,
    end,
    registrationEnd: toIso(c.prohibitNewEntrantsExplicitDeadline),
    tags: tags.length ? tags : undefined,
    teamMax: c.maxTeamSize || undefined,
    participants: c.totalCompetitors || c.totalJoinedUsers || undefined,
    levelHint: beginner ? 'beginner' : undefined,
    kind: 'ml-competition',
    ...rewardFields(c.reward?.id, c.reward?.quantity, c.reward?.clarification),
  };
  return item;
}

interface V1Competition {
  ref?: string;
  id?: number;
  title?: string;
  url?: string;
  description?: string;
  organizationName?: string;
  organizationRef?: string;
  category?: string;
  reward?: string;
  tags?: { name?: string; ref?: string }[];
  deadline?: string;
  enabledDate?: string;
  newEntrantDeadline?: string;
  maxTeamSize?: number;
  teamCount?: number;
}

function v1Reward(reward: string | undefined) {
  if (!reward) return {};
  const text = reward.trim();
  const m = text.match(/^\$\s?([\d,]+)/);
  if (m) return { prizeText: text, prizeAmount: Number(m[1].replace(/,/g, '')), prizeCurrency: 'USD' };
  const m2 = text.match(/^([\d,]+)\s*(USD|EUR|GBP|INR|JPY|CNY)\b/i);
  if (m2) return { prizeText: text, prizeAmount: Number(m2[1].replace(/,/g, '')), prizeCurrency: m2[2].toUpperCase() };
  return { prizeText: text };
}

/** Official API, used only when KAGGLE_USERNAME and KAGGLE_KEY are set. */
async function listOfficial(user: string, key: string): Promise<CollectedItem[]> {
  const auth = `Basic ${Buffer.from(`${user}:${key}`).toString('base64')}`;
  const items: CollectedItem[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    await pace();
    const rows = await fetchJson<V1Competition[]>(`${V1_URL}?page=${page}&sortBy=latestDeadline`, {
      headers: { authorization: auth },
    });
    if (!Array.isArray(rows) || !rows.length) break;
    for (const c of rows) {
      const slug = (c.ref ?? '').replace(/^https?:\/\/www\.kaggle\.com\/(c|competitions)\//, '').replace(/\/$/, '');
      const end = toIso(c.deadline);
      if (!slug || !c.title || !end || Date.parse(end) < Date.now()) continue;
      const start = toIso(c.enabledDate);
      const tags = [c.category, ...(c.tags ?? []).map((t) => t.name)].filter((t): t is string => !!t);
      items.push({
        sourceId: slug,
        title: c.title.trim(),
        url: `${BASE}/competitions/${slug}`,
        organizer: c.organizationName?.trim() || undefined,
        description: c.description?.trim() || undefined,
        mode: 'online',
        start: start && Date.parse(start) <= Date.parse(end) ? start : undefined,
        end,
        registrationEnd: toIso(c.newEntrantDeadline),
        tags: tags.length ? tags : undefined,
        teamMax: c.maxTeamSize || undefined,
        participants: c.teamCount || undefined,
        levelHint: /getting started/i.test(c.category ?? '') ? 'beginner' : undefined,
        kind: 'ml-competition',
        ...v1Reward(c.reward),
      });
    }
    if (items.length >= 2000) break;
  }
  return items;
}

export async function collect(): Promise<CollectedItem[]> {
  const user = process.env.KAGGLE_USERNAME;
  const key = process.env.KAGGLE_KEY;
  try {
    const items = await listAnonymous();
    if (items.length) return items;
    if (!user || !key) return items;
  } catch (e) {
    if (!user || !key) throw new Error(`kaggle: anonymous listing failed: ${(e as Error).message}`);
  }
  return listOfficial(user, key);
}
