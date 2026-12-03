# Tasks - Page from API

Tasks continue from `.kiro/specs/lost-broadcast/tasks.md` (last used: T-78). They are ordered by dependency. Each task references the requirement IDs it satisfies (see `requirements.md` in this folder).

**Count: this file defines 48 tasks** (T-79 to T-94, T-114 to T-120, T-121 to T-125 and T-197 to T-216; T-95 to T-113 belong to `authentic-display`). The `page-maker` agent appends its own tasks per page below the machinery tasks, using the next free T number.

---

## Phase 14 - Specification

- [x] **T-79** Write `requirements.md`, `design.md` and `tasks.md` in `.kiro/specs/page-from-api/` before any code. Check the MCP lifecycle, tools and stdio transport pages and the Kiro MCP and custom-agent docs, and record what they say. _(REQ-102 to REQ-125)_

## Phase 15 - Shared validator

- [x] **T-80** `tools/validate-pages.mjs`: export `validatePage()` and `validateLost()`, run `main()` only when invoked directly. Command-line output and exit codes unchanged. _(REQ-110)_

## Phase 16 - MCP server

- [x] **T-81** Create `tools/mcp/teletext-screen.mjs`: newline-delimited JSON-RPC 2.0 over stdio, `initialize` with version negotiation, `ping`, notifications, `tools/list`, `tools/call`, error codes, stdout only through `send()`. No dependencies. _(REQ-102, REQ-103, REQ-104, REQ-105, REQ-106)_

- [x] **T-82** Add `list_pages` and `render_page` (picture block, JSON block, colour maps, concealed cells, `bindings`, `fetch`, `reveal`, `subpage`, `__rows__` and `__mapRows__` composition). _(REQ-107, REQ-108, REQ-109)_

- [x] **T-83** Add `validate_page` using the exports from T-80. _(REQ-110)_

- [x] **T-84** Add `probe_api`: GET with 8 s timeout, 200 kB cap, CORS and content-type report, JSON shape, verdict with reasons, key-required heuristics, redirect warning. _(REQ-111, REQ-112)_

## Phase 17 - Registration and agent

- [x] **T-85** Create `.kiro/settings/mcp.json` with the `teletext-screen` server (`node`, relative path, `autoApprove` for the four read-only tools). _(REQ-113)_

- [x] **T-86** Create `.kiro/agents/page-maker.json`: tools `read`, `write`, `shell`, `@teletext-screen`; `includeMcpJson: true`; the three steering files; the three hooks copied from `teletext-dev`; the ten-step prompt. _(REQ-113, REQ-114, REQ-115, REQ-116, REQ-117, REQ-118, REQ-119)_

## Phase 18 - Tests

- [x] **T-87** Write `test/mcp.test.js`: spawn the server and cover lifecycle, framing, every tool and error path, `probe_api` against a local HTTP server, registration and agent wiring, prompt content, static import check. _(REQ-102 to REQ-113, REQ-114, REQ-120)_

- [x] **T-88** Write `test/pages-from-api.test.js` with the `API_PAGES` registry, the contract checker, and self-tests of the checker against an in-memory good adapter and several broken ones. Create `test/fixtures/` with a README. _(REQ-117, REQ-118, REQ-121)_

## Phase 19 - Documentation

- [x] **T-89** Write `docs/kiro-sessions/README.md` and `LOG.md`. Add "Add a page with Kiro" and the MCP and hook tables to `README.md`. Update `.kiro/steering/structure.md` and `tech.md`. Replace the file-by-file test command everywhere with `node --test "test/*.test.js" test/grid-invariant.js`. _(REQ-119, REQ-122, REQ-123, REQ-124, REQ-125)_

## Phase 20 - Verification

- [x] **T-90** Run `node tools/validate-pages.mjs` and the full test command. Start the server once over stdio and call `render_page` for page 100. Record the results here. _(REQ-102 to REQ-125)_
  Result (2026-12-03, recorded at the end of rules round 2): `node tools/validate-pages.mjs`: all 10 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 274 tests, 274 pass, 0 fail (243 before round 2, 31 added by it). `render_page` for page 100 over a real stdio connection is covered by `test/mcp.test.js`. This session did not run the agent itself; its first real use after the page-600 run was the Daejeon request, which it refused (see Rules round 2).

---

## Per-page entries

The `page-maker` agent appends one section per page here, in this form:

```
## Page NNN - <title>
- [x] **T-91** ... _(REQ-126)_
```

Pages added so far: 600 and 610 (the two sections below).

## Page 600 - AIR QUALITY
Added 2026-12-03 from https://air-quality-api.open-meteo.com/v1/air-quality?latitude=37.57,51.51,40.71,35.68,28.61,-33.87,6.52,-23.55,30.04,19.43&longitude=126.98,-0.13,-74.01,139.69,77.21,151.21,3.38,-46.63,31.24,-99.13&current=european_aqi,pm2_5,pm10

- [x] **T-91** Probe the endpoint (HTTP 200, `Access-Control-Allow-Origin: *`, 3.9 kB, no key) and write `sources/airquality.js`. _(REQ-126, REQ-127, REQ-129)_
- [x] **T-92** Write `pages/600.json` (`__rows__` slot, band legend, source host and path, Fetched row), check it with `render_page`, and add it to `pages/100.json` and the README page table. _(REQ-127, REQ-128)_
- [x] **T-93** Save `test/fixtures/airquality.json`, register page 600 in `API_PAGES` and add adapter tests for bands, widths, missing values and both error paths. _(REQ-126, REQ-127, REQ-128, REQ-129)_
- [x] **T-94** Add `sources/airquality.js` to `.kiro/steering/structure.md`, run the validator and the full test command. _(REQ-124, REQ-128)_
  Audit note 2026-12-03 (T-193): ticked without a recorded result; not reconstructed. The current result is in T-196 of `authentic-display/tasks.md`.

## Rules round 2 (2026-12-03): what the first refusal taught us

Spec first: the requirements REQ-153 to REQ-160 are written before any code. Tests come before the code they check.

- [x] **T-114** Write REQ-153 to REQ-160 in `requirements.md`, record the five conflicts of the refused Daejeon request, add the superseded notes to REQ-114, REQ-116, REQ-117 and REQ-118, and update the counts (36 here, 136 in all specs: `README.md`, `authentic-display/requirements.md`, its test). _(REQ-153, REQ-160)_
- [x] **T-115** Tests first, then the rule: `test/pages-from-api.test.js` scans `sources/*.js` imports against the allowed list (`../engine/mosaic.js`), with self-tests of the scanner; the contract checker accepts only that import and gains the multi-endpoint check (each endpoint failing in turn, then all failing) with in-memory good and broken two-endpoint adapters; a page-number rule check for registry entries (600-799, not 777 or 778, free). _(REQ-154, REQ-155, REQ-156)_
- [x] **T-116** Redesign `pages/100.json`: two-column list in rows 6 to 15 with `"listRows": [8, 15]`, rows 16 to 23 and the masthead untouched, `lostLine` still 16. Add `validateIndex()` to `tools/validate-pages.mjs` and call it from `main()`. Update the tests that pinned old row positions. Add the capacity test (six more entries). _(REQ-158, REQ-159)_
- [x] **T-117** Rewrite the `page-maker` prompt (ten step names unchanged) for multi-endpoint pages, the number rule, the helper list, the kiosk append, the two-column index and the new refusals; extend the prompt test in `test/mcp.test.js`. and add the kiosk-append validation test. _(REQ-153 to REQ-160)_
- [x] **T-118** Update `docs/kiro-sessions/README.md`, `README.md` (page table text, kiosk and adding-a-page sections, counts), `.kiro/steering/structure.md` and `tech.md` (allowed helper list). _(REQ-156, REQ-160)_
- [x] **T-119** Append the refusal entry to `docs/kiro-sessions/LOG.md` (date, request, five conflicts, what changed). _(REQ-153)_
- [x] **T-120** Run the validator and the full test command; record the result below. _(REQ-153 to REQ-160)_
  Result 2026-12-03: `node tools/validate-pages.mjs`: all 10 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 274 tests, 274 pass, 0 fail.

## Page 610 - DAEJEON TODAY
Added 2026-12-03 from https://api.open-meteo.com/v1/forecast?latitude=36.35&longitude=127.38&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&hourly=temperature_2m,precipitation_probability&forecast_days=1&timezone=Asia%2FSeoul and https://air-quality-api.open-meteo.com/v1/air-quality?latitude=36.35&longitude=127.38&current=european_aqi,pm2_5,pm10&timezone=Asia%2FSeoul

- [x] **T-121** Probe both endpoints (HTTP 200, `Access-Control-Allow-Origin: *`, 1.7 kB and 0.4 kB, no key) and write `sources/daejeon.js`: concurrent requests, per-endpoint localStorage copy, LIVE/CACHED/NO DATA status, mosaic chart through `engine/mosaic.js`. _(REQ-161, REQ-162, REQ-163, REQ-164)_
  Result 2026-12-03 (spec-sync check, consistency round): `sources/daejeon.js` exists: `Promise.allSettled` over two endpoints with `AbortSignal.timeout(8000)` each, per-endpoint copy under `ttl.ep.daejeon.<endpoint>`, LIVE/CACHED/NO DATA status words, chart through `bitmapToSextants` from `../engine/mosaic.js` (the one allowed import). Tests: `page 610 daejeon adapter` in `test/pages-from-api.test.js`.
- [x] **T-122** Write `pages/610.json` (double-height now row, `__rows__` slot for the band-coloured air rows, chart rows, both source rows with status words, Fetched row) and check it with `render_page`, also with a dead endpoint. _(REQ-161, REQ-162, REQ-163, REQ-165)_
  Result 2026-12-03 (spec-sync check, consistency round): `pages/610.json` exists with the double-height now row (row 3), the `__rows__` slot, five chart rows, two source rows with `{{forecastStatus}}` and `{{airStatus}}`, and the Fetched row. Rendered with the real renderer and a dead air-quality endpoint: 24 rows of 40 cells, forecast row `LIVE`, air row `NO DATA`.
- [x] **T-123** Save `test/fixtures/daejeon.json`, register page 610 with both endpoints in `API_PAGES` and add adapter tests (bands, chart, widths, fallbacks, error paths). _(REQ-162, REQ-163, REQ-164)_
  Result 2026-12-03 (spec-sync check, consistency round): `test/fixtures/daejeon.json` exists; `API_PAGES` has `{ page: 610, source: 'daejeon', endpoints: ['/v1/forecast', '/v1/air-quality'] }`, so the contract checker fails each endpoint in turn; the `page 610 daejeon adapter` tests cover bands, chart, widths, fallbacks and both error paths.
- [x] **T-124** Add page 610 to `pages/100.json` (first empty slot and kiosk array), the README page table and `.kiro/steering/structure.md`; update the counts. _(REQ-165)_
  Result 2026-12-03 (spec-sync check, consistency round): `pages/100.json` lists `610 Daejeon today` in slot 9 (row 12, left) and `kiosk` ends with 610; the README page table and `.kiro/steering/structure.md` list page 610 and `sources/daejeon.js`. The counts were updated then and are recounted in T-141.
- [x] **T-125** Run the validator and the full test command. _(REQ-161 to REQ-165)_
  Result 2026-12-03 (spec-sync check, consistency round): From the page-610 run (`docs/kiro-sessions/LOG.md`): validator OK; `node --test`: 287 tests, 287 pass, 0 fail. Run again for the whole consistency round in T-148.
## Rules round 3 (2026-12-03): a source that needs a key

Spec first: REQ-229 to REQ-242 are written before any code. Tests come before the code they check. Request: "Put the auction prices of my market on it." (Daejeon Noeun wholesale produce market, South Korea.)

- [x] **T-197** Write REQ-229 to REQ-242 in `requirements.md` and the design section in `design.md`; record the assumptions; update the count lines of all four specs, the README sentence and the Facts table. _(REQ-229 to REQ-242)_
  Result 2026-12-03: REQ-229 to REQ-242 (14) written in `requirements.md`, design section in `design.md`, assumptions recorded. Count lines: 55 requirements and 40 tasks in this spec, 218 requirements and 208 tasks in all four.
- [x] **T-198** Housekeeping, test first: a test that no text file under `docs/` contains a drive-letter user path (it fails on the old entry); then replace the absolute path in the Power entry of `docs/kiro-sessions/LOG.md` with `kiro-cli powers install powers/teletext-page-author`. _(REQ-241)_
  Result 2026-12-03: `test/consistency.test.js`, REQ-241 (3 tests): the scan failed on the old Power entry (the only hit in all text files under `docs/`), then passed after the entry became `kiro-cli powers install powers/teletext-page-author`.
- [x] **T-199** Tests first for the tool, from a synthetic fixture (`HOUSE-A`, `HOUSE-B`): envelope reading and error bodies, produce filter, weighted average, high and low per kg, the two-house rule, settled and comparison dates, change percent, movers threshold, aggregates-only output, romanisation, key handling and exit codes. _(REQ-230 to REQ-233, REQ-234, REQ-242)_
  Result 2026-12-03: `test/auction-tool.test.js`: 42 tests, written before the tool (failed on the missing module), all pass: envelope reading, error bodies, filter, weighted average (775 where the mean of row prices is 850), high and low per kg, two-house rule, dates in Korean time, changes, aggregates-only output, romanisation of every Hangul syllable, key handling, exit codes 0, 2 and 3, a real child process without the key.
- [x] **T-200** Write `tools/fetch-auction.mjs` (pure functions exported, the command line behind a main guard), `data/auction/names.json` and `romanise()`. _(REQ-230 to REQ-234)_
  Result 2026-12-03: `tools/fetch-auction.mjs` (Node built-ins only), `data/auction/names.json` (65 reviewed names), `romanise()`. Not run against the real API: no key is available in this session, so the check values of 2026-11-27 (배추 952, 무 217, 양파 1,266 KRW/kg) are not confirmed. `--date 2026-11-27` is the command for a person with the key.
- [x] **T-201** Tests first for `sources/auction.js` and pages 620 and 621 (24 x 40 with long names, with no data, arrow glyphs in the font, sub-pages of 16, the bar); then the adapter, `test/fixtures/auction.json` and both pages; register both in `API_PAGES`. _(REQ-235 to REQ-237)_
  Result 2026-12-03: `test/auction-pages.test.js`: 29 tests, then `sources/auction.js`, `test/fixtures/auction.json`, `pages/620.json`, `pages/621.json`; both pages registered in `API_PAGES` (the contract checker runs them) and in the REVEAL test. The arrows U+25B2 and U+25BC are in `fonts/bedstead.otf` and `bedstead.woff2` (checked with fontTools; the test reads the cmap of the otf). No snapshot for `auction` on purpose (it reads a committed file), so `tools/refresh-snapshots.mjs` skips it.
- [x] **T-202** Add both pages to `pages/100.json` (index and kiosk), `SOURCE_ORDER` of the kiosk log, the allowed-files rule in the steering. _(REQ-238)_
  Result 2026-12-03: `pages/100.json`: `620 Auction prices` and `621 Auction movers` in slots 13 and 14 (2 of 16 slots left), `kiosk` ends 610, 620, 621; `auction` is the seventh entry of `SOURCE_ORDER`, so page 910 now shows five sources and `+2 more sources` (its six slots are full). Pinned tests of the old lists were updated, none weakened.
- [x] **T-203** Tests first for the workflow (cron, secret name, permissions, no URL echo, missing-secret failure), then `.github/workflows/auction.yml`. _(REQ-239)_
  Result 2026-12-03: `test/auction-workflow.test.js` (15 tests, 7 about the workflow), then `.github/workflows/auction.yml`: crons `0 22`, `0 3`, `0 9` UTC (07:00, 12:00, 18:00 Korea), `workflow_dispatch`, `contents: write`, Node 22, a missing secret fails before the tool, exit 2 is a notice, only `data/auction/latest.json` is committed. The workflow has not run on GitHub: it needs the repository secret `DATA_GO_KR_API_KEY` and the default branch.
- [x] **T-204** Docs: README (pages table, data sources and licences, "Sources that need a key"), steering (`structure.md`, `tech.md`) and the Power copies, the `page-maker` prompt and its test, the skill, `docs/kiro-sessions/README.md`, `docs/kiro-sessions/LOG.md`. _(REQ-240)_
  Result 2026-12-03: README (pages table, data sources and licences, "Sources that need a key", layout), `product.md`, `structure.md`, `tech.md` and their Power copies, the skill and its Power copy, the `page-maker` prompt, `docs/kiro-sessions/README.md`, `docs/kiro-sessions/LOG.md`.
- [x] **T-205** Check the portal's licence wording and record what was and was not verified. _(REQ-235)_
  Result 2026-12-03: The portal pages `https://www.data.go.kr/ugs/selectPublicDataUseGuideView.do` and a dataset page answered HTTP 200 but held no readable licence text (set per dataset, filled in by script); the dataset page of the settlement API could not be identified without the key. No licence is claimed: README says "not verified".
- [x] **T-206** Count lines and pinned totals (all counts equal `node tools/count-facts.mjs`). _(REQ-240)_
  Result 2026-12-03: Count lines and pinned totals (218 requirements, 208 tasks, 16 pages, 14 of 16 index slots), README Facts table equal to `node tools/count-facts.mjs`.
- [x] **T-207** Run the validator, the full test command and a fresh-clone run. _(REQ-229 to REQ-242)_
  Result 2026-12-03: `node tools/validate-pages.mjs`: all 16 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 719 tests, 719 pass, 0 fail. Fresh clone with core.autocrlf=true (HEAD plus the changed and new files): same result.
- [x] **T-208** Record the real results in the log and in this file. _(REQ-229 to REQ-242)_
  Result 2026-12-03: This list, the `LOG.md` entry and the README Facts table carry the real numbers of that run.

### Rules round 3, amendment 1 (2026-12-04): the first real run

Spec first: REQ-243 to REQ-248 are written before any code, and every task that changes behaviour has its failing tests written first. Request: two defects found in the first real file (seafood in the produce table, a settled day with one produce house), a verification run in the workflow, more English names, and the time format reported from the screen.

- [x] **T-209** Write REQ-243 to REQ-248 in `requirements.md`, the amendment marks in REQ-230 to REQ-232 and REQ-242, the design section, and the count lines of all four specs. _(REQ-243 to REQ-248)_
  Result 2026-12-04: REQ-243 to REQ-248 (6) written in requirements.md, the amendment marks in REQ-230 to REQ-232 and REQ-242, the design section, count lines: 61 requirements and 48 tasks in this spec, 224 requirements and 216 tasks in all four.
- [x] **T-210** Tests first (fixture with a third house, a day with one produce house and the third house), then `PRODUCE_HOUSES` in the tool. _(REQ-243)_
  Result 2026-12-04: test/auction-tool.test.js: fixture with a third house (produce class on its rows, seafood prices) and two one-house days (house A plus the third house, house B alone); the run failed on the previous tool (PRODUCE_HOUSES missing), then passed after PRODUCE_HOUSES (25000301, 25000302) and the allow-list test in keepRow. data/auction/latest.json was not edited: the next workflow run re-records it.
- [x] **T-211** Tests first, then `loadDay()` as the one path and the `--date` table of the 15 largest items. _(REQ-244)_
  Result 2026-12-04: loadDay() is the one reader of a day (request, body check, aggregateDay); a test counts the calls of aggregateDay. --date prints a summary line, column heads and the 15 largest items by amount (item, rows, kg, KRW, KRW/kg), and the table equals the item totals of a normal run on the fixture.
- [x] **T-212** Tests first, then the `date` input and the verification step of `.github/workflows/auction.yml`. _(REQ-245)_
  Result 2026-12-04: auction.yml: input date (string, optional), step 'Verify one day' (if inputs.date != '', date passed as AUCTION_DATE, set -o pipefail, tee to the log, table into GITHUB_STEP_SUMMARY), the normal fetch and commit steps skipped when a date is given. Not run on GitHub: it needs the secret and the default branch.
- [x] **T-213** Tests first, then the reviewed English names for the certain produce items of the committed file. _(REQ-246)_
  Result 2026-12-04: data/auction/names.json: 39 names added (66 to 105 reviewed); the test pins 25 of them. Seafood and doubtful names (for example 냉이, 얼갈이배추, 참나물, 겨자) were left romanised. The key test now allows brackets in item names.
- [x] **T-214** Tests first, then `engine/local-time.js`, its use in `engine/main.js`, `engine/lost-view.js` and the snapshot marker, and the ISO row of page 900. _(REQ-247)_
  Result 2026-12-04: engine/local-time.js (formatLocalTime, isoSourceRow), shownTime() in engine/main.js at the three places a fetch time enters the bindings, engine/lost-view.js, snapshotMarkerText takes the local date, row 3 of page 900 shows the ISO value. Tests in test/local-time.test.js run in several zones (Seoul, UTC, New York, Kolkata); four assertions in older tests (lost, reveal-rerender, round2) were changed to the local form, none weakened.
- [x] **T-215** Records: README, steering and Power copies, `docs/kiro-sessions/LOG.md`, `docs/kiro-sessions/README.md` (what a person at the screen found), skill. _(REQ-248)_
  Result 2026-12-04: README (settled day, house allow-list, verification run, local time), tech.md and structure.md and their Power copies, docs/kiro-sessions/README.md (section on what a person at the screen found: F5, then the time format), LOG.md entry.
- [x] **T-216** Run the validator, the full test command and a fresh-clone run; write the real numbers here. _(REQ-243 to REQ-248)_
  Result 2026-12-04: validator: all 16 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 747 tests, 747 pass, 0 fail, 0 skipped (28 more than the 719 of T-207). Fresh clone with core.autocrlf=true (HEAD plus the 29 changed and new files copied over it, since nothing is committed): same result. Counts: 61 requirements and 48 tasks in this spec, 224 requirements and 216 tasks in all four. Not done: the workflow with the new input has not run on GitHub, the committed data/auction/latest.json still holds the old (seafood, one-house) numbers until the next run, and the pages were not looked at in a browser. Nothing was committed.
