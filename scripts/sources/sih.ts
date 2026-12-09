import * as cheerio from 'cheerio';
import type { Audience, CollectedItem, Mode } from '../../shared/types.ts';
import { fetchText, sleep } from '../lib/http.ts';

// Smart India Hackathon, read live from the official site (sih.gov.in):
// - home page: current edition year, past-edition menu, notices
// - /faqs: eligibility, team size, prize money, mode
// - /sih<year>PS: problem statements with category, theme and idea-submission deadline
// - /sih<year>: edition page (published around the finale) with the finale dates
const BASE = 'https://www.sih.gov.in';
const DELAY_MS = 1100;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:?])/g, '$1').replace(/\(\s+/g, '(').trim();
const iso = (y: number | string, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const monthNo = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

function pageText(html: string): string {
  const $ = cheerio.load(html.replace(/<!--[\s\S]*?-->/g, ' '));
  $('script, style, noscript').remove();
  return clean($('body').text());
}

/** "2 November 2026", "09 Oct 2026", "8th December 2025". */
function parseDayMonthYear(s: string): string | undefined {
  const m = s.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}\\.?,?\\s+(\\d{4})`, 'i'));
  if (!m) return undefined;
  return iso(m[3], monthNo(m[2]), Number(m[1]));
}

/** Finale-style ranges: "08th December to 12th December 2025", "8-12 December 2025", "December 8-12, 2025". */
function findRange(text: string, year: number): { start: string; end: string } | undefined {
  const D = '(\\d{1,2})(?:st|nd|rd|th)?';
  const patterns: [RegExp, (m: RegExpMatchArray) => [number, number, number, number, number, number]][] = [
    [
      new RegExp(`${D}\\s+${MONTH_RE}\\.?(?:,?\\s+(\\d{4}))?\\s*(?:to|till|until|-|–|—)\\s*${D}\\s+${MONTH_RE}\\.?,?\\s+(\\d{4})`, 'gi'),
      (m) => [Number(m[3] ?? m[6]), monthNo(m[2]), Number(m[1]), Number(m[6]), monthNo(m[5]), Number(m[4])],
    ],
    [
      new RegExp(`${D}\\s*(?:to|-|–|—)\\s*${D}\\s+${MONTH_RE}\\.?,?\\s+(\\d{4})`, 'gi'),
      (m) => [Number(m[4]), monthNo(m[3]), Number(m[1]), Number(m[4]), monthNo(m[3]), Number(m[2])],
    ],
    [
      new RegExp(`${MONTH_RE}\\.?\\s+${D}\\s*(?:to|-|–|—)\\s*${D},?\\s+(\\d{4})`, 'gi'),
      (m) => [Number(m[4]), monthNo(m[1]), Number(m[2]), Number(m[4]), monthNo(m[1]), Number(m[3])],
    ],
  ];
  for (const [re, pick] of patterns) {
    for (const m of text.matchAll(re)) {
      const [y1, m1, d1, y2, m2, d2] = pick(m);
      if (y2 !== year && y1 !== year) continue;
      const start = iso(y1, m1, d1);
      const end = iso(y2, m2, d2);
      if (end >= start) return { start, end };
    }
  }
  return undefined;
}

interface Faq {
  q: string;
  a: string;
}

function parseFaqs(html: string): Faq[] {
  const $ = cheerio.load(html);
  const out: Faq[] = [];
  $('.card-header').each((_, h) => {
    const q = clean($(h).text()).replace(/^Q\.\s*\d+\.\s*/i, '');
    const a = clean($(h).parent().find('.card-body').first().text());
    if (q && a) out.push({ q, a });
  });
  return out;
}

interface Problem {
  category: string;
  theme: string;
  status: string;
  deadline?: string;
}

function parseProblems(html: string): Problem[] {
  const $ = cheerio.load(html);
  const table = $('table')
    .filter((_, t) => $(t).children('thead').text().includes('Deadline for Idea Submission'))
    .first();
  const out: Problem[] = [];
  table.children('tbody').children('tr').each((_, tr) => {
    const cells = $(tr)
      .children('td')
      .map((_, td) => clean($(td).clone().find('.modal').remove().end().text()))
      .get();
    if (cells.length < 8) return;
    const category = cells[3].toLowerCase();
    if (!category) return;
    out.push({ category, status: cells[5], theme: cells[6], deadline: parseDayMonthYear(cells[7]) });
  });
  return out;
}

export async function collect(): Promise<CollectedItem[]> {
  const today = new Date().toISOString().slice(0, 10);
  const home = await fetchText(`${BASE}/`);
  const homeNoComments = home.replace(/<!--[\s\S]*?-->/g, ' ');

  // Current edition = newest year that has a problem-statement page or edition assets.
  const years = [
    ...[...homeNoComments.matchAll(/\/sih(20\d\d)PS\b/gi)].map((m) => Number(m[1])),
    ...[...homeNoComments.matchAll(/SIH[\s-]?(20\d\d)[-_]?logo/gi)].map((m) => Number(m[1])),
  ];
  if (!years.length) throw new Error('sih: current edition not found on the home page');
  const year = Math.max(...years);

  // An edition listed in the past-editions menu, or with published winners, is over.
  const pastMenu = new Set(
    [...homeNoComments.matchAll(/href="(?:https:\/\/www\.sih\.gov\.in)?\/sih(20\d\d)(?:s|Software|Hardware|Hard)?"/gi)].map((m) => Number(m[1])),
  );
  const winners = new RegExp(`Winners of SIH[^<]{0,40}${year}|sih${year}-grand-finale-result`, 'i').test(homeNoComments);
  if (pastMenu.has(year) || winners) return [];
  const logo = homeNoComments.match(new RegExp(`/img1/SIH${year}-logo\\.png`, 'i'))?.[0];

  await sleep(DELAY_MS);
  const faqs = parseFaqs(await fetchText(`${BASE}/faqs`));
  await sleep(DELAY_MS);
  const problems = parseProblems(await fetchText(`${BASE}/sih${year}PS`));

  // Finale dates appear on the edition page once it is published (404 before that).
  let finale: { start: string; end: string } | undefined;
  await sleep(DELAY_MS);
  try {
    finale = findRange(pageText(await fetchText(`${BASE}/sih${year}`, { retries: 0 })), year);
  } catch {
    // edition page not published yet
  }
  if (!finale) {
    const text = pageText(home);
    for (const m of text.matchAll(/[^.|]{0,160}grand finale[^.|]{0,160}/gi)) {
      finale = findRange(m[0], year);
      if (finale) break;
    }
  }
  if (finale && finale.end < today) return [];

  const answer = (re: RegExp) => faqs.find((f) => re.test(f.q))?.a;
  const what = answer(/what is the smart india hackathon/i);
  const who = answer(/who can participate/i);
  const formation = answer(/criteria of team formation/i);
  const regular = answer(/distance\/part-time/i);
  const phd = answer(/phd/i);
  const prizeAns = answer(/prize money/i);
  const modeAns = answer(/digitally or in-person|online or offline|mode/i);

  const teamSize = Number(formation?.match(/consist of (\d+) members/i)?.[1]) || undefined;
  const prizeMatch = prizeAns?.match(/(INR|Rs\.?|₹)\s*([\d.,]+)\s*(lakhs?|lacs?)?/i);
  let prizeText: string | undefined;
  let prizeAmount: number | undefined;
  if (prizeMatch) {
    prizeText = `${prizeMatch[0].trim()} per winning team`;
    const n = Number(prizeMatch[2].replace(/,/g, ''));
    if (Number.isFinite(n)) prizeAmount = prizeMatch[3] ? n * 100_000 : n;
  }
  let mode: Mode | undefined;
  if (modeAns && /finale[^.]*offline/i.test(modeAns)) mode = 'offline';
  else if (modeAns && /finale[^.]*online/i.test(modeAns)) mode = 'online';

  const formationSentences = formation?.split(/(?<=\.)\s/) ?? [];
  const eligibilityFor = (track: string) =>
    [
      who,
      formationSentences
        .filter((x) => /same college|members/i.test(x))
        .filter((x) => !/(software|hardware) edition/i.test(x) || new RegExp(`${track} edition`, 'i').test(x))
        .join(' '),
      regular && /^no\b/i.test(regular) ? `Distance/part-time students are not eligible: ${regular.replace(/^no,?\s*/i, '')}` : undefined,
    ]
      .filter(Boolean)
      .join(' ');
  const audience: Audience[] = [];
  if (who && /higher education/i.test(who)) audience.push('bachelors', 'masters');
  if (phd && /^yes\b/i.test(phd)) audience.push('phd');

  // One item per track (Software / Hardware) seen in the problem-statement table.
  const tracks = [...new Set(problems.map((p) => p.category))].filter((c) => /software|hardware/.test(c)).sort().reverse();
  if (!tracks.length) throw new Error(`sih: no problem statements parsed from /sih${year}PS`);

  const items: CollectedItem[] = [];
  for (const track of tracks) {
    const rows = problems.filter((p) => p.category === track);
    const label = track[0].toUpperCase() + track.slice(1);
    const deadlines = rows.map((p) => p.deadline).filter((d): d is string => Boolean(d)).sort();
    const registrationEnd = deadlines[deadlines.length - 1];
    const open = rows.some((p) => !/closed/i.test(p.status));
    // With no published finale dates, keep an in-progress edition until the end of
    // March after its year at the latest, so a stale site does not linger forever.
    if (!finale && !open && today > `${year + 1}-03-31`) continue;

    const themes = [...new Set(rows.map((p) => p.theme).filter(Boolean))];
    const parts = [
      what,
      `SIH ${year} ${label} Edition: ${rows.length} problem statements across ${themes.length} themes.`,
      open ? 'Idea submission is open for some problem statements.' : 'Idea submission is closed for all problem statements.',
      modeAns,
    ].filter(Boolean);

    const item: CollectedItem = {
      sourceId: `sih-${year}-${track}`,
      title: `Smart India Hackathon ${year} - ${label} Edition`,
      url: `${BASE}/sih${year}PS#${track}`,
      organizer: 'Ministry of Education Innovation Cell (MIC) and AICTE, Government of India',
      organizerUrl: `${BASE}/`,
      organizerVerified: true,
      description: parts.join(' '),
      locationText: 'India',
      country: 'India',
      kind: 'hackathon',
      tags: themes,
    };
    if (logo) item.image = BASE + logo;
    if (open) item.registrationUrl = `${BASE}/signin`;
    if (mode) item.mode = mode;
    if (registrationEnd) item.registrationEnd = registrationEnd;
    if (finale) {
      item.start = finale.start;
      item.end = finale.end;
    }
    if (prizeText) item.prizeText = prizeText;
    if (prizeAmount) {
      item.prizeAmount = prizeAmount;
      item.prizeCurrency = 'INR';
    }
    const eligibility = eligibilityFor(track);
    if (eligibility) item.eligibilityText = eligibility;
    if (audience.length) item.audienceHints = audience;
    if (teamSize) {
      item.teamMin = teamSize;
      item.teamMax = teamSize;
    }
    items.push(item);
  }
  return items;
}
