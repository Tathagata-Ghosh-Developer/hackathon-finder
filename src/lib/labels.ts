import type { Audience, Domain, Kind, Mode, SourceId, Status, Tier } from '../../shared/types.ts';

export const AUDIENCE_LABEL: Record<Audience, string> = {
  'high-school': 'High school',
  bachelors: "Bachelor's",
  masters: "Master's",
  phd: 'PhD',
  professionals: 'Working professionals',
  open: 'Open to all',
};

export const MODE_LABEL: Record<Mode, string> = {
  online: 'Online',
  offline: 'In person',
  hybrid: 'Hybrid',
};

export const STATUS_LABEL: Record<Status, string> = {
  ongoing: 'Live now',
  open: 'Registering',
  upcoming: 'Upcoming',
  closed: 'Closed',
};

export const TIER_LABEL: Record<Tier, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  specialised: 'Specialist',
};

export const TIER_HINT: Record<Tier, string> = {
  beginner: 'First-timers welcome; mentors, workshops or no experience asked.',
  intermediate: 'You have shipped a project or two and can build a demo in a weekend.',
  advanced: 'Large prize pools or expert problem statements; strong teams compete.',
  specialised: 'Needs domain knowledge: security, hardware, space, quantum and similar.',
};

export const KIND_LABEL: Record<Kind, string> = {
  hackathon: 'Hackathon',
  'ml-competition': 'ML competition',
  ideathon: 'Ideathon',
  ctf: 'CTF',
  buildathon: 'Buildathon',
};

export const DOMAIN_LABEL: Record<Domain, string> = {
  'ai-ml': 'AI and ML',
  'data-science': 'Data science',
  web3: 'Web3 and blockchain',
  fintech: 'Fintech',
  healthtech: 'Health',
  edtech: 'Education',
  climate: 'Climate and energy',
  cybersecurity: 'Security',
  'iot-hardware': 'Hardware and IoT',
  'gaming-xr': 'Games and XR',
  'social-good': 'Social impact',
  'cloud-devops': 'Cloud and DevOps',
  'web-mobile': 'Web and mobile',
  'space-robotics': 'Space and robotics',
  quantum: 'Quantum',
  'open-innovation': 'Open theme',
};

export const SOURCE_LABEL: Record<SourceId, string> = {
  devpost: 'Devpost',
  mlh: 'MLH',
  dorahacks: 'DoraHacks',
  ethglobal: 'ETHGlobal',
  unstop: 'Unstop',
  devfolio: 'Devfolio',
  hack2skill: 'Hack2skill',
  reskilll: 'Reskilll',
  hackerearth: 'HackerEarth',
  kaggle: 'Kaggle',
  hackindia: 'HackIndia',
  internshala: 'Internshala',
  allhackathons: 'AllHackathons',
  openhackathons: 'Open Hackathons',
  sih: 'Smart India Hackathon',
  curated: 'Official site',
};

export const TRUST_CHECK_LABEL: Record<string, string> = {
  'trusted-platform': 'Listed on a platform this site reads from',
  'https-link': 'Registration link is secure (https)',
  'dates-published': 'Dates are published and consistent',
  'organizer-named': 'Organiser is named',
  'organizer-verified': 'Organiser is verified by the platform',
  'no-entry-fee': 'No entry fee mentioned in the listing',
  'multi-source': 'Confirmed on more than one platform',
  'community-confirmed': 'Visitors who rated it say it is genuine',
  'link-ok': 'Registration page answered when last checked',
  'ai-labelled': 'Audience, level and domains were read from the full listing by an AI model',
  'ai-flagged': 'An AI model found warning signs in the listing text: check carefully before you register',
  'community-flagged': 'Several visitors reported it as suspicious: check carefully before you register',
};

export const CONTINENTS = ['Asia', 'Europe', 'North America', 'South America', 'Africa', 'Oceania'] as const;
