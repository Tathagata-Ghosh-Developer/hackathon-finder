# Hackathon Finder

Open and upcoming hackathons from around the world in one place, with a map, filters for students and professionals, and links straight to each registration page. The listings refresh every night at 00:00 India time (18:30 UTC).

## What it does

- Collects listings from the public pages of Devpost, MLH, Unstop, Devfolio, DoraHacks, ETHGlobal, HackerEarth, Kaggle, Hack2skill, Reskilll, HackIndia, Internshala, AllHackathons, Open Hackathons and Smart India Hackathon, plus a hand-checked list of flagship events taken from their official sites.
- Drops closed events and listings whose page is gone (404 or a dead domain), merges the same event when it appears on several platforms, and removes listings with scam signals such as guaranteed-job promises, pay-to-register wording or requests for bank details.
- Labels every event by who can join (high school, Bachelor's, Master's, PhD, working professionals), format (online, in person, hybrid), region and country, prizes (cash, swag, internship or job offers, prize pool in USD), level (beginner, intermediate, advanced, specialist), domain and type.
- Shows each event's quest route: registration, the rounds the listing states with dates, and the finale on one track, with Dash, a pixel dinosaur, running to today's position. Dash's face changes with the stage: sleepy before the first stage starts, happy while it is open, panicked in the last three days, focused during rounds, hyped at the finale, proud once it is over.
- Shows eligibility, prizes, team size and fee, with add-to-calendar and share links. Every filter combination is a shareable URL.

## How it works

```
scripts/sources/<platform>.ts   one collector per platform, returns raw listings
scripts/collect.ts              runs all collectors, normalises, de-duplicates, geocodes
scripts/lib/                    inference rules, trust checks, currency rates, geocoding
public/data/hackathons.json     the data the site reads
src/                            the site (React + Vite, plain CSS, MapLibre map with MapTiler tiles, Leaflet fallback)
.github/workflows/refresh.yml   collects, builds and deploys to GitHub Pages every night
```

A platform that fails during a run keeps its last good listings, so one outage never empties the site. Geocoding uses OpenStreetMap Nominatim at one request per second, cached between runs.

## Run locally

Needs Node 22.18 or newer (Node runs the TypeScript collectors directly).

```sh
npm install
npm run collect          # all platforms, writes public/data/
node scripts/collect.ts devpost unstop    # only some platforms
node scripts/run-source.ts devpost        # test one collector, writes data/samples/devpost.json
npm run dev              # http://localhost:5173
npm run build            # static site in dist/
```

Optional: set `KAGGLE_USERNAME` and `KAGGLE_KEY` (repository secrets in GitHub) to use the official Kaggle API.

Other settings, all optional (the site works without them):

- `MAPTILER_KEY` (repository secret, `VITE_MAPTILER_KEY` in a local `.env`): the MapTiler globe map. Without it the map uses Leaflet with CARTO tiles.
- `OPENROUTER_API_KEY` (repository secret): the AI layer described below.
- `RATINGS_API` and `TURNSTILE_SITE_KEY` (repository variables, `VITE_` prefixed in `.env`): visitor ratings. The ratings service is a Cloudflare Worker in `worker/` with a D1 database and a Turnstile check; deploy it with `npx wrangler deploy` from that folder after creating the database from `worker/schema.sql`.

## Adding a platform

Create `scripts/sources/<id>.ts` that exports `collect(): Promise<CollectedItem[]>`, add the id to `SOURCE_IDS` in `shared/types.ts` and a label in `src/lib/labels.ts`. The rules are in `scripts/sources/README.md`.

## AI layer

Each night `scripts/lib/ai.ts` sends new or changed listings, four at a time, to OpenRouter's free models. It picks the free text models available that night, preferring ones with strict JSON output, and falls back to the next model on errors or rate limits. The model writes a short summary, two or three preparation tips grounded in the listing, the rounds between registration and the finale, warning flags (for example pay-to-enter), and its own reading of audience, level and domains, which replaces the keyword rules. Every value is checked against the allowed lists; anything else is dropped. Notes are cached on each listing by a hash of its text, so unchanged listings cost nothing. A run stays under 45 requests (`AI_MAX_REQUESTS`) to fit the free daily limit.

Before that, `scripts/lib/past.ts` looks up earlier editions of each series on Devpost (matching the series name with years and edition numbers removed) and records each edition's project count, prize pool and winning projects with their awards and tools. The model receives these facts and is told to cite only them, so tips such as "last year's winner built X with Y" come from real data. Past editions are re-checked every 14 days, at most 40 series a run.

Rounds are never estimated. Candidates come from two places: the model, and plain text rules in `scripts/lib/rounds.ts` that read stage names written next to dates ("Grand Finale: 10 Jan 2027"), which cost no AI requests and cover listings the free daily AI limit has not reached yet. A candidate is kept only when the listing's own text names it and states its date within a short distance of the name, and the date falls between registration opening and the end of the event. The kept round stores that piece of listing text, and the site shows it under the round as proof, with a link to the listing. A round that fails any check is dropped, so the route then shows registration and the event alone. `npm run test:rounds` checks the rules offline.

Set the `OPENROUTER_API_KEY` repository secret to switch it on; without it the site uses the rules alone. `npm run test:ai` checks the logic offline against a fake API.

## Roadmap

- Email or calendar alerts for saved searches.

## Data and credits

Listings belong to their platforms and organisers; this site links to the original page for every event. Map data © OpenStreetMap contributors, map tiles © MapTiler (CARTO when no MapTiler key is set). Community calendars in the "More places to find events" section are Luma's own embeds (luma.com), shown only when a visitor opens them. Currency rates from open.er-api.com.
