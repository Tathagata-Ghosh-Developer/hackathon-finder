import type { CollectedItem } from '../../shared/types.ts';

// Flagship recurring hackathons that the platform collectors may miss.
// Each entry was checked by hand against the organiser's official page; the
// comment above it records when and where. Only editions whose dates are
// published on the official site are listed. Re-verify before each season.
const ENTRIES: CollectedItem[] = [
  // verified 2026-12-09 from https://www.treehacks.com/
  {
    sourceId: 'treehacks-2027',
    title: 'TreeHacks 2027',
    url: 'https://www.treehacks.com/',
    organizer: 'TreeHacks (Stanford University)',
    organizerUrl: 'https://www.treehacks.com/',
    description:
      "Stanford's 36-hour hackathon that brings student builders from around the world to Stanford's campus, with food and travel covered for admitted hackers.",
    mode: 'offline',
    locationText: 'Stanford University, Stanford, CA, USA',
    city: 'Stanford',
    country: 'United States',
    start: '2027-02-12',
    end: '2027-02-14',
    eligibilityText: 'Open to any enrolled college student (undergrad or grad) from all over the world.',
    audienceHints: ['bachelors', 'masters', 'phd'],
    fee: 'free',
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://pennapps.com/
  {
    sourceId: 'pennapps-xxvii',
    title: 'PennApps XXVII',
    url: 'https://pennapps.com/',
    organizer: 'PennApps (University of Pennsylvania)',
    organizerUrl: 'https://pennapps.com/',
    description:
      "America's oldest collegiate hackathon: a 36-hour weekend of building at the University of Pennsylvania, running since 2009.",
    mode: 'offline',
    locationText: 'University of Pennsylvania, Philadelphia, Pennsylvania, USA',
    city: 'Philadelphia',
    country: 'United States',
    registrationEnd: '2027-01-06',
    start: '2027-02-05',
    end: '2027-02-07',
    prizeText: '$25k in prizes',
    prizeAmount: 25000,
    prizeCurrency: 'USD',
    eligibilityText: 'Any high school, undergraduate, or graduate student is eligible to apply. Priority applications close December 6, 2026; regular applications close January 6, 2027.',
    audienceHints: ['high-school', 'bachelors', 'masters', 'phd'],
    teamMin: 1,
    teamMax: 4,
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://hackillinois.org/
  {
    sourceId: 'hackillinois-2027',
    title: 'HackIllinois 2027: Forge Your Frontier',
    url: 'https://hackillinois.org/',
    organizer: 'HackIllinois (University of Illinois Urbana-Champaign)',
    organizerUrl: 'https://hackillinois.org/',
    description:
      'Student hackathon at the University of Illinois Urbana-Champaign with overnight hacking space, travel reimbursement for qualified projects and an optional Pro Level coding challenge.',
    mode: 'offline',
    locationText: 'University of Illinois Urbana-Champaign, IL, USA',
    city: 'Urbana-Champaign',
    country: 'United States',
    registrationEnd: '2027-01-29',
    start: '2027-02-26',
    end: '2027-02-28',
    eligibilityText:
      'Open to all current college students and recent graduates (within one year of graduation) who are 18 years of age or older by February 26, 2027. Registration deadlines: priority January 15, regular January 29.',
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://mchacks.ca/
  {
    sourceId: 'mchacks-14',
    title: 'McHacks 14',
    url: 'https://mchacks.ca/',
    organizer: 'McHacks (McGill University)',
    organizerUrl: 'https://mchacks.ca/',
    description: "McGill University's 24-hour hackathon for 750+ students, with workshops, mentors and sleeping areas at the venue.",
    mode: 'offline',
    locationText: "McGill University's downtown campus, Montreal, QC, Canada",
    city: 'Montreal',
    country: 'Canada',
    registrationEnd: '2026-12-14T23:59:00-05:00',
    start: '2027-01-16',
    end: '2027-01-17',
    eligibilityText: 'Any high school, college/CEGEP and university students can join.',
    audienceHints: ['high-school', 'bachelors'],
    teamMax: 4,
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://nwhacks.io/
  {
    sourceId: 'nwhacks-2027',
    title: 'nwHacks 2027',
    url: 'https://nwhacks.io/',
    organizer: 'nwPlus',
    organizerUrl: 'https://nwhacks.io/',
    description: "Western Canada's largest hackathon: a 24-hour in-person event at the University of British Columbia.",
    mode: 'offline',
    locationText: 'UBC Life Sciences Institute, Vancouver, BC, Canada',
    city: 'Vancouver',
    country: 'Canada',
    start: '2027-01-16',
    end: '2027-01-17',
    eligibilityText:
      'High school students, post-secondary students from all disciplines, and recent graduates who graduated within one year of January 2027.',
    audienceHints: ['high-school', 'bachelors'],
    teamMin: 1,
    teamMax: 4,
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://uofthacks.com/ (dates in the site's hero script)
  {
    sourceId: 'uofthacks-14',
    title: 'UofTHacks 14',
    url: 'https://uofthacks.com/',
    organizer: 'UofTHacks (University of Toronto students)',
    organizerUrl: 'https://uofthacks.com/',
    description: "The University of Toronto's largest annual hackathon, a 36-hour in-person event.",
    mode: 'offline',
    locationText: 'University of Toronto, Toronto, ON, Canada',
    city: 'Toronto',
    country: 'Canada',
    start: '2027-01-15',
    end: '2027-01-17',
    eligibilityText: 'University and high school students can join, no matter their experience.',
    audienceHints: ['high-school', 'bachelors'],
    teamMax: 4,
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://www.conuhacks.io/
  {
    sourceId: 'conuhacks-xi',
    title: 'ConUHacks XI',
    url: 'https://www.conuhacks.io/',
    organizer: 'HackConcordia',
    organizerUrl: 'https://www.conuhacks.io/',
    description: "Quebec's largest hackathon: 24 hours at Concordia University in Montreal.",
    mode: 'offline',
    locationText: 'John Molson Building, 1450 Guy St, Concordia University, Montreal, QC, Canada',
    city: 'Montreal',
    country: 'Canada',
    start: '2027-02-06',
    end: '2027-02-07',
    eligibilityText:
      'High school, college or university students at the time of the event, and anyone who graduated within the last 6 months.',
    audienceHints: ['high-school', 'bachelors'],
    teamMax: 4,
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://hackatbrown.org/
  {
    sourceId: 'hackatbrown-2027',
    title: 'Hack@Brown 2027',
    url: 'https://hackatbrown.org/',
    organizer: 'Hack@Brown',
    organizerUrl: 'https://hackatbrown.org/',
    description: "Brown University's student hackathon. Dates are announced; hacker applications are not open yet.",
    start: '2027-02-06',
    end: '2027-02-07',
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://tamuhack.org/
  {
    sourceId: 'tamuhack-2027',
    title: 'TAMUhack 2027',
    url: 'https://tamuhack.org/',
    registrationUrl: 'https://th27.tamuhack.org/',
    organizer: 'TAMUhack (Texas A&M University)',
    organizerUrl: 'https://tamuhack.org/',
    description:
      'Weekend hackathon at Texas A&M University where teams build software and hardware solutions to real-world problems with mentorship.',
    locationText: 'Texas A&M University, Texas, USA',
    country: 'United States',
    start: '2027-01-30',
    end: '2027-01-31',
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://hacklytics.io/
  {
    sourceId: 'hacklytics-2027',
    title: 'Hacklytics 2027',
    url: 'https://hacklytics.io/',
    organizer: 'DS@GT (Data Science at Georgia Tech)',
    organizerUrl: 'https://hacklytics.io/',
    description: 'A free, 36-hour data science and AI hackathon run by DS@GT at Georgia Tech in Atlanta.',
    mode: 'offline',
    locationText: 'Georgia Tech, Atlanta, GA, USA',
    city: 'Atlanta',
    country: 'United States',
    registrationEnd: '2027-01-20T23:59:00-05:00',
    start: '2027-02-26',
    end: '2027-02-28',
    tags: ['data science', 'AI'],
    fee: 'free',
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://www.startglobal.org/start-hack
  {
    sourceId: 'start-hack-2027',
    title: 'START Hack 2027',
    url: 'https://www.startglobal.org/start-hack',
    organizer: 'START Global',
    organizerUrl: 'https://www.startglobal.org/',
    description:
      'A 36-hour hackathon on real company cases, held alongside START Summit in St. Gallen; applications open 9 December 2026.',
    mode: 'offline',
    locationText: 'Olma Messen St. Gallen, Hall 9.0, St. Gallen, Switzerland',
    city: 'St. Gallen',
    country: 'Switzerland',
    registrationStart: '2026-12-09',
    registrationEnd: '2027-02-28',
    start: '2027-03-17',
    end: '2027-03-19',
    prizeText: "Win CHF 10'000 plus case prizes from partners",
    prizeAmount: 10000,
    prizeCurrency: 'CHF',
    kind: 'hackathon',
  },
  // verified 2026-12-09 from https://codegeist2026.devpost.com/ (Atlassian, managed by Devpost)
  {
    sourceId: 'codegeist-2026',
    title: 'Codegeist 2026',
    url: 'https://codegeist2026.devpost.com/',
    organizer: 'Atlassian',
    organizerUrl: 'https://www.atlassian.com/',
    description:
      "Atlassian's annual online hackathon: build an app on the Forge platform that works with Atlassian products, Rovo or the Teamwork Graph.",
    mode: 'online',
    locationText: 'Online',
    registrationEnd: '2026-12-22T12:00:00-08:00',
    start: '2026-10-27',
    end: '2026-12-22',
    prizeText: '$120,000+ in prizes',
    prizeAmount: 120000,
    prizeCurrency: 'USD',
    eligibilityText:
      'Individuals at least the age of majority where they reside, plus teams and organizations; residents of some countries and regions are excluded (see official rules).',
    audienceHints: ['professionals', 'open'],
    kind: 'hackathon',
  },
];

export async function collect(): Promise<CollectedItem[]> {
  const today = new Date().toISOString().slice(0, 10);
  return ENTRIES.filter((e) => {
    const last = e.end ?? e.start;
    return last !== undefined && last.slice(0, 10) >= today;
  });
}
