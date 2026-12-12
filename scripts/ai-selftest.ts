// Offline check of scripts/lib/ai.ts against a fake OpenRouter: batching, fallback, sanitising and caching.
import { readFileSync } from 'node:fs';
import type { Hackathon } from '../shared/types.ts';

process.env.OPENROUTER_API_KEY = 'test-key';
process.env.AI_MAX_REQUESTS = '10';
const calls: string[] = [];
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  if (url.endsWith('/models')) {
    return new Response(JSON.stringify({ data: [
      { id: 'big/model:free', context_length: 100000, supported_parameters: ['structured_outputs'] },
      { id: 'backup/model:free', context_length: 50000, supported_parameters: ['response_format'] },
      { id: 'tiny/lfm-1.7b:free', context_length: 999999 },
    ] }));
  }
  const body = JSON.parse(String(init?.body));
  calls.push(body.model);
  if (body.model === 'big/model:free' && calls.length === 1) return new Response('{}', { status: 429 });
  const batch = JSON.parse(body.messages[1].content) as { id: string }[];
  const items = batch.map((b, i) => ({
    id: b.id,
    summary: `Build something useful for ${b.id}`,
    audience: i === 0 ? ['bachelors', 'wizards'] : ['open'],
    tier: i === 1 ? 'legendary' : 'beginner',
    domains: ['ai-ml', 'not-a-domain'],
    tips: ['Read the judging criteria first', ''],
    flags: i === 2 ? ['pay-to-enter', 'made-up-flag'] : [],
    rounds: [
      { name: 'Registration', start: '2026-12-01', end: '2026-12-20' },
      { name: 'Idea round', start: '2026-12-21', end: 'next week' },
      { name: 'Grand finale', start: '2027-01-10' },
    ],
  }));
  return new Response(JSON.stringify({ model: body.model, choices: [{ message: { content: 'Here you go: ' + JSON.stringify({ items }) } }] }));
}) as typeof fetch;

const { enrich } = await import('./lib/ai.ts');
const all = JSON.parse(readFileSync('public/data/hackathons.json', 'utf8')) as Hackathon[];
const items: Hackathon[] = all.slice(0, 20).map((h) => ({ ...h, ai: undefined }));
const r1 = await enrich(items, new Map());
console.log('run 1', JSON.stringify(r1), 'models called:', [...new Set(calls)].join(', '));
console.log('sample', JSON.stringify({ a: items[0].ai?.audience, t1: items[1].ai?.tier, d: items[0].ai?.domains, tips: items[0].ai?.tips, f: items[2].ai?.flags, r: items[0].ai?.rounds }));
const r0 = JSON.stringify(items[0].ai?.rounds);
if (r0 !== JSON.stringify([{ name: 'Idea round', start: '2026-12-21' }, { name: 'Grand finale', start: '2027-01-10' }])) throw new Error(`rounds not sanitised: ${r0}`);
calls.length = 0;
const again: Hackathon[] = items.map((h) => ({ ...h, ai: undefined }));
const r2 = await enrich(again, new Map(items.map((h) => [h.id, h])));
console.log('run 2 (unchanged listings)', JSON.stringify(r2), 'requests made:', calls.length);
