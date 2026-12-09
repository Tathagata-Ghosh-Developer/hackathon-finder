# Source collectors

One file per source: `scripts/sources/<sourceId>.ts`. The id must be one of `SOURCE_IDS` in `shared/types.ts`.

Each file exports one function:

```ts
import type { CollectedItem } from '../../shared/types.ts';
export async function collect(): Promise<CollectedItem[]> { ... }
```

## Rules

- Return only listings that are open, upcoming or ongoing today. Drop anything whose end date is in the past.
- Return only hackathon-style events (hackathons, ideathons, buildathons, CTFs, ML competitions). No jobs, quizzes, webinars, or scholarships.
- Prefer a public JSON API the site's own front end uses. Fall back to HTML parsing with `cheerio`.
- No logins, cookies or paid keys. Optional keys come from environment variables; skip quietly when absent.
- Be polite: at most 1 request per second per host, and a hard cap on pages (stop at 2,000 items).
- Use `fetchJson`, `fetchText`, `stripHtml`, `toIso`, `absUrl` from `../lib/http.ts`. Import with the `.ts` extension.
- Never invent a value. Leave a field out when the source does not give it.
- Throw when the source is unreachable or its shape changed so badly that nothing parses. The pipeline then reuses the last good data.
- Code must be erasable TypeScript (no `enum`, no `namespace`, no parameter properties), because Node runs it without a build step.

## Test

```sh
node scripts/run-source.ts <sourceId>
```

It prints item count, contract violations, field coverage, two samples, and writes `data/samples/<sourceId>.json`.
