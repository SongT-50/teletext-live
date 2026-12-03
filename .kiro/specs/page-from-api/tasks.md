# Tasks - Page from API

Tasks continue from `.kiro/specs/lost-broadcast/tasks.md` (last used: T-78). They are ordered by dependency. Each task references the requirement IDs it satisfies (see `requirements.md` in this folder).

**Count: this file defines 28 tasks** (T-79 to T-94, T-114 to T-120 and T-121 to T-125; T-95 to T-113 belong to `authentic-display`). The `page-maker` agent appends its own tasks per page below the machinery tasks, using the next free T number.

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