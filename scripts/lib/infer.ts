// Rule-based inference of audience, tier, domains, kind, mode and prize from listing text.
// Rules stay deliberately conservative: when the text says nothing, the field falls back to a neutral value.
import type { Audience, CollectedItem, Domain, Kind, Mode, Tier } from '../../shared/types.ts';

const text = (it: CollectedItem) =>
  [it.title, it.description, it.eligibilityText, it.prizeText, ...(it.tags ?? [])].filter(Boolean).join(' \n ');

export function inferKind(it: CollectedItem): Kind {
  if (it.kind) return it.kind;
  const t = `${it.title} ${(it.tags ?? []).join(' ')}`;
  if (/\bideathon\b|\bidea(s)? challenge\b/i.test(t)) return 'ideathon';
  if (/\bCTF\b|capture the flag/i.test(t)) return 'ctf';
  if (/buildathon|build-a-thon|buidl/i.test(t)) return 'buildathon';
  return 'hackathon';
}

export function inferMode(it: CollectedItem): Mode {
  if (it.mode) return it.mode;
  const loc = `${it.locationText ?? ''} ${it.city ?? ''} ${it.country ?? ''}`.trim();
  if (/hybrid/i.test(loc)) return 'hybrid';
  if (!loc || /online|virtual|remote|digital|worldwide|anywhere|global/i.test(loc)) return 'online';
  return 'offline';
}

const AUDIENCE_RULES: [Audience, RegExp][] = [
  ['high-school', /high[- ]school|school students|secondary school|k-12|class (?:9|10|11|12)\b|grades? (?:9|10|11|12)\b|pre-university/i],
  ['bachelors', /under[- ]?grad|bachelor|b\.?\s?tech\b|\bb\.?e\.?\b|\bb\.?sc\b|\bbca\b|\bbba\b|engineering students|freshers?\b/i],
  ['masters', /post[- ]?grad|master'?s|\bm\.?\s?tech\b|\bmba\b|\bm\.?sc\b|\bmca\b|graduate students/i],
  ['phd', /ph\.?\s?d|doctoral|research scholars?/i],
  ['professionals', /working professionals?|professionals|experienced developers|startups?\b|industry participants|employees|freelancers/i],
  ['open', /open (?:to )?(?:all|everyone|anyone)|anyone can (?:join|participate)|everyone is welcome|all are welcome|no restrictions?/i],
];

export function inferAudience(it: CollectedItem): Audience[] {
  const found = new Set<Audience>(it.audienceHints ?? []);
  const t = `${it.eligibilityText ?? ''} ${it.title} ${it.description ?? ''}`;
  for (const [a, re] of AUDIENCE_RULES) if (re.test(t)) found.add(a);
  // A plain "students" / "college students" with no level named covers every degree level.
  if (!found.size && /\b(college|university|uni) students\b|\bstudents only\b|\bstudent hackathon\b/i.test(t)) {
    found.add('bachelors');
    found.add('masters');
    found.add('phd');
  }
  if (!found.size) found.add('open');
  return [...found];
}

const DOMAIN_RULES: [Domain, RegExp][] = [
  ['ai-ml', /\bAI\b|\bA\.I\.|\bML\b|\bGenAI\b|machine learning|deep learning|artificial intelligence|\bLLMs?\b|generative|\bGPT|\bagents?\b|agentic|\bNLP\b|computer vision|neural|gemini|openai|hugging ?face/i],
  ['data-science', /data science|analytics|dataset|data viz|big data|kaggle|forecast|prediction/i],
  ['web3', /web ?3|blockchain|crypto(?!graph)|\bdefi\b|\bNFTs?\b|ethereum|solana|bitcoin|\bDAO\b|\bzk\b|zero[- ]knowledge|polygon|smart contracts?|on-?chain|stellar|aptos|\bsui\b|near protocol|cosmos|layer ?2|\bL2\b/i],
  ['fintech', /fintech|finance|financial|banking|payments?|insurance|trading|\bUPI\b|lending/i],
  ['healthtech', /health|medical|medtech|biotech|clinical|\bmental health|wellness|pharma|hospital|life sciences|healthcare/i],
  ['edtech', /edtech|education|e-learning|teaching|classroom|learning platform/i],
  ['climate', /climate|sustainab|green tech|renewable|clean energy|\benergy\b|\benvironment(?:al)?\b|carbon|\bagri(?:culture|tech)?\b|\bwater\b|biodiversity/i],
  ['cybersecurity', /cyber|security|\bCTF\b|infosec|privacy|cryptograph|threat detection|malware|phishing/i],
  ['iot-hardware', /\bIoT\b|hardware|embedded|arduino|raspberry|electronics|semiconductor|\bVLSI\b|\bFPGA\b|chip design/i],
  ['gaming-xr', /\bgames?\b(?![- ]chang)|\bgame (?:dev|jam|design)|gaming|\bAR\/VR\b|\bVR\b|\bXR\b|metaverse|\bunity\b|unreal engine|mixed reality|augmented reality|virtual reality/i],
  ['social-good', /social good|social impact|\bNGO|civic|govtech|smart cit|accessibility|\bSDGs?\b|inclusion|humanitarian|disaster/i],
  ['cloud-devops', /cloud|devops|kubernetes|serverless|\bAWS\b|azure|\bGCP\b|infrastructure|observability/i],
  ['web-mobile', /web dev|web app|mobile app|android|\biOS\b|flutter|react native|frontend|full[- ]stack|app development/i],
  ['space-robotics', /outer space|space ?tech|space exploration|\bspace (?:apps|hackathon|challenge|missions?)|satellite|aerospace|robot|\bdrones?\b|\brovers?\b|\bNASA\b|\bISRO\b|autonomous vehicles?/i],
  ['quantum', /quantum/i],
  ['open-innovation', /open innovation|open theme|open track|any domain|open domain|miscellaneous/i],
];

export function inferDomains(it: CollectedItem): Domain[] {
  const t = text(it);
  const out = DOMAIN_RULES.filter(([, re]) => re.test(t)).map(([d]) => d);
  if (inferKind(it) === 'ml-competition' && !out.includes('data-science')) out.push('data-science');
  return out.length ? out : ['open-innovation'];
}

const NICHE: Domain[] = ['quantum', 'space-robotics', 'iot-hardware', 'cybersecurity'];

export function inferTier(it: CollectedItem, domains: Domain[], usd: number | undefined, audience: Audience[]): Tier {
  if (it.levelHint) return it.levelHint;
  const t = text(it);
  if (/beginner|first[- ]time|newbie|no experience (?:needed|required)|freshers? welcome|learn to code/i.test(t)) return 'beginner';
  if (audience.length === 1 && audience[0] === 'high-school') return 'beginner';
  const kind = inferKind(it);
  if (kind === 'ctf' || (domains.length <= 2 && domains.some((d) => NICHE.includes(d)))) return 'specialised';
  if ((usd ?? 0) >= 25_000 || /advanced|expert|research[- ]grade|production[- ]ready/i.test(t)) return 'advanced';
  if (kind === 'ml-competition' && (usd ?? 0) >= 10_000) return 'advanced';
  return 'intermediate';
}

// ---------- prizes ----------

const SYMBOLS: [RegExp, string][] = [
  [/₹|\bINR\b|\bRs\.?\s?/i, 'INR'],
  [/€|\bEUR\b/i, 'EUR'],
  [/£|\bGBP\b/i, 'GBP'],
  [/\bS\$|\bSGD\b/i, 'SGD'],
  [/\bA\$|\bAUD\b/i, 'AUD'],
  [/\bC\$|\bCAD\b/i, 'CAD'],
  [/\bJPY\b|¥/i, 'JPY'],
  [/\bAED\b/i, 'AED'],
  [/\$|\bUSD\b|\bUSDC\b|\bUSDT\b/i, 'USD'],
];

/** Parse an amount like "$10,000", "INR 5,00,000", "₹2 Lakh", "1.5 Cr", "50k". Returns the largest number found. */
export function parsePrize(textIn: string | undefined): { amount?: number; currency?: string } {
  if (!textIn) return {};
  const t = textIn.replace(/ /g, ' ');
  let currency: string | undefined;
  for (const [re, code] of SYMBOLS) {
    if (re.test(t)) {
      currency = code;
      break;
    }
  }
  const re = /(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(lakhs?|lacs?|l\b|crores?|cr\b|k\b|thousand|m\b|million|mn\b)?/gi;
  let best: number | undefined;
  for (const m of t.matchAll(re)) {
    let n = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(n)) continue;
    const unit = (m[2] ?? '').toLowerCase();
    if (/^(lakhs?|lacs?|l)$/.test(unit)) n *= 1e5;
    else if (/^(crores?|cr)$/.test(unit)) n *= 1e7;
    else if (/^(k|thousand)$/.test(unit)) n *= 1e3;
    else if (/^(m|million|mn)$/.test(unit)) n *= 1e6;
    // Skip bare years and tiny numbers that are not money.
    if (!unit && n >= 1900 && n <= 2100 && !/[,]/.test(m[1])) continue;
    if (n < 10) continue;
    if (best === undefined || n > best) best = n;
  }
  return best === undefined ? { currency } : { amount: best, currency };
}

export const hasGoodies = (t: string) =>
  /goodies|swag|merch|t-?shirts?|stickers|gift|vouchers?|credits|perks|hampers?|gadgets?|laptops?|devices/i.test(t);
export const hasJobs = (t: string) =>
  /internships?|\bjobs?\b|\bPPI\b|\bPPO\b|interview opportunit|hiring|placement|recruit|fast[- ]track/i.test(t);

// ---------- trust ----------

const RED_FLAGS =
  /guaranteed (?:job|placement|internship|selection)|pay (?:to|for) (?:participate|register|enrol)|double your money|earn money fast|\bMLM\b|investment opportunity|whatsapp only|dm (?:us )?to register|send (?:us )?your bank|wire transfer|gift card payment/i;
const JUNK_TITLE = /^(test|dummy|asdf|sample|untitled)\b|lorem ipsum/i;

export function redFlag(it: CollectedItem): string | undefined {
  if (JUNK_TITLE.test(it.title.trim())) return 'junk title';
  const m = text(it).match(RED_FLAGS);
  return m ? `red flag: "${m[0]}"` : undefined;
}
