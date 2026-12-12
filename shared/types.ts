// Shared data contract for the collector pipeline (scripts/) and the site (src/).
// Only erasable TypeScript here (no enums, no namespaces) so Node can run it directly.

export const SOURCE_IDS = [
  'devpost',
  'mlh',
  'dorahacks',
  'ethglobal',
  'unstop',
  'devfolio',
  'hack2skill',
  'reskilll',
  'hackerearth',
  'kaggle',
  'hackindia',
  'internshala',
  'allhackathons',
  'openhackathons',
  'sih',
  'curated',
] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

export type Mode = 'online' | 'offline' | 'hybrid';

/** Who may take part. `open` means the organiser does not restrict by education or job. */
export const AUDIENCES = ['high-school', 'bachelors', 'masters', 'phd', 'professionals', 'open'] as const;
export type Audience = (typeof AUDIENCES)[number];

export const TIERS = ['beginner', 'intermediate', 'advanced', 'specialised'] as const;
export type Tier = (typeof TIERS)[number];

export const KINDS = ['hackathon', 'ml-competition', 'ideathon', 'ctf', 'buildathon'] as const;
export type Kind = (typeof KINDS)[number];

export const DOMAINS = [
  'ai-ml',
  'data-science',
  'web3',
  'fintech',
  'healthtech',
  'edtech',
  'climate',
  'cybersecurity',
  'iot-hardware',
  'gaming-xr',
  'social-good',
  'cloud-devops',
  'web-mobile',
  'space-robotics',
  'quantum',
  'open-innovation',
] as const;
export type Domain = (typeof DOMAINS)[number];

export type Status = 'open' | 'upcoming' | 'ongoing' | 'closed';

/**
 * What one source collector returns for one listing.
 * Fill every field the source gives you. Leave a field out when the source does not say.
 * Never guess values: the pipeline infers the rest from text.
 */
export interface CollectedItem {
  /** Stable id inside the source (slug or numeric id). */
  sourceId: string;
  title: string;
  /** Public page for this listing on the source site (https). */
  url: string;
  /** Direct registration link if different from `url`. */
  registrationUrl?: string;
  organizer?: string;
  organizerUrl?: string;
  /** Plain text, no HTML. The pipeline trims it. */
  description?: string;
  /** Absolute https URL of a banner or logo. */
  image?: string;
  mode?: Mode;
  /** Location as the source writes it, e.g. "Bengaluru, Karnataka, India". */
  locationText?: string;
  city?: string;
  country?: string;
  /** ISO 8601 strings (date or date-time). */
  registrationStart?: string;
  registrationEnd?: string;
  start?: string;
  end?: string;
  /** Prize as the source writes it, e.g. "$10,000 in prizes" or "INR 5,00,000". */
  prizeText?: string;
  prizeAmount?: number;
  /** ISO 4217 code, e.g. USD, INR, EUR. */
  prizeCurrency?: string;
  /** Themes, skills, categories, as the source gives them. */
  tags?: string[];
  /** Raw eligibility text, e.g. "Undergraduate, Postgraduate, Working professionals". */
  eligibilityText?: string;
  /** Only when the source states it explicitly. */
  audienceHints?: Audience[];
  teamMin?: number;
  teamMax?: number;
  fee?: 'free' | 'paid';
  /** Registered participants or teams, when the source shows it. */
  participants?: number;
  /** Only when the source labels it, e.g. Devpost "Beginner Friendly". */
  levelHint?: Tier;
  kind?: Kind;
  /** Source marks the organiser as verified or official. */
  organizerVerified?: boolean;
}

/** A winning project from an earlier edition, as Devpost lists it. */
export interface PastWinner {
  name: string;
  url: string;
  tagline: string;
  awards: string[];
  tech: string[];
}

/** An earlier edition of the same hackathon series (scripts/lib/past.ts). */
export interface PastEdition {
  title: string;
  url: string;
  dates?: string;
  registrations?: number;
  prize?: string;
  projects?: number;
  winners: PastWinner[];
}

/** Notes an AI model wrote from the listing text (scripts/lib/ai.ts). Shown with a label saying so. */
export interface AiNotes {
  summary: string;
  audience: Audience[];
  tier?: Tier;
  domains: Domain[];
  tips: string[];
  flags: string[];
  /** Stages such as "Idea submission" or "Grand finale", with dates only when the listing states them. */
  rounds?: { name: string; start?: string; end?: string }[];
  /** OpenRouter model that wrote these notes. */
  model: string;
  /** Hash of the listing fields the model saw; a change triggers a fresh request. */
  hash: string;
  at: string;
}

/** The record the site reads from public/data/hackathons.json. */
export interface Hackathon {
  id: string;
  title: string;
  url: string;
  registrationUrl: string;
  source: SourceId;
  sources: SourceId[];
  organizer?: string;
  organizerUrl?: string;
  description?: string;
  image?: string;
  kind: Kind;
  mode: Mode;
  location?: {
    text?: string;
    city?: string;
    country?: string;
    countryCode?: string;
    continent?: string;
    lat?: number;
    lng?: number;
  };
  dates: {
    registrationStart?: string;
    registrationEnd?: string;
    start?: string;
    end?: string;
  };
  status: Status;
  prize: {
    text?: string;
    amount?: number;
    currency?: string;
    usd?: number;
    hasCash: boolean;
    hasGoodies: boolean;
    hasJobs: boolean;
  };
  audience: Audience[];
  /** Eligibility as the organiser words it. */
  eligibility?: string;
  tier: Tier;
  domains: Domain[];
  tags: string[];
  team?: { min?: number; max?: number };
  fee: 'free' | 'paid' | 'unknown';
  participants?: number;
  trust: {
    /** verified: trusted platform + official link + sane dates. listed: trusted platform, a check failed. */
    level: 'verified' | 'listed';
    checks: string[];
    score: number;
  };
  firstSeen: string;
  updatedAt: string;
  ai?: AiNotes;
  past?: { checkedAt: string; editions: PastEdition[] };
  /** Last registration-link check: HTTP status, or 0 when the host did not answer. */
  link?: { status: number; at: string };
  /** Stages between registration and the finale whose name and date the listing's own text states. */
  rounds?: VerifiedRound[];
}

export interface VerifiedRound {
  name: string;
  /** YYYY-MM-DD, each one found in the listing text near the stage's name. */
  start?: string;
  end?: string;
  /** The listing's words that prove the stage and its date. */
  quote: string;
}

export interface SourceHealth {
  source: SourceId;
  ok: boolean;
  count: number;
  ms: number;
  error?: string;
  /** true when this run failed and the last good data was reused. */
  stale?: boolean;
}

export interface Meta {
  generatedAt: string;
  total: number;
  sources: SourceHealth[];
  fx: { base: 'USD'; date: string; rates: Record<string, number> };
  links?: { checked: number; reused: number; dead: number; unsure: number };
  past?: { reused: number; looked: number; found: number; errors: number };
  rounds?: { proposed: number; verified: number };
  ai?: { enabled: boolean; reused: number; fresh: number; pending: number; requests: number; models: string[]; error?: string; failures?: string[] };
}
