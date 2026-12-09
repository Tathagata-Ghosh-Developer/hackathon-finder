import * as cheerio from 'cheerio';
import { countries } from 'countries-list';
import type { CollectedItem, Kind, Mode } from '../../shared/types.ts';
import { fetchJson, stripHtml, absUrl, sleep } from '../lib/http.ts';

// Internshala's competitions section is a WordPress blog; its public REST API returns the posts.
const API = 'https://internshala.com/competitions/wp-json/wp/v2';
const PER_PAGE = 100;
const MAX_PAGES = 5;

interface WpPost {
  id: number;
  date_gmt?: string;
  slug: string;
  link: string;
  title?: { rendered?: string };
  content?: { rendered?: string };
  excerpt?: { rendered?: string };
  yoast_head_json?: { og_image?: { url?: string }[] };
}

let lastHit = 0;
async function get<T>(url: string): Promise<T> {
  const wait = lastHit + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit = Date.now();
  return fetchJson<T>(url);
}

// ---------- dates ----------

const MON =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const ORD = '(?:st|nd|rd|th)?';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const TZ: Record<string, number> = {
  ist: 330,
  utc: 0,
  gmt: 0,
  pst: -480,
  pdt: -420,
  'pacific time': -480,
  est: -300,
  edt: -240,
  'eastern time': -300,
  cst: -360,
  cdt: -300,
  cet: 60,
  sgt: 480,
};

interface DatePoint {
  y?: number;
  m: number;
  d: number;
  pos: number;
  time?: { h: number; min: number; tz: number };
  monthOnly?: boolean;
}

const monthIndex = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase());

/** Finds calendar dates in free text such as "15–17 January 2027" or "December 12, 2026, at 6:00 PM IST". */
function findDates(text: string): DatePoint[] {
  let work = text;
  const out: DatePoint[] = [];
  const mask = (m: RegExpExecArray) => {
    work = work.slice(0, m.index) + ' '.repeat(m[0].length) + work.slice(m.index + m[0].length);
  };
  const year = (s: string | undefined) => (s ? Number(s) : undefined);
  const patterns: [RegExp, (m: RegExpExecArray) => DatePoint[]][] = [
    [
      new RegExp(`\\b(\\d{1,2})${ORD}\\s*[–—-]\\s*(\\d{1,2})${ORD}\\s+(?:of\\s+)?${MON}\\b\\.?,?\\s*(\\d{4})?`, 'gi'),
      (m) => [
        { d: +m[1], m: monthIndex(m[3]), y: year(m[4]), pos: m.index },
        { d: +m[2], m: monthIndex(m[3]), y: year(m[4]), pos: m.index + m[0].length },
      ],
    ],
    [
      new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})${ORD}\\s*[–—-]\\s*(\\d{1,2})${ORD}(?!\\d),?\\s*(\\d{4})?`, 'gi'),
      (m) => [
        { d: +m[2], m: monthIndex(m[1]), y: year(m[4]), pos: m.index },
        { d: +m[3], m: monthIndex(m[1]), y: year(m[4]), pos: m.index + m[0].length },
      ],
    ],
    [
      new RegExp(`\\b(\\d{1,2})${ORD}\\s+(?:of\\s+)?${MON}\\b\\.?,?\\s*(\\d{4})?`, 'gi'),
      (m) => [{ d: +m[1], m: monthIndex(m[2]), y: year(m[3]), pos: m.index + m[0].length }],
    ],
    [
      new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})${ORD}(?!\\d)(?:,?\\s*(\\d{4}))?`, 'gi'),
      (m) => [{ d: +m[2], m: monthIndex(m[1]), y: year(m[3]), pos: m.index + m[0].length }],
    ],
    [
      new RegExp(`\\b${MON}\\.?,?\\s+(\\d{4})\\b`, 'gi'),
      (m) => [{ d: 1, m: monthIndex(m[1]), y: +m[2], pos: m.index + m[0].length, monthOnly: true }],
    ],
  ];
  for (const [re, build] of patterns) {
    for (let m = re.exec(work); m; m = re.exec(work)) {
      for (const p of build(m)) if (p.m >= 0 && p.d >= 1 && p.d <= 31) out.push(p);
      mask(m);
    }
  }
  out.sort((a, b) => a.pos - b.pos);
  // A time with an explicit zone right after a date belongs to it.
  for (const p of out) {
    const after = text.slice(p.pos, p.pos + 40);
    const t = after.match(
      /^[\s,(]*(?:at\s+|@\s*|by\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*\(?\s*(ist|utc|gmt|pst|pdt|est|edt|cst|cdt|cet|sgt|pacific time|eastern time)\b/i,
    );
    if (t) {
      let h = Number(t[1]) % 12;
      if (t[3].toLowerCase() === 'pm') h += 12;
      p.time = { h, min: Number(t[2] ?? 0), tz: TZ[t[4].toLowerCase()] };
    }
  }
  // "14 December – 21 December 2026": borrow the year from a later date in the same text.
  for (let i = 0; i < out.length; i++) {
    if (out[i].y !== undefined) continue;
    const next = out.slice(i + 1).find((p) => p.y !== undefined);
    if (next) out[i].y = out[i].m <= next.m ? next.y : next.y! - 1;
  }
  return out;
}

/** Year for dates written without one: the first such date not long before the post went up. */
function settleYear(p: DatePoint, posted: number): DatePoint {
  if (p.y !== undefined) return p;
  const base = new Date(posted);
  let y = base.getUTCFullYear();
  if (Date.UTC(y, p.m, p.d) < posted - 90 * 86_400_000) y++;
  return { ...p, y };
}

function valid(p: DatePoint): boolean {
  const dt = new Date(Date.UTC(p.y!, p.m, p.d));
  return dt.getUTCMonth() === p.m && dt.getUTCDate() === p.d;
}

const pad = (n: number) => String(n).padStart(2, '0');

function isoOf(p: DatePoint): string {
  if (p.time) {
    const ms = Date.UTC(p.y!, p.m, p.d, p.time.h, p.time.min) - p.time.tz * 60_000;
    return new Date(ms).toISOString();
  }
  return `${p.y}-${pad(p.m + 1)}-${pad(p.d)}`;
}

/** Last instant the date covers, for the past/future check (whole day in IST when no time is given). */
function lastMs(p: DatePoint): number {
  if (p.time) return Date.UTC(p.y!, p.m, p.d, p.time.h, p.time.min) - p.time.tz * 60_000;
  if (p.monthOnly) return Date.UTC(p.y!, p.m + 1, 1) - 330 * 60_000;
  return Date.UTC(p.y!, p.m, p.d + 1) - 330 * 60_000;
}

// ---------- text helpers ----------

interface Line {
  label: string;
  value: string;
  text: string;
}

function toLine(text: string): Line {
  const m = text.match(/^([^:]{2,90}?)\s*:\s*(.*)$/);
  if (m && !/\d$/.test(m[1])) return { label: m[1].trim().toLowerCase(), value: m[2].trim(), text };
  return { label: '', value: text, text };
}

function parseMode(v: string): Mode | undefined {
  const t = v.toLowerCase();
  const on = /online|virtual|remote/.test(t);
  const off = /offline|in-person|in person|on-site|onsite|physical/.test(t);
  if (/hybrid/.test(t) || (on && off)) return 'hybrid';
  if (off) return 'offline';
  if (on) return 'online';
  return undefined;
}

function parseTeam(v: string): { teamMin?: number; teamMax?: number } {
  const range = v.match(/(\d{1,2})\s*(?:[–—-]|to)\s*(\d{1,2})/i);
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    if (a >= 1 && b >= a && b <= 50) return { teamMin: a, teamMax: b };
  }
  const max = v.match(/(?:up to|upto|maximum(?: of)?|max\.?|at most)\s*(\d{1,2})/i);
  if (max) return { teamMax: Number(max[1]) };
  const exact = v.match(/^(?:teams? of\s*)?(\d{1,2})\s*(?:members?|participants?|people)\b/i);
  if (exact) return { teamMin: Number(exact[1]), teamMax: Number(exact[1]) };
  if (/^(individual|solo)\b/i.test(v) && !/team/i.test(v)) return { teamMin: 1, teamMax: 1 };
  return {};
}

function parseFee(v: string): 'free' | 'paid' | undefined {
  if (/\bfree\b|no (?:registration )?fee|\bnil\b|\bnone\b|not required|no charge|₹\s*0\b/i.test(v)) return 'free';
  if (/₹|\brs\.?\s*\d|\binr\b|\$|€|£|\d/.test(v)) return 'paid';
  return undefined;
}

const CURRENCY: [RegExp, string][] = [
  [/^(s\$|sgd)$/i, 'SGD'],
  [/^(us\$|\$|usd)$/i, 'USD'],
  [/^(₹|rs\.?|inr)$/i, 'INR'],
  [/^(€|eur)$/i, 'EUR'],
  [/^(£|gbp)$/i, 'GBP'],
];
const MONEY =
  /(s\$|us\$|₹|\brs\.?|\binr\b|\busd\b|\beur\b|\bgbp\b|\bsgd\b|\$|€|£)\s*(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|k\b|million\b|m\b)?|(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|k\b)?\s*(usd|inr|eur|sgd)\b/i;

function parseMoney(text: string): { amount: number; currency: string } | undefined {
  const m = text.match(MONEY);
  if (!m) return undefined;
  const sym = m[1] ?? m[6];
  const num = m[2] ?? m[4];
  const unit = (m[3] ?? m[5] ?? '').toLowerCase();
  const currency = CURRENCY.find(([re]) => re.test(sym.trim()))?.[1];
  let amount = Number(num.replace(/,/g, ''));
  if (/^lak|^lac/.test(unit)) amount *= 100_000;
  else if (/^crore/.test(unit)) amount *= 10_000_000;
  else if (unit === 'k') amount *= 1_000;
  else if (unit === 'million' || unit === 'm') amount *= 1_000_000;
  if (!currency || !Number.isFinite(amount) || amount <= 0) return undefined;
  return { amount, currency };
}

const INDIA_PLACES =
  /\b(india|andhra pradesh|arunachal pradesh|assam|bihar|chhattisgarh|goa|gujarat|haryana|himachal pradesh|jharkhand|karnataka|kerala|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|punjab|rajasthan|sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|delhi|jammu and kashmir|ladakh|puducherry|chandigarh|bengaluru|bangalore|mumbai|hyderabad|chennai|pune|kolkata|noida|gurugram|gurgaon|ahmedabad|jaipur|lucknow|bhopal|indore|kochi|coimbatore|visakhapatnam|dehradun|patna)\b/i;
const COUNTRY_NAMES = Object.values(countries)
  .map((c) => c.name)
  .filter((n) => n.length > 3 && n !== 'India');

function countryOf(loc: string | undefined): string | undefined {
  if (!loc) return undefined;
  if (INDIA_PLACES.test(loc)) return 'India';
  return COUNTRY_NAMES.find((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(loc));
}

// ---------- post parsing ----------

interface Section {
  heading: string;
  lines: Line[];
  paras: string[];
}

function sections(html: string): Section[] {
  const $ = cheerio.load(`<div id="root">${html}</div>`);
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const out: Section[] = [{ heading: '', lines: [], paras: [] }];
  $('#root')
    .children()
    .each((_, el) => {
      const node = $(el);
      const tag = (el as { tagName?: string }).tagName?.toLowerCase() ?? '';
      if (/^h[1-4]$/.test(tag)) {
        out.push({ heading: clean(node.text()), lines: [], paras: [] });
        return;
      }
      const cur = out[out.length - 1];
      const lis = node.is('li') ? node : node.find('li');
      if (lis.length) {
        lis.each((_, li) => {
          const t = clean($(li).text());
          if (t) cur.lines.push(toLine(t));
        });
      } else if (tag === 'table') {
        // tables are data dictionaries, not listing details
      } else {
        const t = clean(node.text());
        if (t) cur.paras.push(t);
      }
    });
  return out;
}

const RESULTISH = /result|winner|announce|judging|evaluation|shortlist|finalist|selected|confirmation/;
const REG = /regist|application|sign-?up|\bentries\b|\bentry\b/;

function parseDates(lines: Line[], posted: number) {
  let start: DatePoint | undefined;
  let end: DatePoint | undefined;
  let spanEnd: DatePoint | undefined;
  let subEnd: DatePoint | undefined;
  let regStart: DatePoint | undefined;
  let regEnd: DatePoint | undefined;
  let spanStart: DatePoint | undefined;
  let latest: DatePoint | undefined;
  const later = (a: DatePoint | undefined, b: DatePoint) => (!a || lastMs(b) > lastMs(a) ? b : a);

  for (const line of lines) {
    const pts = findDates(line.value)
      .map((p) => settleYear(p, posted))
      .filter(valid);
    if (!pts.length) continue;
    const exact = pts.filter((p) => !p.monthOnly);
    const first = exact[0];
    const last = exact[exact.length - 1];
    const l = line.label;
    const result = RESULTISH.test(l);
    if (!result) for (const p of pts) latest = later(latest, p);
    if (!first || result || /accommodation|travel|hotel/.test(l)) continue;

    const reg = REG.test(l);
    if (reg && /open|start|begin|inception/.test(l) && !/deadline|close|end|last/.test(l)) {
      regStart ??= first;
    } else if (reg) {
      regEnd = later(regEnd, last);
    }
    if (reg && /submission|entries close|entry close/.test(l)) subEnd = later(subEnd, last);
    if (reg) continue;

    const opening = /\b(open|opens|opening|begins?|starts?|kick-?off|launch)\b/.test(l);
    if ((/deadline|closing|closes|last date|due/.test(l) || /^(final )?submissions?$/.test(l)) && !opening) {
      subEnd = later(subEnd, last);
    } else if (/\b(begins?|starts?|start date|kick-?off|launch)\b/.test(l) && !/submission|problem|statement/.test(l)) {
      start ??= first;
      if (exact.length > 1) end = later(end, last);
    } else if (/\b(ends?|end date|concludes?)\b/.test(l)) {
      if (/submission/.test(l)) subEnd = later(subEnd, last);
      else end = later(end, last);
    } else if (
      /(hackathon|competition|event|challenge|contest)\s*(dates?|day)\b|finale|\bfinals?\b|final hackathon|offline hackathon|\d+-hour|hackathon$|build (period|window|week|phase)|hacking session|^dates?$/.test(
        l,
      ) &&
      !/submission|evaluation|opens?\b/.test(l)
    ) {
      spanStart ??= first;
      spanEnd = later(spanEnd, last);
    }
  }

  start ??= spanStart;
  let endPt = end && spanEnd ? later(end, spanEnd) : end ?? spanEnd ?? subEnd;
  if (start && endPt && lastMs(endPt) < lastMs(start)) endPt = undefined;
  return { start, end: endPt, regStart, regEnd, latest };
}

function prizeFields(lines: Line[]): Pick<CollectedItem, 'prizeText' | 'prizeAmount' | 'prizeCurrency'> {
  const pool = lines.find(
    (l) =>
      /prize pool|prizes worth|total[^:]{0,30}prize|total cash|worth a total|prizes and perks|prize money/i.test(l.text) &&
      parseMoney(l.text),
  );
  if (pool) {
    const money = parseMoney(pool.value) ?? parseMoney(pool.text)!;
    return { prizeText: pool.value || pool.text, prizeAmount: money.amount, prizeCurrency: money.currency };
  }
  const ranked = lines.filter((l) => /prize|winner|runner|place|champion/i.test(l.text) && parseMoney(l.text));
  if (ranked.length) return { prizeText: ranked.slice(0, 4).map((l) => l.text).join('; ') };
  const any = lines.find((l) => /\bprizes?\b|cash award/i.test(l.text));
  return any ? { prizeText: any.text } : {};
}

function kindOf(text: string): Kind {
  if (/ideathon/i.test(text)) return 'ideathon';
  if (/\bctf\b|capture the flag/i.test(text)) return 'ctf';
  if (/buildathon/i.test(text)) return 'buildathon';
  return 'hackathon';
}

function toItem(post: WpPost, now: number): CollectedItem | undefined {
  const title = stripHtml(post.title?.rendered);
  const url = absUrl(post.link, 'https://internshala.com/');
  if (!title || !url) return undefined;
  const posted = Date.parse(`${post.date_gmt ?? ''}Z`) || now;
  const secs = sections(post.content?.rendered ?? '');
  const all = secs.flatMap((s) => s.lines);

  const dateSecs = secs.filter((s) => /date|timeline|schedule/i.test(s.heading));
  let d = parseDates(dateSecs.flatMap((s) => s.lines), posted);
  if (!d.end && !d.latest) d = parseDates(all, posted);

  // Keep only listings that have not ended; without any date there is no way to tell.
  const cutoff = d.end ?? d.latest;
  if (!cutoff || lastMs(cutoff) < now) return undefined;

  const field = (re: RegExp) => all.find((l) => l.label && re.test(l.label) && l.value)?.value;
  const organizer = field(/^(organi[sz]ers?|organi[sz]ed by|host institution|organizing department|hosted by|host)$/);
  let mode: Mode | undefined;
  for (const l of all) {
    if (!/^(mode of conduct|mode|format|event type|competition type|competition format|type)$/.test(l.label)) continue;
    mode = parseMode(l.value);
    if (mode) break;
  }
  const venue = field(/venue|location/);
  const team = parseTeam(field(/team size|team composition|^team$|^teams$/) ?? '');
  const feeText = field(/registration fee|entry fee|^fee$|^fees$/);

  const benefits = secs.filter((s) => /benefit|prize|reward/i.test(s.heading)).flatMap((s) => s.lines);
  const prize = prizeFields([...new Set([...all.filter((l) => /prize/.test(l.label)), ...benefits])]);

  const eligSec = secs.find((s) => /eligib/i.test(s.heading));
  const eligLine =
    eligSec?.lines.find((l) => /open to|eligib|students|professionals|aged|years|graduates|undergraduate/i.test(l.text)) ??
    eligSec?.lines[0];

  const about = secs.find((s) => /about|overview/i.test(s.heading) && s.paras.length);
  const description = (about?.paras.join(' ') || stripHtml(post.excerpt?.rendered)).trim() || undefined;

  const tagText = field(/^(themes?|focus areas?|competition tracks|challenge tracks|tracks|key themes|technology focus|domains?)$/);
  const tags = tagText
    ?.split(/[,;|]/)
    .map((t) => t.replace(/\.$/, '').trim())
    .filter((t) => t && t.length <= 50)
    .slice(0, 12);

  const item: CollectedItem = {
    sourceId: post.slug,
    title,
    url,
    organizer: organizer?.replace(/\.$/, '').trim() || undefined,
    description,
    image: absUrl(post.yoast_head_json?.og_image?.[0]?.url, url),
    mode,
    locationText: venue?.replace(/\.$/, '').trim() || undefined,
    country: countryOf(venue),
    registrationStart: d.regStart ? isoOf(d.regStart) : undefined,
    registrationEnd: d.regEnd ? isoOf(d.regEnd) : undefined,
    start: d.start ? isoOf(d.start) : undefined,
    end: d.end ? isoOf(d.end) : undefined,
    ...prize,
    tags: tags?.length ? tags : undefined,
    eligibilityText: eligLine?.text,
    ...team,
    fee: feeText ? parseFee(feeText) : undefined,
    kind: kindOf(`${title} ${field(/^(competition type|event type|type)$/) ?? ''}`),
  };
  if (item.start && item.end && Date.parse(item.end) < Date.parse(item.start)) delete item.start;
  return item;
}

export async function collect(): Promise<CollectedItem[]> {
  const cats = await get<{ id: number; slug: string }[]>(
    `${API}/categories?slug=hackathons,past-competitions&_fields=id,slug`,
  );
  const hack = cats.find((c) => c.slug === 'hackathons');
  if (!hack) throw new Error('internshala: the hackathons section (category "hackathons") no longer exists');
  const past = cats.find((c) => c.slug === 'past-competitions');

  const fields = 'id,date_gmt,slug,link,title,content,excerpt,yoast_head_json.og_image';
  const posts: WpPost[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const qs = new URLSearchParams({
      categories: String(hack.id),
      per_page: String(PER_PAGE),
      page: String(page),
      _fields: fields,
    });
    if (past) qs.set('categories_exclude', String(past.id));
    let batch: WpPost[];
    try {
      batch = await get<WpPost[]>(`${API}/posts?${qs}`);
    } catch (e) {
      // WordPress answers 400 for a page past the end.
      if (page > 1) break;
      throw new Error(`internshala: posts API failed: ${(e as Error).message}`);
    }
    if (!Array.isArray(batch)) throw new Error('internshala: unexpected posts response');
    posts.push(...batch);
    if (batch.length < PER_PAGE || posts.length >= 2000) break;
  }

  const now = Date.now();
  const items: CollectedItem[] = [];
  for (const p of posts) {
    const it = toItem(p, now);
    if (it) items.push(it);
  }
  return items;
}
