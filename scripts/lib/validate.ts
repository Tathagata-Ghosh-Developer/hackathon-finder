import { AUDIENCES, KINDS, TIERS, type CollectedItem } from '../../shared/types.ts';

const isHttps = (s: unknown) => typeof s === 'string' && /^https:\/\/[^\s]+$/.test(s);
const isIso = (s: unknown) => typeof s === 'string' && !Number.isNaN(Date.parse(s));

/** Returns a list of contract violations for one collected item (empty = valid). */
export function validateItem(it: CollectedItem): string[] {
  const e: string[] = [];
  if (!it.sourceId || typeof it.sourceId !== 'string') e.push('sourceId missing');
  if (!it.title || typeof it.title !== 'string') e.push('title missing');
  if (!isHttps(it.url)) e.push(`url not https: ${it.url}`);
  if (it.registrationUrl !== undefined && !isHttps(it.registrationUrl)) e.push('registrationUrl not https');
  if (it.image !== undefined && !isHttps(it.image)) e.push('image not https');
  if (it.mode !== undefined && !['online', 'offline', 'hybrid'].includes(it.mode)) e.push(`bad mode ${it.mode}`);
  for (const k of ['registrationStart', 'registrationEnd', 'start', 'end'] as const) {
    if (it[k] !== undefined && !isIso(it[k])) e.push(`${k} not ISO: ${it[k]}`);
  }
  if (it.start && it.end && Date.parse(it.end) < Date.parse(it.start)) e.push('end before start');
  if (it.description !== undefined && /<[a-z][^>]*>/i.test(it.description)) e.push('description has HTML');
  if (it.prizeAmount !== undefined && (typeof it.prizeAmount !== 'number' || it.prizeAmount < 0)) e.push('bad prizeAmount');
  if (it.prizeCurrency !== undefined && !/^[A-Z]{3}$/.test(it.prizeCurrency)) e.push('prizeCurrency not ISO 4217');
  if (it.tags !== undefined && !Array.isArray(it.tags)) e.push('tags not array');
  if (it.audienceHints?.some((a) => !AUDIENCES.includes(a))) e.push('bad audienceHints');
  if (it.levelHint !== undefined && !TIERS.includes(it.levelHint)) e.push('bad levelHint');
  if (it.kind !== undefined && !KINDS.includes(it.kind)) e.push('bad kind');
  return e;
}
