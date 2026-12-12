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
    // Devpost lists the submission deadline as 22 Dec, 12:00 PT (its own listing gives the time).
    end: '2026-12-22T12:00:00-08:00',
    prizeText: '$120,000+ in prizes',
    prizeAmount: 120000,
    prizeCurrency: 'USD',
    eligibilityText:
      'Individuals at least the age of majority where they reside, plus teams and organizations; residents of some countries and regions are excluded (see official rules).',
    audienceHints: ['professionals', 'open'],
    kind: 'hackathon',
  },
  // verified 2026-12-12 from https://iqoobuilderscup.reskilll.com/ (dates and fee in the page's event data and terms)
  {
    sourceId: 'iqoo-builders-cup-2026',
    title: 'iQOO Builders Cup: India Edition',
    url: 'https://iqoobuilderscup.reskilll.com/',
    registrationUrl: 'https://iqoobuilderscup.reskilll.com/portal/',
    organizer: 'Reskilll (sponsored by iQOO)',
    organizerUrl: 'https://reskilll.com',
    description:
      'Free AI + mobile hackathon presented by iQOO and run by Reskilll. Teams send an idea online, about 100 shortlisted teams build a prototype with USD 50 in AI credits and a mentor, and the top 15 teams build on the iQOO 16 at a 30-hour finale in Bengaluru.',
    mode: 'hybrid',
    locationText: 'Online rounds; finale in Bengaluru, Karnataka, India',
    city: 'Bengaluru',
    country: 'India',
    registrationStart: '2026-12-09T00:00:00+05:30',
    registrationEnd: '2026-12-15T23:59:00+05:30',
    // start and end are the 30-hour Bengaluru finale; the online idea and prototype rounds sit between
    start: '2026-12-26',
    end: '2026-12-27',
    prizeText: 'INR 30 lakh prize pool',
    prizeAmount: 3000000,
    prizeCurrency: 'INR',
    tags: ['AI', 'on-device AI', 'Android', 'mobile', 'Productivity', 'FinTech and Commerce', 'Smart Living', 'Smart Education', 'HealthTech', 'Open Innovation'],
    eligibilityText:
      'Open to students, working professionals, startup founders and independent innovators who are residents of India and are 18 years of age or older on Dec 9, 2026.',
    audienceHints: ['professionals', 'open'],
    teamMin: 1,
    teamMax: 3,
    fee: 'free',
    kind: 'hackathon',
  },
  // verified 2026-12-12 from https://www.ey.com/en_in/techathon-7 (registrationEnd is the Round 1 idea submission deadline)
  {
    sourceId: 'ey-techathon-7',
    title: 'EY Techathon 7.0: AI for a Billion Voices',
    url: 'https://www.ey.com/en_in/techathon-7',
    registrationUrl: 'https://unstop.com/p/ey-techathon-70-ey-1839992',
    organizer: 'EY',
    organizerUrl: 'https://www.ey.com/en_in',
    description:
      "EY's student techathon, seventh edition: build voice-first AI for India across three missions (AI for every citizen, every worker and every business). Idea submission, then solution submission, then an in-person grand finale; national finalists may be considered for pre-placement interviews.",
    registrationStart: '2026-12-08T12:00:00+05:30',
    registrationEnd: '2027-01-17T23:59:00+05:30',
    // start and end are the in-person grand finale; the solution round sits between
    start: '2027-03-15',
    end: '2027-03-15',
    prizeText: 'Winner: INR 3,00,000; runner-up: INR 2,00,000; plus a People\'s Choice Award',
    prizeAmount: 500000,
    prizeCurrency: 'INR',
    tags: ['AI', 'voice-first AI'],
    eligibilityText:
      'Undergraduate and postgraduate students (part-time or full-time) from any discipline, currently enrolled at a college in India; participants must be Indian citizens residing in India and over 18. Cross-college teams are allowed.',
    audienceHints: ['bachelors', 'masters'],
    teamMin: 1,
    teamMax: 5,
    kind: 'hackathon',
  },
  // verified 2026-12-12 from https://geekroom.co.in/event/hacksmart-2
  {
    sourceId: 'hacksmart-2',
    title: 'HackSmart 2.0',
    url: 'https://geekroom.co.in/event/hacksmart-2',
    registrationUrl: 'https://unstop.com/hackathons/hacksmart-20-geek-room-1799091',
    organizer: 'Battery Smart and Geek Room',
    organizerUrl: 'https://geekroom.co.in/',
    description:
      "Second edition of Battery Smart's hiring hackathon: shortlisted builders work on real-world electric mobility challenges, from battery swapping and operational efficiency to automation, with mentors at Battery Smart's Gurugram office.",
    mode: 'offline',
    locationText: 'Battery Smart Office, Sector 62, Gurugram, India',
    city: 'Gurugram',
    country: 'India',
    registrationEnd: '2026-12-15',
    start: '2027-02-06',
    end: '2027-02-07',
    prizeText: 'INR 1,00,000 in cash prizes plus INR 20,000 in Amazon vouchers; special prize PlayStation 5 + GTA VI worth INR 50,000',
    prizeAmount: 100000,
    prizeCurrency: 'INR',
    tags: ['electric mobility', 'battery swapping', 'hiring'],
    eligibilityText:
      'Open to developers, students, working professionals and innovators; the organisers shortlist participants based on their profiles. Participants with 6 months to 1 year of professional experience are eligible for a pre-placement interview with Battery Smart.',
    audienceHints: ['professionals', 'open'],
    teamMin: 1,
    teamMax: 4,
    kind: 'hackathon',
  },
  // verified 2026-12-12 from https://www.hackerrank.com/hackerrank-orchestrate-december26 (mode, solo rule and eligibility in the page's FAQ)
  {
    sourceId: 'hackerrank-orchestrate-december26',
    title: 'HackerRank Orchestrate: Holiday Edition',
    url: 'https://www.hackerrank.com/hackerrank-orchestrate-december26',
    registrationUrl: 'https://www.hackerrank.com/register/hackerrank-orchestrate-december26',
    organizer: 'HackerRank',
    organizerUrl: 'https://www.hackerrank.com/',
    description:
      "HackerRank's 24-hour solo hackathon to design, build and ship an AI agent. The challenge, a real-world problem that needs an agent-based solution, arrives by email at 6:00 PM IST on 12 December. Build with any tools (Claude Code, Cursor, Codex or others), submit your code, agent output and AI chat transcript, then walk an AI judge through your work in a 30-minute voice interview. Online and open to developers around the world, with a limited number of in-person seats at HackerRank's Bangalore office. AI interview: closes December 13, 2026, 7:00 PM IST. Live evaluation: December 14, 2026 to December 15, 2026. Results announced: December 15, 2026. Prizes for the top five are Claude Max and Codex Pro subscriptions worth $1,200 (1st), $600, $400, $200 and $100 (5th); every participant gets a certificate and 10 HackerRank AI mock interview credits.",
    mode: 'online',
    locationText: 'Online',
    // start and end are the 24-hour challenge; the page does not state when registration closes
    start: '2026-12-12T18:00:00+05:30',
    end: '2026-12-13T18:00:00+05:30',
    // subscriptions, not cash: no prizeAmount, and no dollar figures here so the pipeline does not read them as cash
    prizeText: '1st: 6 months of Claude Max and Codex Pro; 2nd: 3 months of each; 3rd: 2 months of each; 4th: 2 months of Codex Pro; 5th: 1 month of Codex Pro',
    tags: ['AI', 'AI agents'],
    eligibilityText: 'Open to developers around the world; solo challenge.',
    audienceHints: ['open'],
    teamMin: 1,
    teamMax: 1,
    kind: 'hackathon',
  },
  // verified 2026-12-12 from https://imaginecup.microsoft.com/en-us (schedule, eligibility, team size and prizes in the Official Rules at https://aka.ms/ImagineCup2027TCs)
  {
    sourceId: 'imagine-cup-2027',
    title: 'Microsoft Imagine Cup 2027',
    url: 'https://imaginecup.microsoft.com/en-us',
    registrationUrl: 'https://www.microsoft.com/en-us/startups/imaginecup2027',
    organizer: 'Microsoft for Startups',
    organizerUrl: 'https://www.microsoft.com/en-us/startups',
    description:
      "Microsoft's competition for early-stage startups building software products, in seven categories: Developer Tools, Retail, Healthcare & Life Sciences, Cybersecurity, Financial Services, Deep Tech + Physical AI, and a cross-industry Student Startup category. Startups apply through Award Force and must be using at least ten Azure services for the entered solution by the deadline. Expert review: March 1, 2027 to March 12, 2027. Category live interviews: March 16, 2027 to March 31, 2027. Final judging: April 2027. The three Finalists and the Student Prize winner present at the World Championship in the United States in May or June 2027; Microsoft has not announced the exact date.",
    locationText: 'Online application and judging; World Championship in the United States',
    country: 'United States',
    registrationStart: '2026-11-02T00:00:00-06:00',
    registrationEnd: '2027-02-28T23:59:00-06:00',
    // no start or end: the rules put the World Championship in May or June 2027, exact date to be announced
    prizeText:
      'First Prize: USD 250,000 cash and USD 1,000,000 in Startup Credits; Second Prize: USD 50,000 cash and USD 350,000 in credits; Third Prize: USD 25,000 cash and USD 350,000 in credits; Student Prize: USD 25,000 cash and USD 250,000 in credits',
    // prizeAmount is the cash across the four prizes; credits are not counted
    prizeAmount: 350000,
    prizeCurrency: 'USD',
    tags: ['startups', 'Azure', 'Developer Tools', 'Retail', 'Healthcare & Life Sciences', 'Cybersecurity', 'Financial Services', 'Deep Tech + Physical AI', 'Student Startup'],
    eligibilityText:
      'Early-stage startups (pre-seed through Series B, no Series C or later funding) that are registered legal entities founded on or after November 2, 2024, are building a software-based product or service and are eligible for Microsoft for Startups. Entrants must be 18 or older; founders do not need to be students. For the Student Startup category, every founding team member must be enrolled at an accredited high school, college or university (home schools included) at some point between September 30, 2026 and May 31, 2027. Residents of comprehensively sanctioned countries and regions, previous Imagine Cup winners and Microsoft employees are not eligible.',
    audienceHints: ['professionals'],
    teamMax: 4,
    kind: 'hackathon',
  },
  // verified 2026-12-12 from https://developer.apple.com/swift-student-challenge/ (deadline, eligibility and solo rule in the Terms and Conditions at https://developer.apple.com/swift-student-challenge/policy/)
  {
    sourceId: 'swift-student-challenge-2027',
    title: 'Swift Student Challenge 2027',
    url: 'https://developer.apple.com/swift-student-challenge/',
    organizer: 'Apple',
    organizerUrl: 'https://developer.apple.com/',
    description:
      "Apple's annual challenge for student developers: build an Xcode app or an app playground in Swift Playground on your own and submit it as a ZIP with written answers. New for 2027, the app can be for any Apple platform (iOS, iPadOS, macOS, visionOS, tvOS or watchOS). It must work without a network connection, and AI tools may be used if their use is fully disclosed.",
    mode: 'online',
    locationText: 'Online',
    registrationStart: '2027-02-08',
    registrationEnd: '2027-02-28T23:59:00-08:00',
    // start and end are the submission window; Apple has not published a results date
    start: '2027-02-08',
    end: '2027-02-28T23:59:00-08:00',
    prizeText:
      'All winners receive one year of Apple Developer Program membership and a special gift; Distinguished Winners may be invited to visit Apple in Cupertino in summer 2027.',
    tags: ['Swift', 'Xcode', 'Apple platforms'],
    eligibilityText:
      "Students aged 13 or older (14 to 16 in some countries) who are not employed full time as a developer and are registered for free as an Apple Developer, and who are enrolled in (or graduated in the last 90 days from) an accredited academic institution, homeschool or Apple Developer Academy, are enrolled in a STEM organization's curriculum, or finished high school in the past 6 months and are awaiting or have acceptance to an accredited academic institution.",
    audienceHints: ['high-school', 'bachelors', 'masters', 'phd'],
    teamMin: 1,
    teamMax: 1,
    kind: 'hackathon',
  },
];

export async function collect(): Promise<CollectedItem[]> {
  const today = new Date().toISOString().slice(0, 10);
  return ENTRIES.filter((e) => {
    // An entry whose finale date is not published yet stays listed until its registration closes.
    const last = e.end ?? e.start ?? e.registrationEnd;
    return last !== undefined && last.slice(0, 10) >= today;
  });
}
