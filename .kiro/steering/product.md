# Product: Teletext Live

Teletext Live resurrects 1980s broadcast teletext as a live public-data board for the web. The experience is calm and information-dense: no ads, no tracking, no infinite scroll, no backend, no API keys. A single screen of data under a few KB works on slow connections and old devices.

## Core experience

The user sees a 40-column × 24-row character grid styled with the eight-colour teletext palette. Three-digit page numbers navigate between pages. A live clock ticks in the header. Fastext colour keys on the bottom row provide quick links. A HOLD key freezes sub-page rotation. A REVEAL key uncovers concealed text.

## Pages shipped

| Page | Content |
|------|---------|
| 100  | Index |
| 101  | About / how to use |
| 110  | What is this screen? Static explainer page: what the board shows, the site address, how to change page, a pointer to page 777. First after 100 in the kiosk rotation |
| 200  | World weather — ~10 cities (Open-Meteo, keyless) |
| 300  | World earthquakes last 24 h, M 4.5+ (USGS GeoJSON), sub-pages |
| 400  | Currency rates vs USD and EUR (Frankfurter API / ECB data) |
| 500  | ISS current position on a block-graphics world map |
| 600  | Air quality in ten cities (Open-Meteo air quality), made with the `page-maker` agent |
| 610  | Daejeon today: forecast + air quality + 24-hour mosaic chart (two endpoints), made with `page-maker` |
| 620  | DAEJEON AUCTION: settled auction prices of the Daejeon Noeun wholesale produce market (one row per item: average KRW/kg, change, tonnes; all items in sub-pages of 16). Fetched by CI with a secret key into `data/auction/latest.json`, which the page reads; the day is named and is never today |
| 621  | AUCTION MOVERS: the five largest rises and falls in average price (items with 1,000 kg or more on both days) with a mosaic bar |
| 900  | Meta — the page's own source definition rendered on-screen |
| 910  | Kiosk log — run counters of `?kiosk=1` (visible time, page turns, fetches and failures, bytes, reloads, pauses), never in the kiosk rotation |
| 920  | Build status: the agent's own checks (validator, tests, last hook and file, session counters, last 6 results), read from `data/build-status.json` and re-read every 3 s; never in the kiosk rotation. On the public site it is the state at the last commit; it changes live only when served from a working tree where the hooks run |
| 777  | The Lost Broadcast — a hidden dead channel (animated static) that the visitor restores into a live "last bulletin" built from all four sources |
| 778  | Reset signal — clears Lost Broadcast progress so it can be replayed |

## The Lost Broadcast

A hidden second mode that fits the Resurrection theme: the visitor personally resurrects a broadcast. Pages 200, 300, 400 and 500 each hide one concealed fragment, uncovered with REVEAL. Collecting all four gives the restore code, typed on page 777. The static clears and 777 becomes a live bulletin. Progress lives in `localStorage` (`ttl.lost.v1`). Page 100 carries one dim line, "P777 ......... NO SIGNAL".

- The code and fragments are defined only in `engine/lost.js`; `tools/validate-pages.mjs` fails if any page disagrees.
- No new network calls before the game is solved; afterwards it reuses the existing source adapters and cache.
- Pages 777 and 778 are still exactly 40 × 24 and use only the eight-colour palette. 778 is static and carries no data source.

## Kiosk mode, snapshots and new pages

- **Kiosk mode** (`?kiosk=1`): the remote is hidden and the picture rotates through the `kiosk` list of `pages/100.json` every 20 s. A caption strip under the picture (system font, 28 px, outside the grid; default English text, replaceable with `?caption=<text>`, plain text, 120 characters) and a "next: 300 EARTHQUAKES in 12 s" countdown explain the screen to a passer-by. A run log (counters in `localStorage`, shown on page 910) says how long the display ran and what it fetched. Times on page 910 are local, with the zone offset.
- **Snapshots:** the fallback order is live, then the cached copy, then a bundled snapshot (always with a `SNAPSHOT` marker row), then the DATA ERROR page.
- **New pages:** anyone can add a page from one to three keyless public APIs with the `page-maker` agent or by hand (the `add-teletext-page` skill). Page numbers 600-799 except 777 and 778, grouped by topic in steps of 10.
- **Data attribution:** the README section "Data sources and licences" names each provider, its URL and its licence or attribution terms. A new data page adds its provider there.
- **Keyed sources:** a source that needs a key is fetched by a scheduled GitHub Actions job (`tools/fetch-auction.mjs`, secret `DATA_GO_KR_API_KEY`) into a static file under `data/<name>/`, aggregates only. The browser never holds a key (pages 620 and 621).
- **Counts** (pages, tests, requirements, tasks, hooks, agents) come from `node tools/count-facts.mjs`; the README "Facts" table must equal its output.

## Non-negotiable rules

- Every page is exactly **40 columns × 24 rows**. No exceptions.
- Every data page displays its data source URL and the fetch timestamp.
- Every data page has a clear in-grid error state; a blank page is never acceptable.
- The last good payload is cached in `localStorage` so the page degrades gracefully offline.

## Audience

Anyone who wants a glanceable live dashboard without consenting to a tracking ecosystem. Also: retro enthusiasts, hackathon judges, developers who want to publish a new page from an open dataset.

## Hackathon category

Kiroween 2026 — **Resurrection**: bring a dead technology back to life to solve a modern problem.
