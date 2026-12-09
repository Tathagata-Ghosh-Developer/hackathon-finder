// Run one source collector and check its output against the contract.
// Usage: node scripts/run-source.ts <sourceId> [--json]
import { writeFileSync, mkdirSync } from 'node:fs';
import { SOURCE_IDS, type CollectedItem, type SourceId } from '../shared/types.ts';
import { validateItem } from './lib/validate.ts';

const id = process.argv[2] as SourceId;
if (!id || !SOURCE_IDS.includes(id)) {
  console.error(`Usage: node scripts/run-source.ts <${SOURCE_IDS.join('|')}>`);
  process.exit(2);
}

const mod = (await import(`./sources/${id}.ts`)) as { collect: () => Promise<CollectedItem[]> };
const t0 = Date.now();
const items = await mod.collect();
const ms = Date.now() - t0;

let bad = 0;
const problems: string[] = [];
for (const it of items) {
  const errs = validateItem(it);
  if (errs.length) {
    bad++;
    if (problems.length < 15) problems.push(`${it.sourceId ?? '?'} ${it.title ?? '?'}: ${errs.join('; ')}`);
  }
}

const filled = (k: keyof CollectedItem) => items.filter((i) => i[k] !== undefined && i[k] !== '').length;
const keys: (keyof CollectedItem)[] = [
  'registrationUrl', 'organizer', 'description', 'image', 'mode', 'locationText', 'country',
  'registrationEnd', 'start', 'end', 'prizeText', 'prizeAmount', 'tags', 'eligibilityText',
  'audienceHints', 'teamMax', 'participants', 'levelHint', 'kind',
];

console.log(`source=${id} items=${items.length} invalid=${bad} time=${ms}ms`);
console.log('field coverage:', keys.map((k) => `${k}=${filled(k)}`).join(' '));
if (problems.length) console.log('problems:\n  ' + problems.join('\n  '));
console.log('sample:', JSON.stringify(items.slice(0, 2), null, 2));

mkdirSync('data/samples', { recursive: true });
writeFileSync(`data/samples/${id}.json`, JSON.stringify(items, null, 2));
console.log(`wrote data/samples/${id}.json`);
