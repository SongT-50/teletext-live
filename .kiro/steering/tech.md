# Tech constraints

## Stack

- **Plain HTML + CSS + vanilla JS ES modules.** No build step, no framework, no bundler, no transpiler.
- **Static site only.** Runs from GitHub Pages and from any local static-file server (`npx serve`, Python `http.server`, etc.).
- **No backend, no proxy, no API keys.** Every API call is made browser-side to a keyless, CORS-enabled public endpoint.
- **The site is dependency-free.** `index.html`, `engine/`, `sources/` and `pages/` use no packages. Dev-only tooling under `tools/` (validator, hook scripts, MCP server) may use Node built-ins and nothing else: no npm install, no SDK. The site never loads anything from `tools/`.

## Rendering

- The grid is a CSS Grid or a `<pre>`-backed layout — exactly 40 columns × 24 rows of monospace characters.
- Font: **a self-hosted font file is allowed.** The site ships Bedstead 3.261 by Ben Harris (CC0-1.0, https://bjh21.me.uk/bedstead/) in `fonts/`: `bedstead.woff2` (a one-off fontTools repack, loaded first) and `bedstead.otf`, with `fonts/LICENSE-bedstead.txt`. One `@font-face`, weight 400, `font-display: block`, preloaded. The site loads no third-party font and no font from another origin. System monospace fonts are only the fallback. No licensed (non-free) font files are shipped.
- Colour palette: the eight classic teletext colours — black, red, green, yellow, blue, magenta, cyan, white — applied via CSS custom properties.
- Double-height text rows: implemented with CSS `transform: scaleY(2)` or equivalent; the row still occupies its grid slot.
- Flashing text: CSS `animation` keyframe toggling visibility.
- **Header clock.** The page files keep `01Dec 00:00:00` in row 0 as source text. `renderPage` writes the current local date and time into columns 26 to 39 of row 0 on every render (`engine/header-time.js`, REQ-222), so the first frame is right; `engine/clock.js` keeps the seconds running. The MCP tool `render_page` keeps the fixed placeholder so its output is the same on every call.
- **Times on the grid.** A fetch or settlement time is drawn in the viewer's local time as `Fetched: 03Dec 17:26 +09:00` (`engine/local-time.js`, REQ-247); the stored and cached value stays ISO, page 900 shows the ISO value of the last fetch, and the snapshot marker names the local date.
- Block (mosaic) graphics: 2 × 3 sextant characters (U+1FB00–U+1FB3B plus U+0020, U+258C, U+2590, U+2588) built with `engine/mosaic.js`; other Unicode block elements are allowed. Strings are split by code point, so every mosaic character is one of the 40 cells.

## Data layer

- Each named data source lives in `/sources/<name>.js` — an ES module exporting a single async `fetch()` function.
- A source adapter imports nothing, except pure, DOM-free helpers from this explicit list: `engine/mosaic.js` (as `../engine/mosaic.js`). A test scans `sources/*.js` and fails on any other import.
- One page may combine up to three endpoints through one adapter module. Every endpoint has its own `AbortSignal.timeout` (8 s or less) and its own fallback: live data, then the adapter's last good copy of that endpoint in `localStorage` (`ttl.ep.<source>.<endpoint>`), then per-field fallback text. When every endpoint fails, the adapter returns `error` and the engine's whole-page cache applies.
- Generated pages use a free number from 600 to 799 except 777 and 778, grouped by topic in steps of 10. A page may be added to the `kiosk` array of `pages/100.json` when its request asks for it.
- Pages are declared in `/pages/<number>.json`. The engine reads the JSON, resolves data bindings, and renders.
- `localStorage` caches the last successful API payload per source key with a timestamp.
- Fetch errors surface as an in-grid error row; cached data is used if available.
- **Fallback order: live result, then the page cache, then the bundled snapshot, then the DATA ERROR page.** A snapshot (`data/snapshots/<source>.json`, recorded by `tools/refresh-snapshots.mjs`) is shown only when the live source fails and no cached copy exists. It always carries the marker row `SNAPSHOT <DDMon> - LIVE SOURCE UNAVAILABLE` on row 23, its `Fetched:` line shows the snapshot date, and it is never written to the page cache.
- **Kiosk run log.** While `?kiosk=1` runs, the engine keeps counters in one `localStorage` key, `ttl.kiosklog.v1` (`engine/kiosk-log.js`), shown on page 910. Page 910 is never in the kiosk rotation. Page 910 shows times in the viewer's local time with the zone offset, and splits the byte breakdown over two rows so no row passes column 40.
- **Build status (page 920).** The three CLI hook scripts write `data/build-status.json` (`tools/hooks/status.mjs`, Node built-ins only, clock and file system injected in tests, write errors swallowed). The page fetches it same-origin with `cache: 'no-store'` every 3 s through a page-scoped timer. The file is committed, so the public site shows the state at the last commit; this is stated on the page.
- **Try it without Kiro.** `node tools/mcp/try.mjs <page>` starts the `teletext-screen` MCP server and prints what `render_page` returns (`--verbose`, `--fetch`, `--tz +hh:mm`). The tool draws the Fetched row with `formatLocalTime` of `engine/local-time.js`, the site's own formatter, in the offset +00:00 unless `tz` is passed (REQ-254).
- **Keyed sources (pages 620 and 621).** A source that needs a secret key is not called from the browser. `tools/fetch-auction.mjs` (Node built-ins, key from `DATA_GO_KR_API_KEY` only, redacted from errors) calls the Korea Public Data Portal for the Daejeon Noeun market, keeps produce rows, adds them up per item (volume-weighted average KRW/kg, high, low, kg, amount, change against the previous settled day) and writes `data/auction/latest.json`. Only the rows of the two produce auction houses are kept (PRODUCE_HOUSES, house codes 25000301 and 25000302, one constant; every other house, seafood included, is ignored). The settled date is the newest date on which both have rows; the file is never described as today's auction. `.github/workflows/auction.yml` (cron `0 22 * * *`, `0 3 * * *`, `0 9 * * *`, plus `workflow_dispatch` (with an optional input `date`: a verification run that prints the `--date` table of that day to the log and the job summary and does not write or commit), `contents: write`, Node 22, checkout and setup-node at v4 only) runs it and commits the file when it changed; a missing secret fails the job before the tool runs; a guard step (`git status --porcelain`) fails the job when anything but `data/auction/latest.json` changed, and the commit step adds that one file with the message `Auction prices: settled day update (bot)` (REQ-256). The adapter `sources/auction.js` reads the file same-origin and shows `NO SETTLED DATA YET` while there is none. Exit codes of the tool: 0 written or unchanged, 2 no settled date (file kept), 3 API or key error.
- **Caption strip (kiosk mode).** A caption under the picture, above the credit line, outside the grid, in the system UI font (28 px, so any script works, Korean included). Default English text, or `?caption=<text>`: URL-decoded, plain text via `textContent`, control and bidi characters removed, 120 code points at most (`engine/caption.js`). A `next: <NNN> <TITLE> in <S> s` countdown next to it updates once per second without animation.
- **Credit line.** Each page with a live source (and 777) has a `credit` array in its JSON (`name`, `url`, optional `licence` and `licenceUrl`, https only). `engine/credit.js` renders it as a footer under the picture, with real links. A licence is shown only where the terms were read (README "Data sources and licences").
- **CI.** `.github/workflows/test.yml` runs `node tools/validate-pages.mjs` and `node --test "test/*.test.js" test/grid-invariant.js` on push and pull_request, on ubuntu-latest and windows-latest, Node 22, with `actions/checkout@v4` and `actions/setup-node@v4` only. No test needs the network. Its first run, on commit 1837e66, passed on both systems.
- **Kiro agents.** `teletext-dev` (general work) and `page-maker` (one page from one to three keyless APIs, through the `teletext-screen` MCP server). The Agent Skill `.kiro/skills/add-teletext-page/SKILL.md` carries the same rules for hand work.

## APIs used (all keyless, CORS-enabled)

| Source | Endpoint |
|--------|----------|
| Weather | `https://api.open-meteo.com/v1/forecast` |
| Earthquakes | `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson` |
| Currency | `https://api.frankfurter.dev/v1/latest` (note: `api.frankfurter.app` 301-redirects and breaks CORS) |
| ISS position | `https://api.wheretheiss.at/v1/satellites/25544` |
| Air quality (page 600, 610) | `https://air-quality-api.open-meteo.com/v1/air-quality` |
| Forecast for Daejeon (page 610) | `https://api.open-meteo.com/v1/forecast` (second endpoint of the same adapter) |
| Auction prices (pages 620, 621) | `https://apis.data.go.kr/B552845/katSale/trades`, **called by CI with a key, not by the browser**; the browser reads `data/auction/latest.json` |

Each provider's licence or attribution terms are in the README section "Data sources and licences". A new data page adds its provider there; a term that was not checked is written as "not verified".

## Browser targets

Modern evergreen browsers and reasonably recent mobile Safari. No IE. Graceful degradation on older engines is preferred but not required.

## Testing

- Property-based tests (fast-check or manual generators) enforce the 40 × 24 invariant on every rendered page.
- Unit tests cover each data-source adapter and the page-renderer's row-padding / truncation logic.
- Tests run with the zero-config Node harness. The one test command, used everywhere, is `node --test "test/*.test.js" test/grid-invariant.js` (Node 21 or newer expands the glob, so new test files need no edit). Run `node tools/validate-pages.mjs` with it.
- MCP servers in this repo (`tools/mcp/`) speak JSON-RPC 2.0 over stdio with no dependencies, are read-only, and are registered in `.kiro/settings/mcp.json`. They are tested over a real stdio connection (`test/mcp.test.js`); network probes in tests use a local HTTP server, never the internet.
- No test framework install required beyond what ships with the runtime.
- **Line endings.** `.gitattributes` forces LF for text files on every platform and marks fonts and images binary. Tests compare file contents, so a checkout with CRLF (Git for Windows with `core.autocrlf=true`) would fail them. Verify a change to this with a fresh `git clone . <temp folder>` and the full test command there.
- **Counts.** `node tools/count-facts.mjs` prints the countable facts as JSON (`--no-tests` skips the test run). The README "Facts" table must equal it; `test/consistency.test.js` checks, and runs the suite once inside the test (the child run sets `TTL_COUNT_FACTS=1` and skips that check).
- **Hooks and what they see.** The Kiro CLI `PostToolUse` hook (matcher `write`) runs the validator or the tests only for files written with the agent's write tools. Files created through shell commands are not seen and leave no line in `.kiro/hooks/FIRINGS.log`. The `Stop` hook (validator plus full tests at the end of every turn) is the safety net. The three IDE hooks in `.kiro/hooks/*.json` are registered and enabled in the IDE (2026-12-03, matchers accept `/` and `\`); `validate-pages` fired once in the IDE on 2026-12-03; the other two have not been fired there (`docs/kiro-sessions/IDE.md`).
