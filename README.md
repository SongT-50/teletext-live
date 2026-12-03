# Teletext Live

[![test](https://github.com/SongT-50/teletext-live/actions/workflows/test.yml/badge.svg)](https://github.com/SongT-50/teletext-live/actions/workflows/test.yml)

Teletext Live resurrects 1980s broadcast teletext as a live public-data board for the web. A 40-column × 24-row character grid styled with the eight-colour teletext palette displays real-time weather, world earthquakes of magnitude 4.5 and above (last 24 hours), currency rates, and ISS position — all from keyless, CORS-enabled public APIs, with no backend, no build step, and no tracking.

**77 requirements are defined** in the two original specs (44 in `.kiro/specs/teletext-live`, 33 in `.kiro/specs/lost-broadcast`), 61 more in `.kiro/specs/page-from-api` (REQ-102 to REQ-129, REQ-153 to REQ-160, REQ-161 to REQ-165 and REQ-229 to REQ-248) and 95 in `.kiro/specs/authentic-display` (REQ-130 to REQ-152, REQ-166 to REQ-228 and REQ-249 to REQ-257): 233 in total. The REQ numbering has gaps, so the highest number (REQ-257) is not the count. All counts in this README come from `node tools/count-facts.mjs`; see "Facts" below.

## Try it in 60 seconds

```bash
git clone https://github.com/SongT-50/teletext-live && cd teletext-live
node tools/mcp/try.mjs 610 --fetch
kiro-cli chat --v3 --agent page-maker --no-interactive --require-mcp-startup --trust-all-tools "Add a page from https://api.example.org/v1/thing showing the current value"
```

The second command needs Node 21 or newer, no install and no Kiro, and with `--fetch` it needs the network. It calls the live adapter of page 610 and draws rows 0 to 23 of the picture the way the browser does. Rows 1 to 23 are the same grid the browser draws from the same live source. What differs: the header clock (row 0) is a fixed placeholder in the tool, the browser shows the real time; values move when the source updates, and the two fetches are seconds apart; the browser may show its cached copy; and the Fetched row uses the browser's formatter (`engine/local-time.js`, the same function) with the UTC offset +00:00, because the tool has no browser zone. Add `--tz +09:00` (any `+hh:mm`, `-hh:mm` or `Z`) to see the offset your browser uses. Without `--fetch` the tool draws the bundled snapshot of the source and says so in one line above the picture; that picture is for checking the layout and is not meant to be compared with the live page (`--raw` shows the empty placeholder picture, `--verbose` prints the JSON-RPC request it sends). The third command needs Kiro CLI. The whole screen is 960 characters (40 x 24), so the agent reads the same grid a person sees, and a test pins every cell of the offline picture (`test/try.test.js`, `test/mcp.test.js`).

## After the submission deadline

The hackathon rules say the project must not change after the submission deadline, 2026-12-04 14:00 PT. From then on the code is frozen at the tag `kiroween-2026-submission`. The tag is created by the person who submits; it does not exist yet at the time of writing, and no commit of this repository creates it. A bot commit on the default branch is still a change, and the bot's pushes do not run the test workflow. So at the deadline the person who submits switches the scheduled auction refresh off (the workflow `.github/workflows/auction.yml` is disabled in the repository's Actions settings), and the repository does not change during judging: no code, no pages, no data file. Pages 620 and 621 then keep showing the last settled day that was fetched before the deadline, with its date on the page. Until the switch-off, the only commits are the bot's refresh of `data/auction/latest.json` (see "Sources that need a key"), each with the fixed commit message `Auction prices: settled day update (bot)`. The guard stays in the workflow: before it commits, a guard step runs `git status --porcelain` and fails the job, committing nothing, when anything other than a changed `data/auction/latest.json` differs in the working tree; the commit step then adds that one file only. `test/consistency-round2.test.js` runs the guard in a scratch repository.

## Facts

Counted from the repo by `node tools/count-facts.mjs` (JSON; `--no-tests` skips the test run). `test/consistency.test.js` fails if a number in this table differs from the script. For the write-up and the video, quote the script, not this table.

| Fact | Value |
|------|-------|
| Specs | 4 |
| Requirements defined | 233 |
| Tasks defined | 230 |
| Tasks ticked | 230 |
| Tests (full `node --test` run) | 796 |
| Pages | 16 |
| Index slots used | 14 |
| Index slots in total | 16 |
| Kiro IDE hooks (registered, enabled) | 3 |
| Kiro CLI agent hooks | 3 |
| Agents | 2 |
| MCP tools | 4 |
| Skills | 1 |

The `FIRINGS.log` numbers and the commit count change with every session, so they are not in the table; the script prints them. Under `firings` it prints the total number of lines and, of those, `sessionStarts`, `writeChecks` (write-hook lines that really ran the validator or the tests), `writeSkipped` (write-hook lines skipped because the file is outside `pages/`, `engine/`, `sources/` and `test/`), `stopRuns` (end-of-turn runs), `failingChecks` (lines with a non-zero exit) and `other`. The parts add up to the total. A skipped line is not a check: only `writeChecks` and `stopRuns` ran one, and most `failingChecks` are write checks that ran while a multi-file change was half written.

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

For an unattended public display, open `index.html?kiosk=1` (for example `http://localhost:8080/?kiosk=1#100`). The remote is hidden and the picture fills the screen. The set goes to the next page every 20 s, through the list in the `kiosk` array of `pages/100.json` (100, 110, 200, 300, 400, 500, 600, 610, 620, 621; add new pages there, or ask `page-maker` to append them). Any key or tap pauses the rotation for 60 s. Press `f` for fullscreen, but for a display that runs for days use the browser's own fullscreen instead: `F11` on Windows and Linux, `Ctrl+Cmd+F` on macOS. Browsers allow a page to enter fullscreen only after a user gesture (a key press or a click), so the `f` key works once per page load and the page is no longer fullscreen after a reload. The browser's own fullscreen is a window state, not a request from the page, and it survives reloads. Pages 101 and 110 say so. `F5` or `Ctrl+R` reloads the page as in any browser; the board keeps no key for them. What people at the one real screen found, and what was changed because of it, is in [docs/TRIAL.md](docs/TRIAL.md).

**The screen explains itself.** A passer-by should not need someone to explain it, so kiosk mode adds three things (`engine/caption.js`, page 110):

- **Caption strip** under the picture and above the credit line, outside the 40 × 24 grid, in the system UI font (28 px, white on black) so it can be in any language, Korean included, which the teletext typeface cannot draw. The picture scales to the height that remains. The default text is `Live public data, 1980s teletext style - pages turn by themselves - no login, no ads, no tracking`. Replace it with `?caption=<text>` (only together with `?kiosk=1`): the value is URL-decoded, shown as plain text only (set with `textContent`, so markup is not interpreted), control characters and bidirectional override characters are removed, whitespace runs become one space, and it is cut at 120 characters (code points, so a Korean character counts as one). An empty or missing value gives the default text.
- **Page 110, WHAT IS THIS SCREEN?** A static page, listed in the index and first after 100 in the rotation: what the screen shows, where the data comes from, no login, ads or tracking, the site address in large letters, "type three digits to change page", and a line about the dead channel (page 777).
- **Countdown** in the caption strip: `next: 300 WORLD EARTHQUAKES in 12 s`. It reads the same deadline as the rotation, updates once per second and has no animation, so `prefers-reduced-motion` needs no special case. The page titles come from the page JSON files the site already serves.

Example with a Korean caption (percent-encoded, as you would type it into the address bar):

```
https://songt-50.github.io/teletext-live/?kiosk=1&caption=%EC%8B%A4%EC%8B%9C%EA%B0%84%20%EA%B3%B5%EA%B3%B5%20%EB%8D%B0%EC%9D%B4%ED%84%B0%20-%20%ED%8E%98%EC%9D%B4%EC%A7%80%EB%8A%94%20%EC%A0%80%EC%A0%88%EB%A1%9C%20%EB%84%98%EC%96%B4%EA%B0%91%EB%8B%88%EB%8B%A4%20-%20%EB%A1%9C%EA%B7%B8%EC%9D%B8%2C%20%EA%B4%91%EA%B3%A0%2C%20%EC%B6%94%EC%A0%81%20%EC%97%86%EC%9D%8C
```

Decoded, the caption reads: `실시간 공공 데이터 - 페이지는 저절로 넘어갑니다 - 로그인, 광고, 추적 없음`

While kiosk mode runs, the engine keeps a run log in `localStorage` under `ttl.kiosklog.v1`: first start, time the tab was visible and running (a 5 s heartbeat and the Page Visibility API, so sleep or a closed lid is not counted), page turns, fetch attempts and failures per source, last failure and reason, the size of the site's own files, the size of the API bodies, requests whose size the browser withholds (counted as "unmeasured", not as 0 bytes), reloads and rotation pauses. Page 910 (KIOSK LOG, not in the rotation) shows it in large type, with times in your local time and the zone offset (for example `since 03Dec 18:14 +09:00`), and says what is and is not measured. Press `x` twice within 5 s on page 910 to reset the log. Use one kiosk tab per browser profile. Pure logic: `engine/kiosk-log.js`; view glue: `engine/kiosk-log-view.js`.

**What the kB figure covers (page 910).** The figure labelled "SITE FILES" is the site's own files: the page, the scripts, the font and the page JSON, as the browser reports their transfer size. API response sizes are not included. The public APIs send no `Timing-Allow-Origin` header, so the browser reports their transfers as 0 bytes; the log counts those requests as unmeasured (`API hidden` on page 910) and never adds them as 0. As a separate figure, page 910 shows `API BODIES`: each adapter reads its response as text, and the byte length of that text (UTF-8, uncompressed, before parsing) is added up in script. That is "API bodies (uncompressed, measured in script)": it is not the number of bytes on the wire (which are compressed), it counts live responses only, and it is never part of the site-files figure.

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
- The index (page 100) is a two-column list in rows 8 to 15: 16 slots, 14 used. The agent fills the first empty slot. A full index, a fourth endpoint or a page that needs a key makes the agent refuse; refusals are logged in `docs/kiro-sessions/LOG.md`.

It refuses an API that needs a key or lacks CORS (a keyed source is only built through a pre-fetched static file, see "Sources that need a key"; the agent never puts a key into the browser), and never touches the Lost Broadcast. Full walk-through, and the record of what each run did: [`docs/kiro-sessions/README.md`](docs/kiro-sessions/README.md), `docs/kiro-sessions/LOG.md` and `.kiro/hooks/FIRINGS.log`. Pages 600 (AIR QUALITY) and 610 (DAEJEON TODAY, two endpoints) were added with it; the five-line record of each run, and of the one refusal, is in `docs/kiro-sessions/LOG.md`. The machinery is built and tested without calling a model (spec: `.kiro/specs/page-from-api/`).

MCP server `teletext-screen` (`tools/mcp/teletext-screen.mjs`, Node built-ins only, registered in `.kiro/settings/mcp.json`). All tools are read-only. The agent reads the rendered 40 x 24 grid as text, plus a colour map. It cannot see anything that exists only in the browser: the CRT overlay, the bezel, font rendering, or anything clipped outside the grid. Row 0 of the tool's output carries a fixed placeholder clock `01Dec 00:00:00` so that every call returns the same 960 characters; the browser draws the real date and time there from the first frame. `node tools/mcp/try.mjs <page>` makes the same `render_page` call from a terminal.

| Tool | What it returns |
|------|-----------------|
| `list_pages` | Page number, title, source name and view of every page |
| `render_page {page, reveal?, bindings?, fetch?, tz?, subpage?}` | The page as the real renderer draws it: 24 lines of 40 characters, plus a colour map |
| `validate_page {page}` | The findings of `tools/validate-pages.mjs` for one page |
| `probe_api {url}` | Status, CORS header, content type, JSON shape and a verdict on browser use without a key (8 s timeout, 200 kB cap) |

## Use it in your own Kiro

`powers/teletext-page-author/` packages what this repo already has as a Kiro Power (Agent Plugins format, see kiro.dev/docs/powers/create): the `add-teletext-page` skill, the `teletext-screen` MCP server registration and the three steering files. The skill and the steering files are byte-for-byte copies of `.kiro/skills/` and `.kiro/steering/`; `test/power-audit.test.js` fails if a copy differs.

```bash
git clone https://github.com/SongT-50/teletext-live && cd teletext-live
kiro-cli powers install ./powers/teletext-page-author     # documented: install <NAME_OR_PATH>
kiro-cli powers uninstall teletext-page-author            # to remove it again
```

Start Kiro in that clone: the power's MCP server runs `tools/mcp/teletext-screen.mjs` of the folder you are in. Then ask for a page, for example "add a teletext page for <API URL>". In the IDE the same folder can be added with Powers panel, Add Custom Power, Import power from a folder. The install command was run on the author's machine (output in `docs/kiro-sessions/LOG.md`); that Kiro then activating the power from a keyword in a new chat was not tested.

## Pages

| Page | Content | Source |
|------|---------|--------|
| 100 | Index | Static |
| 101 | About / how to use | Static |
| 110 | WHAT IS THIS SCREEN?: what the board shows, the site address, how to change page, and a pointer to page 777 | Static |
| 200 | World weather — 10 cities | [Open-Meteo](https://open-meteo.com/) |
| 300 | World earthquakes M4.5+, last 24 h | [USGS GeoJSON](https://earthquake.usgs.gov/) |
| 400 | Currency rates vs USD & EUR | [Frankfurter / ECB](https://www.frankfurter.dev/) |
| 500 | ISS current position on an 80 × 36 pixel mosaic world map | [Where The ISS At](https://wheretheiss.at/) |
| 600 | Air quality in 10 cities (European AQI, PM2.5, PM10) | [Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api) |
| 610 | Daejeon today: weather now, high/low, rain chance, sunrise/sunset, air quality band and a 24-hour temperature mosaic chart | [Open-Meteo Forecast](https://open-meteo.com/en/docs) + [Air Quality](https://open-meteo.com/en/docs/air-quality-api) |
| 620 | DAEJEON AUCTION: settled auction prices of the Daejeon Noeun wholesale produce market, one row per item (average KRW/kg, change against the previous settled day, volume in tonnes), all items in sub-pages of 16 | [Korea Public Data Portal](https://www.data.go.kr/) (aT settlement data), fetched by CI into `data/auction/latest.json` |
| 621 | AUCTION MOVERS: the five largest rises and falls in average price (items with 1,000 kg or more on both days), with a mosaic bar | same file |
| 900 | Meta — JSON source of last page | Engine |
| 910 | KIOSK LOG: run counters of the kiosk (visible time, page turns, fetches and failures, bytes, reloads, pauses) | Engine, `localStorage` |
| 920 | BUILD STATUS: the agent's own checks (validator, tests, last hook and file, session counters, last 6 results). Reads `data/build-status.json`, re-read every 3 s. On the public site that file is the state at the last commit; it changes live only when the site is served from a working tree where the hooks run | Engine, `data/build-status.json` |
| 777 | The Lost Broadcast — a dead channel. Find the four fragments with REVEAL to bring it back | All four sources, once restored |
| 778 | Reset signal — clears Lost Broadcast progress so you can replay it | Static |

## When an API is down: bundled snapshots

Each page prefers live data, then the copy in `localStorage` from the last good visit, then a bundled snapshot in `data/snapshots/<source>.json`, then the DATA ERROR page. A snapshot appears only when the live source fails and no cached copy exists (a first visit, a cleared profile). It is never shown as live: row 23 turns into a yellow `SNAPSHOT <DDMon> - LIVE SOURCE UNAVAILABLE` row, and the `Fetched:` line shows the date of the recording. Pages retry the live source at their normal refresh interval and drop the marker on the first success. Re-record with `node tools/refresh-snapshots.mjs` (live, all six adapters) or `node tools/refresh-snapshots.mjs --fixtures airquality daejeon` (from `test/fixtures/`, dated by the data inside the sample). The snapshots in this repo: weather, earthquakes, currency and iss recorded live on 2026-12-03; airquality and daejeon recorded from the fixtures (observation times 2026-12-03 00:00Z and 03:00Z).

## Data sources and licences

Every page fetches from the browser, with no key and no proxy. The terms below were read on the providers' own pages on 2026-12-03. Where a page could not be read, or states nothing, the entry says "not verified"; nothing here is a guess.

| Provider | Pages | API URL used | Licence and attribution | Terms page read |
|----------|-------|--------------|-------------------------|-----------------|
| [Open-Meteo](https://open-meteo.com/) forecast | 200, 610 | `https://api.open-meteo.com/v1/forecast` | API data are CC BY 4.0. Credit Open-Meteo, link to the licence, say if changes were made, and **include a link to Open-Meteo next to any place the data are displayed** (their example: `Weather data by Open-Meteo.com`). The free API is for non-commercial use only (under 10,000 calls a day, 5,000 an hour, 600 a minute) | <https://open-meteo.com/en/licence>, <https://open-meteo.com/en/terms> |
| [Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) air quality | 600, 610 | `https://air-quality-api.open-meteo.com/v1/air-quality` | Same CC BY 4.0 licence and non-commercial free tier. The licence page lists air quality forecasts from Copernicus Climate Change Service among the underlying data | same two pages |
| [USGS Earthquake Hazards Program](https://earthquake.usgs.gov/) | 300 | `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson` | Public domain for what USGS produces. The USGS copyrights page says: "USGS-authored or produced data and information are considered to be in the U.S. Public Domain." It adds that not every photograph or graphic on USGS sites is, and asks for credit: "When using information from USGS information products, publications, or websites, we ask that proper credit be given", with the example "Credit: U.S. Geological Survey Department of the Interior/USGS". The feed documentation pages (<https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php>, <https://earthquake.usgs.gov/data/comcat/>) state no separate term. Whether every event in the feed was authored by USGS (it also carries events from contributing networks) is **not verified** | <https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits> |
| [Frankfurter](https://frankfurter.dev/) | 400 | `https://api.frankfurter.dev/v1/latest` | No key. The FAQ says the API is free, including for commercial use, and that caching is encouraged. The same site says v1 "is deprecated in favor of v2, but will continue to work". Its v1 page does not name the data source, so that the rates are ECB reference rates is **not verified**. If they are, the ECB allows free use of its published information if it is reproduced accurately and the ECB is cited as the source (<https://www.ecb.europa.eu/services/disclaimer/html/index.en.html>) | <https://frankfurter.dev/>, <https://frankfurter.dev/v1> |
| [Where The ISS At](https://wheretheiss.at/) | 500 | `https://api.wheretheiss.at/v1/satellites/25544` | No key. The developer page asks for no more than about one request a second. **Not verified:** the licence and attribution terms. Read on 2026-12-03: the developer page (no licence or attribution term on it), the home page and <https://wheretheiss.at/w/about> (both show only "© 2013 Linzig, LLC", which is a copyright notice, not a licence). Tried and not found: <https://wheretheiss.at/terms> and <https://wheretheiss.at/w/terms> returned no page | <https://wheretheiss.at/w/developer>, <https://wheretheiss.at/w/about> |
| [Korea Public Data Portal](https://www.data.go.kr/) (aT wholesale market settlement API) | 620, 621 | `https://apis.data.go.kr/B552845/katSale/trades` (called by the `auction` workflow with a secret key, never by the browser; the site reads `data/auction/latest.json`) | The dataset page of this API ("전국 공영도매시장 정산정보", service path `B552845/katSale`, provider 한국농수산식품유통공사) has the field "이용허락범위 제한 없음", that is, scope of use: no restriction, and "비용부과유무 무료" (free of charge). The portal's policy page (<https://www.data.go.kr/ugs/selectPortalPolicyView.do>) explains the KOGL (공공누리) types 0 to 4 that a provider attaches to datasets that contain works; this dataset page shows none. No attribution is demanded on the page; the credit line names the provider anyway. The use guide page (<https://www.data.go.kr/ugs/selectPublicDataUseGuideView.do>) has dispute-mediation text and no licence text. Read 2026-12-03 | <https://www.data.go.kr/data/15141809/openapi.do>, <https://www.data.go.kr/ugs/selectPortalPolicyView.do> |

Credit line: a footer under the picture, outside the 40 x 24 grid, names the provider of the page on screen with a real link and, where the terms were read, the licence (`Data: Open-Meteo (CC BY 4.0)`). It is driven by the `credit` field of the page JSON (REQ-195, REQ-196), which the validator requires on every live page. That meets Open-Meteo's request for a link next to the data. Frankfurter and Where The ISS At show a link without a licence, because their terms are "not verified" above. USGS and Korea Public Data Portal: their terms were read in the consistency round 2 (above), and the credit lines of pages 300, 620 and 621 were left as they were, a link without licence text, because neither page asks for a licence mark on screen (USGS asks for credit, which the footer gives by name and link). Page 777 (the restored bulletin) reuses the same four sources, shows all four credits once the signal is restored, and carries the same terms.

## Sources that need a key

The auction prices on pages 620 and 621 come from an API that needs a secret key and cannot be called from a browser. The key never reaches the browser or the repository. The workflow `.github/workflows/auction.yml` runs `node tools/fetch-auction.mjs` three times a day (about 07:00, 12:00 and 18:00 Korea time) with the repository secret `DATA_GO_KR_API_KEY`, adds the rows up to market totals per item (no auction house, no origin, no raw row) and commits `data/auction/latest.json` when it changed. The site only reads that static file, so it stays static and keyless in the browser. Until the first run there is no file and the pages say `NO SETTLED DATA YET`. The numbers are settled prices of an earlier day (the newest day on which both produce auction houses have reported; the tool keeps only the rows of the two house codes in PRODUCE_HOUSES, 25000301 and 25000302, and ignores every other house, seafood included), never today's auction; the page names the day. English names come from `data/auction/names.json` (reviewed) or a plain romanisation, marked `*`, because the teletext font has no Hangul. Scheduled workflows run only from the default branch, and GitHub pauses them after 60 days without repository activity. The schedule is switched off at the submission deadline (see "After the submission deadline"); the pages then keep the last settled day fetched before it. To check the numbers by hand: `DATA_GO_KR_API_KEY=... node tools/fetch-auction.mjs --date 2026-11-27` prints the 15 largest items of that day (item, rows, kg, KRW, KRW/kg) and writes nothing. The same check runs on GitHub: start the workflow by hand and fill in the input date; the job prints that table to its log and summary and neither writes nor commits the data file. Times on the pages are shown in the viewer's local time as Fetched: 03Dec 17:26 +09:00; page 900 shows the full ISO value.

## For judges: The Lost Broadcast

Page 777 is a hidden channel showing animated static. Each live page (200, 300, 400, 500) hides one concealed fragment. Press REVEAL (`r`) on each page to see it. Then open 777 and type the four fragment digits in order. The static clears and the page becomes a live "last bulletin" built from all four sources.

Knowing the code does not skip the hunt. While the channel is LOCKED, page 777 never captures digits. Each of the four live pages (200, 300, 400 and 500) must be shown once with REVEAL on; after that the channel is tuned and the code works.

Fastest route: type `200`, press `r` (REVEAL stays on), then type `300`, `400`, `500`, then `777`, and type the code. The code is defined in `engine/lost.js` (`FRAGMENTS`). To replay, open page 778 (or press GREEN on the restored page). Progress is stored in `localStorage` under `ttl.lost.v1`.

## Adding a new page

(Or let Kiro do it: see "Add a page with Kiro" above.)

A static page is one JSON file in `pages/`. A live page is a page JSON plus a small adapter module in `sources/`; it is never one file.

1. Write the page JSON in `pages/` following the schema in `.kiro/specs/teletext-live/design.md`.  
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
engine/             Core engine (renderer, navigator, clock, header-time, cache, main, lost, lost-view, mosaic, seek, display, kiosk, caption, kiosk-log, kiosk-log-view, build-status-view, snapshot)
data/snapshots/     Bundled last-good result per adapter, shown only with a SNAPSHOT marker row
data/auction/       latest.json (market totals per item, written by the auction workflow) and names.json (reviewed English names)
data/build-status.json  The agent hooks' latest check results; page 920 reads it
powers/             teletext-page-author: the Kiro Power (plugin.json, mcp.json, dev.kiro/, copies of the skill and steering)
pages/              One JSON file per page (a live page also needs its adapter in sources/)
sources/            One ES module per live data source (imports only engine/mosaic.js, if anything)
test/               Node --test tests (no install required); fixtures/ holds recorded API samples
tools/              mcp/teletext-screen.mjs (MCP server), mcp/try.mjs (runs its render_page call from a terminal), validate-pages.mjs (schema + 40×24 checker), count-facts.mjs (the facts of this repo as JSON), refresh-snapshots.mjs (re-record data/snapshots), fetch-auction.mjs (CI tool: portal rows to data/auction/latest.json, needs a key); hooks/ has the Kiro CLI hook scripts and status.mjs, which writes data/build-status.json
.gitattributes      LF line endings for text files on every platform; fonts and images are binary
```

## Tests

```bash
node --test "test/*.test.js" test/grid-invariant.js
node tools/validate-pages.mjs
```

GitHub Actions (`.github/workflows/test.yml`) runs the validator and this command on every push and pull request, on Ubuntu and Windows with Node 22; the badge at the top shows the result. The workflow has run: its first run, on commit `1837e66`, passed on `ubuntu-latest` and `windows-latest`. `test/ci-credit.test.js` also checks the workflow file itself.

The glob needs Node 21 or newer and picks up new test files without edits. `test/mcp.test.js` starts the MCP server and a local HTTP server; it needs no internet. `test/consistency.test.js` runs `tools/count-facts.mjs`, which runs the whole suite once more, so a full run takes about twice as long as the sum of the other files.

Line endings: `.gitattributes` makes every text file LF in the repository and in every checkout, because several tests compare file contents. On Windows with `core.autocrlf=true` a clone made before this file existed failed tests; check a change to line endings with `git clone . <temp folder>` and the test command inside the clone.

No external test framework is required — uses Node's built-in `node:test`.

## Agent Skill: add a page by hand

`.kiro/skills/add-teletext-page/SKILL.md` carries the rules `page-maker` uses (the 40 × 24 rule, the page JSON skeleton, the adapter contract, the validation commands) for any Kiro session in this repo.

## Kiro hooks

Two sets of hooks automate checks while working on this repo with Kiro.

**Kiro IDE hooks** (`.kiro/hooks/<id>.json`, trigger `PostFileSave`, action type `agent`). These three are written in the documented v1 hook format (<https://kiro.dev/docs/hooks/>) and are now **registered and enabled in the Kiro IDE (2026-12-03)** (`"enabled": true`). `validate-pages` fired once in the IDE on 2026-12-03, when the IDE agent saved `pages/101.json` and ran the validator; `run-tests-on-engine-save` and `spec-sync-on-task-change` are enabled but have not been fired in the IDE. One manual Ctrl+S in the editor did not fire `validate-pages`. The record is [`docs/kiro-sessions/IDE.md`](docs/kiro-sessions/IDE.md). Each matcher accepts `/` or `\` as the path separator, so it also matches Windows paths such as `c:\...\pages\101.json` (checked by `test/consistency.test.js`).

| Hook | Fires when | What it does |
|------|------------|--------------|
| `validate-pages` | a `pages/NNN.json` file is saved | Checks the page against the schema and the 40 × 24 invariant and fixes violations |
| `run-tests-on-engine-save` | a `.js` file under `engine/`, `sources/` or `test/` is saved | Runs the `node --test` suite and fixes failures |
| `spec-sync-on-task-change` | a `tasks.md` under `.kiro/specs/` is saved | Checks that every `[x]` task has matching code or tests and REQ cross-references, and reports drift without editing |

**Kiro CLI agent hooks** (`.kiro/agents/teletext-dev.json` and `.kiro/agents/page-maker.json`, which share the same three hooks; scripts in `tools/hooks/`, Node only, no dependencies):

| Hook | Trigger | What it does |
|------|---------|--------------|
| `session-context` | `SessionStart` | Prints the git branch, `git status --short` and the number of unchecked tasks in `.kiro/specs/*/tasks.md` |
| `check-after-write` | `PostToolUse`, matcher `write` | Only for files the agent writes with its write tools. If the written path is under `pages/`, runs `node tools/validate-pages.mjs`. If it is under `engine/`, `sources/` or `test/`, runs the node tests. A failure prints the output tail to the agent and a warning to the user. Other paths are skipped |
| `turn-summary` | `Stop` | The safety net. At the end of every turn it runs the validator and the full tests once and prints a one-line summary. It never forces another turn, so a failure is reported (and logged) but cannot block or loop |

**What the hooks do not see.** The `PostToolUse` hook fires only for files written with the agent's write tools. A file the agent creates or changes through a shell command (`echo >`, `node -e`, a script) is not seen, and `.kiro/hooks/FIRINGS.log` has no line for it. Page 600 is the example: `pages/600.json` has no `check-after-write` line. Such a file is checked only at the end of the turn, by `turn-summary`, which runs the validator and all tests over the whole repo. The honest claim is therefore: a write-tool write is checked at once; any other change is checked at the end of the turn.

Start a session with the agent:

```bash
kiro-cli chat --v3 --agent teletext-dev
```

| Agent | Purpose | Tools |
|-------|---------|-------|
| `teletext-dev` | General work on the repo | `read`, `write`, `shell` |
| `page-maker` | Add one live page from one to three public API endpoints (see "Add a page with Kiro") | `read`, `write`, `shell`, `@teletext-screen` (MCP) |

**Build status on the board (page 920).** After every run the three hook scripts also write `data/build-status.json`: time, hook, tool and file, validator result, test totals, whether the run was skipped, checks run and failing in the current session, and the last 6 results. Page 920 draws it and re-reads it every 3 s. A skipped write is not a check and is not counted. A failed write of this file never fails a hook (the error goes to stderr). The file is committed, so on the public site page 920 shows the state at the last commit; it changes live only when the site is served from a working tree where the hooks run (`node tools/serve.cjs`). Tests redirect the file with `TTL_BUILD_STATUS`.

**`.kiro/hooks/FIRINGS.log` is the real firing record.** Each CLI hook script appends one line per invocation: ISO timestamp (UTC), hook name, trigger (event, tool and path), exit code, one-line result. The agent's own claims about what ran are not evidence; this file is. Not every line is a check: lines that start with `skipped:` record a write outside `pages/`, `engine/`, `sources/` and `test/`, where the hook does nothing. `node tools/count-facts.mjs` counts the lines by class (see "Facts"). The log is tracked in the repo. The three IDE hooks are agent prompts and do not write to this log; the one IDE firing is recorded by hand in `docs/kiro-sessions/IDE.md`.
### CLI vs IDE: what I used each for

Everything was built with the Kiro CLI: non-interactive sessions, the custom agents, and command hooks with a firing log. The IDE was used once, at the end, to check that the hooks, the MCP server, the steering files and the skill load there too. It did, and it exposed a Windows path bug in a hook matcher that the CLI never exercised. See [`docs/kiro-sessions/IDE.md`](docs/kiro-sessions/IDE.md).

## Hackathon

Built for **Kiroween 2026 — Resurrection**: bringing a dead technology back to life to solve a modern problem.
