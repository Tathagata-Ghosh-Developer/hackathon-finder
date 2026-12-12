// Offline check of the round verifier: stages the listing text proves are kept, everything else is dropped.
import type { Hackathon } from '../shared/types.ts';
import { verifyRounds } from './lib/rounds.ts';

const text = `<p>Round 1: Idea submission closes 21 Dec 2026.</p> <p>Round 2 &amp; Prototype build runs from January 5 to 10, 2027.</p>
Shortlisted teams are announced on 20/01/2027. Grand Finale on 15th March 2027 in Mumbai. Last year the finale was on 2 March.`;

const h = {
  dates: { registrationStart: '2026-12-01', registrationEnd: '2026-12-21', start: '2027-03-15', end: '2027-03-15' },
  ai: {
    rounds: [
      { name: 'Idea submission', end: '2026-12-21' },
      { name: 'Prototype build', start: '2027-01-05', end: '2027-01-10' },
      { name: 'Shortlist announcement', start: '2027-01-20' },
      { name: 'Grand Finale', start: '2027-03-15' },
      { name: 'Mentoring', start: '2027-01-01' },
      { name: 'Idea submission', end: '2026-12-25' },
      { name: 'Round 2', start: '2027-02-01' },
      { name: 'Grand Finale', start: '2026-03-02' },
    ],
  },
} as unknown as Hackathon;

const report = { proposed: 0, verified: 0 };
const got = verifyRounds(h, text, report);
console.log(JSON.stringify(got, null, 1));
const expect = [
  'Idea submission||2026-12-21',
  'Prototype build|2027-01-05|',
  'Shortlist announcement|2027-01-20|',
  'Grand Finale|2027-03-15|',
];
const seen = got.map((r) => `${r.name}|${r.start ?? ''}|${r.end ?? ''}`);
if (JSON.stringify(seen) !== JSON.stringify(expect)) throw new Error(`unexpected rounds: ${JSON.stringify(seen)}`);
if (got.some((r) => !r.quote || r.quote.length > 185)) throw new Error('every kept round carries a short quote');
if (report.proposed !== 8 || report.verified !== 4) throw new Error(`report ${JSON.stringify(report)}`);
console.log('rounds self-test passed', JSON.stringify(report));
