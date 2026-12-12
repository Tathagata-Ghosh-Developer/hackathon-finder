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

// Rules alone, no AI: stages the listing writes out with dates.
const html = `<p>Registration Deadline: 15 December 2026, 11:59 PM IST</p><ul><li>Round 1 (IDEATE) PPT Submission Deadline: 16 December 2026, 11:59 PM IST.</li>
<li>Build period: 21 Dec - 28 Dec 2026</li><li>Results announced on 3rd January</li><li>Grand Finale: Jan 10, 2027 at IIT Delhi</li>
<li>Mentoring sessions every weekend</li><li>Last year's finale was on 12 Jan 2025</li></ul>`;
const plain = {
  dates: { registrationStart: '2026-11-24', registrationEnd: '2026-12-15', start: '2027-01-10', end: '2027-01-10' },
} as unknown as Hackathon;
const textReport = { proposed: 0, verified: 0, fromText: 0 };
const fromText = verifyRounds(plain, html, textReport);
console.log(JSON.stringify(fromText.map((r) => [r.name, r.start, r.end ?? ''])));
const want = [
  ['Round 1 (IDEATE) PPT Submission', '2026-12-16', ''],
  ['Build period', '2026-12-21', '2026-12-28'],
  ['Results announced', '2027-01-03', ''],
  ['Grand Finale', '2027-01-10', ''],
];
if (JSON.stringify(fromText.map((r) => [r.name, r.start, r.end ?? ''])) !== JSON.stringify(want)) throw new Error('text rules found the wrong stages');
console.log('text rules passed', JSON.stringify(textReport));

// A payout sentence that says "final" is not a stage.
const payout = { dates: { start: '2026-11-23', end: '2026-12-18' }, ai: { rounds: [{ name: 'Final', start: '2026-12-16' }] } } as unknown as Hackathon;
const payoutRounds = verifyRounds(payout, 'Rewards: the second and final batch of GNOT will be sent by December 16, 2026.');
if (payoutRounds.length) throw new Error(`payout read as a stage: ${JSON.stringify(payoutRounds)}`);
console.log('payout rule passed');
