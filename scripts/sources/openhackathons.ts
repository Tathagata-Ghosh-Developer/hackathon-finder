import { countries } from 'countries-list';
import type { CollectedItem, Kind, Mode } from '../../shared/types.ts';
import { fetchText, sleep, stripHtml, toIso } from '../lib/http.ts';

// openhackathons.org is a Salesforce Experience Cloud site. The "Upcoming Events"
// page loads its list from the Apex action EventsListLwcCtrl.getEvents through the
// public Aura endpoint; guest calls need only the framework id from the page HTML.
const SITE = 'https://www.openhackathons.org';
const LIST_PAGE = '/s/upcoming-events';
const AURA = `${SITE}/s/sfsites/aura`;
const DELAY_MS = 1100;

interface SiteEvent {
  id: string;
  title?: string;
  eventType?: string;
  eventFormat?: string;
  eventDates?: string;
  eventFocus?: string;
  eventVenue?: string;
  region?: string;
  applicationDeadline?: string;
  introduction?: string;
  prerequisites?: string;
  status?: string;
  isOpen?: boolean;
  isPublished?: boolean;
}

interface Milestone {
  Description__c?: string;
  Date__c?: string;
}

interface AuraContext {
  fwuid: string;
  loaded: Record<string, string>;
}

async function auraContext(): Promise<AuraContext> {
  const html = await fetchText(SITE + LIST_PAGE);
  const fwuid = html.match(/"fwuid":"([^"]+)"/)?.[1];
  const loadedRaw = html.match(/"loaded":(\{[^}]*\})/)?.[1];
  if (!fwuid || !loadedRaw) throw new Error('openhackathons: Aura framework id not found on the events page');
  return { fwuid, loaded: JSON.parse(loadedRaw) as Record<string, string> };
}

async function apex<T>(ctx: AuraContext, classname: string, method: string, params: Record<string, unknown>, pageUri: string): Promise<T> {
  const message = {
    actions: [
      {
        id: '1;a',
        descriptor: 'aura://ApexActionController/ACTION$execute',
        callingDescriptor: 'UNKNOWN',
        params: { namespace: '', classname, method, params, cacheable: false, isContinuation: false },
      },
    ],
  };
  const context = { mode: 'PROD', fwuid: ctx.fwuid, app: 'siteforce:communityApp', loaded: ctx.loaded, dn: [], globals: {}, uad: true };
  const body = new URLSearchParams({
    message: JSON.stringify(message),
    'aura.context': JSON.stringify(context),
    'aura.pageURI': pageUri,
    'aura.token': 'null',
  });
  const text = await fetchText(`${AURA}?r=1&aura.ApexAction.execute=1`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', accept: '*/*' },
    body: body.toString(),
  });
  const json = JSON.parse(text.slice(text.indexOf('{'))) as {
    actions?: { state?: string; returnValue?: { returnValue?: T }; error?: unknown[] }[];
  };
  const action = json.actions?.[0];
  if (action?.state !== 'SUCCESS' || !action.returnValue?.returnValue) {
    throw new Error(`openhackathons: ${classname}.${method} returned ${action?.state ?? 'nothing'}`);
  }
  return action.returnValue.returnValue;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Free-text ranges such as "December 2-17, 2026", "November 30 - December 2, 2026",
 * "December 28, 2026 - January 3, 2027" or "May 5-6 & 12-14, 2027".
 * Returns the earliest and latest day mentioned.
 */
function parseDateRange(text: string): { start?: string; end?: string } {
  const re = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b\.?|\b(\d{4})\b|\b(\d{1,2})(?:st|nd|rd|th)?\b/gi;
  let month: number | undefined;
  const pending: { month: number; day: number }[] = [];
  const dates: string[] = [];
  for (const m of text.matchAll(re)) {
    if (m[1]) month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    else if (m[2]) {
      for (const p of pending.splice(0)) dates.push(`${m[2]}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`);
    } else if (m[3] && month) {
      const day = Number(m[3]);
      if (day >= 1 && day <= 31) pending.push({ month, day });
    }
  }
  if (!dates.length) return {};
  dates.sort();
  return { start: dates[0], end: dates[dates.length - 1] };
}

function kindOf(type: string): Kind | undefined {
  const t = type.toLowerCase();
  if (t.includes('hackathon')) return 'hackathon';
  // Bootcamps that end in a team challenge are hands-on build events; plain bootcamps,
  // office hours and webinars are training and are skipped.
  if (t.includes('bootcamp') && t.includes('challenge')) return 'buildathon';
  return undefined;
}

function modeOf(format: string | undefined): Mode | undefined {
  const f = (format ?? '').toLowerCase();
  if (f.includes('hybrid')) return 'hybrid';
  if (f.includes('virtual') || f.includes('online')) return 'online';
  if (f.includes('in-person') || f.includes('in person') || f.includes('onsite')) return 'offline';
  return undefined;
}

const tidy = (s: string) => s.replace(/\s+([,.;:])/g, '$1');

const COUNTRY_NAMES = Object.values(countries)
  .map((c) => c.name)
  .sort((a, b) => b.length - a.length);

function countryIn(text: string | undefined): string | undefined {
  if (!text) return undefined;
  let best: { name: string; at: number } | undefined;
  for (const name of COUNTRY_NAMES) {
    const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
    for (const m of text.matchAll(re)) if (!best || m.index > best.at) best = { name, at: m.index };
  }
  if (best) return best.name;
  if (/\bUSA\b|United States/.test(text)) return 'United States';
  if (/\bUK\b/.test(text)) return 'United Kingdom';
  return undefined;
}

export async function collect(): Promise<CollectedItem[]> {
  const today = new Date().toISOString().slice(0, 10);
  const ctx = await auraContext();
  await sleep(DELAY_MS);

  const list = await apex<{ siteEvents?: SiteEvent[]; status?: string }>(ctx, 'EventsListLwcCtrl', 'getEvents', { urlParams: '' }, LIST_PAGE);
  if (!Array.isArray(list.siteEvents)) throw new Error('openhackathons: getEvents returned no siteEvents array');

  const items: CollectedItem[] = [];
  for (const ev of list.siteEvents) {
    if (!ev.id || !ev.title || ev.isPublished === false) continue;
    const kind = kindOf(ev.eventType ?? '');
    if (!kind) continue;

    let { start, end } = parseDateRange(ev.eventDates ?? '');
    if (!start) {
      // Fall back to the event's milestone list ("Day 1", "Day 2", ...).
      await sleep(DELAY_MS);
      const tl = await apex<{ mileStones?: Milestone[] }>(
        ctx, 'TimeLIneLwcCtrl', 'getTimeLines', { siteEventId: ev.id, isShowAll: true }, `/s/siteevent/${ev.id}`,
      ).catch(() => ({ mileStones: [] as Milestone[] }));
      const days = (tl.mileStones ?? [])
        .filter((m) => m.Date__c && !/deadline|application|notification|registration|accept/i.test(m.Description__c ?? ''))
        .map((m) => m.Date__c as string)
        .sort();
      start = days[0];
      end = days[days.length - 1];
    }
    if ((end ?? start ?? today) < today) continue;

    const venue = tidy(stripHtml(ev.eventVenue));
    const intro = tidy(stripHtml(ev.introduction));
    const prereq = tidy(stripHtml(ev.prerequisites));
    const teamMin = Number(prereq.match(/minimum of (\d+) team members/i)?.[1]) || undefined;
    const mode = modeOf(ev.eventFormat);
    const tags = [
      ...(ev.eventFocus ?? '').split(/[+,/]/).map((s) => s.trim()).filter(Boolean),
      ...(ev.eventType ? [ev.eventType] : []),
    ];

    const item: CollectedItem = {
      sourceId: ev.id,
      title: ev.title.trim(),
      url: `${SITE}/s/siteevent/${ev.id}`,
      organizer: 'Open Hackathons (OpenACC)',
      organizerUrl: `${SITE}/s/`,
      organizerVerified: true,
      kind,
    };
    if (intro) item.description = intro;
    if (mode) item.mode = mode;
    if (venue) item.locationText = venue;
    else if (mode === 'online') item.locationText = 'Virtual';
    const country = mode === 'online' ? undefined : countryIn(venue);
    if (country) item.country = country;
    const deadline = toIso(ev.applicationDeadline);
    if (deadline) item.registrationEnd = deadline;
    if (start) item.start = start;
    if (end) item.end = end;
    if (tags.length) item.tags = [...new Set(tags)];
    if (prereq) item.eligibilityText = prereq;
    if (teamMin) item.teamMin = teamMin;
    items.push(item);
  }
  return items;
}
