# Teletext Live

Teletext Live resurrects 1980s broadcast teletext as a live public-data board for the web. A 40-column × 24-row character grid styled with the eight-colour teletext palette displays real-time weather, earthquakes, currency rates, and ISS position — all from keyless, CORS-enabled public APIs, with no backend, no build step, and no tracking.

**77 requirements are defined** in the two original specs (44 in `.kiro/specs/teletext-live`, 33 in `.kiro/specs/lost-broadcast`), 41 more in `.kiro/specs/page-from-api` (REQ-102 to REQ-129, REQ-153 to REQ-160 and REQ-161 to REQ-165) and 39 in `.kiro/specs/authentic-display` (REQ-130 to REQ-152 and REQ-166 to REQ-181): 157 in total. The REQ numbering has gaps, so the highest number (REQ-181) is not the count.

## Running locally

```bash
# Option 1 — Node
npx serve .

# Option 2 — Python
python3 -m http.server 8080

# Option 3 — any static file server
```

Then open `http://localhost:8080` (or the port your server reports).

## The picture

The page is drawn in Bedstead 3.261, a teletext typeface by Ben Harris (CC0-1.0, self-hosted in `fonts/`, no third-party request). Pictures use the 2 × 3 "sextant" mosaic cells that teletext decoders drew: the masthead on page 100, the 80 × 36 pixel world map on page 500 and the interference on page 777 (`engine/mosaic.js`). The 40 × 24 grid fills a 4:3 picture in a TV bezel as tall as the window allows. While a page loads, the header page number rolls like a set searching for it. Flashing text blinks at the SAA5050 decoder rate (1.28 s, 75 % on).

A faint CRT look (scanlines, vignette, slight glow) is on by default. The CRT key on the remote turns it off and remembers the choice; `?crt=0` or `?crt=1` overrides it for one visit. It is always off when the system asks for more contrast.

## Kiosk mode

For an unattended public display, open `index.html?kiosk=1` (for example `http://localhost:8080/?kiosk=1#100`). The remote is hidden and the picture fills the screen. The set goes to the next page every 20 s, through the list in the `kiosk` array of `pages/100.json` (100, 200, 300, 400, 500, 600; add new pages there, or ask `page-maker` to append them). Any key or tap pauses the rotation for 60 s. Press `f` for fullscreen. `F5` or `Ctrl+R` reloads the page as in any browser; the board keeps no key for them.

While kiosk mode runs, the engine keeps a run log in `localStorage` under `ttl.kiosklog.v1`: first start, time the tab was visible and running (a 5 s heartbeat and the Page Visibility API, so sleep or a closed lid is not counted), page turns, fetch attempts and failures per source, last failure and reason, bytes transferred by class, requests whose size the browser withholds (counted as "unmeasured", not as 0 bytes), reloads and rotation pauses. Page 910 (KIOSK LOG, not in the rotation) shows it in large type and says what is and is not measured. Press `x` twice within 5 s on page 910 to reset the log. Use one kiosk tab per browser profile. Pure logic: `engine/kiosk-log.js`; view glue: `engine/kiosk-log-view.js`.

## Navigating

| Action | Keyboard | On-screen |
|--------|----------|-----------|
| Go to page | Type three digits (e.g. `2`, `0`, `0`) | Tap the keypad |
| Fastext links | `F1`–`F4` | Coloured buttons below the grid |
| Hold sub-pages | `h` | HOLD button |
| Reveal concealed text | `r` | REVEAL button |
| Reload | `F5`, `Ctrl+R` (the browser keeps them) | Browser reload |
| Reset the kiosk log | `x`, twice within 5 s, on page 910 only | — |
| Bookmark / share | — | The URL hash (`#NNN`) reflects the current page |

## Add a page with Kiro

Anyone can add a page from public, keyless, CORS-enabled JSON APIs (one endpoint, or up to three combined on one page) with one command. The `page-maker` agent probes every endpoint, writes the adapter, page, tests and docs, and checks the 40 × 24 picture through an MCP tool before it stops:

```bash
kiro-cli chat --v3 --agent page-maker --no-interactive --require-mcp-startup --trust-all-tools "Add a page from https://api.example.org/v1/thing showing the current value"
```

Rules the agent follows (spec: `.kiro/specs/page-from-api/`, "Rules round 2"):

- Up to three endpoints per page, one adapter module. Each endpoint has its own timeout and fallback (live data, then the adapter's last good copy, then fallback text), so one dead endpoint never blanks the page.
- A free page number from 600 to 799 except 777 and 778, grouped by topic in steps of 10 (610 next to 600). Existing pages are never renumbered.
- An adapter may import only `engine/mosaic.js`. A test scans `sources/*.js`.
- Add "and add it to the kiosk rotation" to the request to have the page number appended to the `kiosk` array of `pages/100.json`.
- The index (page 100) is a two-column list in rows 8 to 15: 16 slots, 10 used. The agent fills the first empty slot. A full index, a fourth endpoint or a page that needs a key makes the agent refuse; refusals are logged in `docs/kiro-sessions/LOG.md`.

It refuses an API that needs a key or lacks CORS, and never touches the Lost Broadcast. Full walk-through, and the record of what each run did: [`docs/kiro-sessions/README.md`](docs/kiro-sessions/README.md), `docs/kiro-sessions/LOG.md` and `.kiro/hooks/FIRINGS.log`. No page has been added with it yet; the machinery is built and tested (spec: `.kiro/specs/page-from-api/`).

MCP server `teletext-screen` (`tools/mcp/teletext-screen.mjs`, Node built-ins only, registered in `.kiro/settings/mcp.json`). All tools are read-only:

| Tool | What it returns |
|------|-----------------|
| `list_pages` | Page number, title, source name and view of every page |
| `render_page {page, reveal?, bindings?, fetch?, subpage?}` | The page as the real renderer draws it: 24 lines of 40 characters, plus a colour map |
| `validate_page {page}` | The findings of `tools/validate-pages.mjs` for one page |
| `probe_api {url}` | Status, CORS header, content type, JSON shape and a verdict on browser use without a key (8 s timeout, 200 kB cap) |

## Pages

| Page | Content | Source |
|------|---------|--------|
| 100 | Index | Static |
| 101 | About / how to use | Static |
| 200 | World weather — 10 cities | [Open-Meteo](https://open-meteo.com/) |
| 300 | Earthquakes M4.5+, last 24 h | [USGS GeoJSON](https://earthquake.usgs.gov/) |
| 400 | Currency rates vs USD & EUR | [Frankfurter / ECB](https://www.frankfurter.dev/) |
| 500 | ISS current position on an 80 × 36 pixel mosaic world map | [Where The ISS At](https://wheretheiss.at/) |
| 600 | Air quality in 10 cities (European AQI, PM2.5, PM10) | [Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api) |
| 610 | Daejeon today: weather now, high/low, rain chance, sunrise/sunset, air quality band and a 24-hour temperature mosaic chart | [Open-Meteo Forecast](https://open-meteo.com/en/docs) + [Air Quality](https://open-meteo.com/en/docs/air-quality-api) |
| 900 | Meta — JSON source of last page | Engine |
| 910 | KIOSK LOG: run counters of the kiosk (visible time, page turns, fetches and failures, bytes, reloads, pauses) | Engine, `localStorage` |
| 777 | The Lost Broadcast — a dead channel. Find the four fragments with REVEAL to bring it back | All four sources, once restored |
| 778 | Reset signal — clears Lost Broadcast progress so you can replay it | Static |

## When an API is down: bundled snapshots

Each page prefers live data, then the copy in `localStorage` from the last good visit, then a bundled snapshot in `data/snapshots/<source>.json`, then the DATA ERROR page. A snapshot appears only when the live source fails and no cached copy exists (a first visit, a cleared profile). It is never shown as live: row 23 turns into a yellow `SNAPSHOT <DDMon> - LIVE SOURCE UNAVAILABLE` row, and the `Fetched:` line shows the date of the recording. Pages retry the live source at their normal refresh interval and drop the marker on the first success. Re-record with `node tools/refresh-snapshots.mjs` (live, all six adapters) or `node tools/refresh-snapshots.mjs --fixtures airquality daejeon` (from `test/fixtures/`, dated by the data inside the sample). The snapshots in this repo: weather, earthquakes, currency and iss recorded live on 2026-12-03; airquality and daejeon recorded from the fixtures (observation times 2026-12-03 00:00Z and 03:00Z).

## For judges: The Lost Broadcast

Page 777 is a hidden channel showing animated static. Each live page (200, 300, 400, 500) hides one concealed fragment. Press REVEAL (`r`) on each page to see it. Then open 777 and type the four fragment digits in order. The static clears and the page becomes a live "last bulletin" built from all four sources.

Knowing the code does not skip the hunt. While the channel is LOCKED, page 777 never captures digits. Each of the four live pages (200, 300, 400 and 500) must be shown once with REVEAL on; after that the channel is tuned and the code works.

Fastest route: type `200`, press `r` (REVEAL stays on), then type `300`, `400`, `500`, then `777`, and type the code. The code is defined in `engine/lost.js` (`FRAGMENTS`). To replay, open page 778 (or press GREEN on the restored page). Progress is stored in `localStorage` under `ttl.lost.v1`.

## Adding a new page

(Or let Kiro do it: see "Add a page with Kiro" above.)

1. Drop a JSON file in `pages/` following the schema in `.kiro/specs/teletext-live/design.md`.  
   The file name must be a three-digit number matching the `"page"` field (e.g. `pages/610.json`).

2. If the page needs live data, add a source adapter in `sources/` as an ES module that exports an async `fetch()` function returning `{ bindings, fetchTime, sourceUrl }`.  
   Name it to match the `"source"` field in your page JSON (e.g. `sources/mydata.js` for `"source": "mydata"`).

3. Add the page to the index in `pages/100.json` (write ` NNN Title`, padded to 20 characters, into the first empty slot of the two-column list in rows 8 to 15; the validator checks it) and to the table above. To show it in kiosk mode, append its number to the `kiosk` array.

4. Run the validator and tests:
   ```bash
   node tools/validate-pages.mjs
   node --test "test/*.test.js" test/grid-invariant.js
   ```

## Project layout

```
index.html          Entry point
style.css           Teletext palette, @font-face, bezel, CRT overlay, grid, animations
fonts/              Bedstead 3.261 (CC0-1.0): woff2, otf and licence
engine/             Core engine (renderer, navigator, clock, cache, main, lost, lost-view, mosaic, seek, display, kiosk, kiosk-log, kiosk-log-view, snapshot)
data/snapshots/     Bundled last-good result per adapter, shown only with a SNAPSHOT marker row
pages/              One JSON file per page
sources/            One ES module per live data source (imports only engine/mosaic.js, if anything)
test/               Node --test tests (no install required); fixtures/ holds recorded API samples
tools/              mcp/teletext-screen.mjs (MCP server), validate-pages.mjs — schema + 40×24 checker, refresh-snapshots.mjs (re-record data/snapshots); hooks/ has the Kiro CLI hook scripts
```

## Tests

```bash
node --test "test/*.test.js" test/grid-invariant.js
node tools/validate-pages.mjs
```

The glob needs Node 21 or newer and picks up new test files without edits. `test/mcp.test.js` starts the MCP server and a local HTTP server; it needs no internet.

No external test framework is required — uses Node's built-in `node:test`.

## Agent Skill: add a page by hand

`.kiro/skills/add-teletext-page/SKILL.md` carries the rules `page-maker` uses (the 40 × 24 rule, the page JSON skeleton, the adapter contract, the validation commands) for any Kiro session in this repo.

## Kiro hooks

Two sets of hooks automate checks while working on this repo with Kiro.

**Kiro IDE hooks** (`.kiro/hooks/<id>.json`, trigger `PostFileSave`, action type `agent`). These three are written in the documented v1 hook format (<https://kiro.dev/docs/hooks/>) but **have not been fired**: this project was built with the Kiro CLI, not the IDE, so there is no evidence they work. Only the CLI agent hooks below have a firing record.

| Hook | Fires when | What it does |
|------|------------|--------------|
| `validate-pages` | a `pages/NNN.json` file is saved | Checks the page against the schema and the 40 × 24 invariant and fixes violations |
| `run-tests-on-engine-save` | a `.js` file under `engine/`, `sources/` or `test/` is saved | Runs the `node --test` suite and fixes failures |
| `spec-sync-on-task-change` | a `tasks.md` under `.kiro/specs/` is saved | Checks that every `[x]` task has matching code or tests and REQ cross-references, and reports drift without editing |

**Kiro CLI agent hooks** (`.kiro/agents/teletext-dev.json` and `.kiro/agents/page-maker.json`, which share the same three hooks; scripts in `tools/hooks/`, Node only, no dependencies):

| Hook | Trigger | What it does |
|------|---------|--------------|
| `session-context` | `SessionStart` | Prints the git branch, `git status --short` and the number of unchecked tasks in `.kiro/specs/*/tasks.md` |
| `check-after-write` | `PostToolUse`, matcher `write` | If the written path is under `pages/`, runs `node tools/validate-pages.mjs`. If it is under `engine/`, `sources/` or `test/`, runs the node tests. A failure prints the output tail to the agent and a warning to the user. Other paths are skipped |
| `turn-summary` | `Stop` | Runs the validator and the full tests once and prints a one-line summary. It never forces another turn, so a failure is reported but cannot cause a loop |

Start a session with the agent:

```bash
kiro-cli chat --v3 --agent teletext-dev
```

| Agent | Purpose | Tools |
|-------|---------|-------|
| `teletext-dev` | General work on the repo | `read`, `write`, `shell` |
| `page-maker` | Add one live page from one to three public API endpoints (see "Add a page with Kiro") | `read`, `write`, `shell`, `@teletext-screen` (MCP) |

**`.kiro/hooks/FIRINGS.log` is the real firing record.** Each CLI hook script appends one line per invocation: ISO timestamp (UTC), hook name, trigger (event, tool and path), exit code, one-line result. The agent's own claims about what ran are not evidence; this file is. The log is tracked in the repo. The three IDE hooks are agent prompts and do not write to this log, so there is no record of them firing.
## Hackathon

Built for **Kiroween 2026 — Resurrection**: bringing a dead technology back to life to solve a modern problem.
