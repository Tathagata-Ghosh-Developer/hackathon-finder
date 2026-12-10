# Hackathon Finder

Open and upcoming hackathons from around the world in one place, with a map, filters for students and professionals, and links straight to each registration page. The listings refresh every night at 00:00 India time (18:30 UTC).

## What it does

- Collects listings from the public pages of Devpost, MLH, Unstop, Devfolio, DoraHacks, ETHGlobal, HackerEarth, Kaggle, Hack2skill, Reskilll, HackIndia, Internshala, AllHackathons, Open Hackathons and Smart India Hackathon, plus a hand-checked list of flagship events taken from their official sites.
- Drops closed events, merges the same event when it appears on several platforms, and removes listings with scam signals (for example pay-to-enter promises of jobs).
- Labels every event by who can join (high school, Bachelor's, Master's, PhD, working professionals), format (online, in person, hybrid), region and country, prizes (cash, swag, internship or job offers, prize pool in USD), level (beginner, intermediate, advanced, specialised), domain and type.
- Shows each event's timeline, eligibility, prizes, team size and fee, with add-to-calendar and share links. Every filter combination is a shareable URL.

## How it works

```
scripts/sources/<platform>.ts   one collector per platform, returns raw listings
scripts/collect.ts              runs all collectors, normalises, de-duplicates, geocodes
scripts/lib/                    inference rules, trust checks, currency rates, geocoding
public/data/hackathons.json     the data the site reads
src/                            the site (React + Vite, plain CSS, Leaflet map)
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

## Adding a platform

Create `scripts/sources/<id>.ts` that exports `collect(): Promise<CollectedItem[]>`, add the id to `SOURCE_IDS` in `shared/types.ts` and a label in `src/lib/labels.ts`. The rules are in `scripts/sources/README.md`.

## AI layer

Each night `scripts/lib/ai.ts` sends new or changed listings, eight at a time, to OpenRouter's free models. It picks the free text models available that night, preferring ones with strict JSON output, and falls back to the next model on errors or rate limits. The model writes a short summary, two or three preparation tips grounded in the listing, warning flags (for example pay-to-enter), and its own reading of audience, level and domains, which replaces the keyword rules. Every value is checked against the allowed lists; anything else is dropped. Notes are cached on each listing by a hash of its text, so unchanged listings cost nothing. A run stays under 45 requests (`AI_MAX_REQUESTS`) to fit the free daily limit.

Set the `OPENROUTER_API_KEY` repository secret to switch it on; without it the site uses the rules alone. `npm run test:ai` checks the logic offline against a fake API.

## Roadmap

- Email or calendar alerts for saved searches.

## Data and credits

Listings belong to their platforms and organisers; this site links to the original page for every event. Map data © OpenStreetMap contributors, map tiles © CARTO. Currency rates from open.er-api.com.
