# Tasks - Page from API

Tasks continue from `.kiro/specs/lost-broadcast/tasks.md` (last used: T-78). They are ordered by dependency. Each task references the requirement IDs it satisfies (see `requirements.md` in this folder).

**Count: this file defines 16 tasks** (T-79 to T-94). The `page-maker` agent appends its own tasks per page below the machinery tasks, using the next free T number.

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
  _Result recorded at the end of the session that built this spec; see below._

---

## Per-page entries

The `page-maker` agent appends one section per page here, in this form:

```
## Page NNN - <title>
- [x] **T-91** ... _(REQ-126)_
```

No data page has been added yet.

## Page 600 - AIR QUALITY
Added 2026-12-03 from https://air-quality-api.open-meteo.com/v1/air-quality?latitude=37.57,51.51,40.71,35.68,28.61,-33.87,6.52,-23.55,30.04,19.43&longitude=126.98,-0.13,-74.01,139.69,77.21,151.21,3.38,-46.63,31.24,-99.13&current=european_aqi,pm2_5,pm10

- [x] **T-91** Probe the endpoint (HTTP 200, `Access-Control-Allow-Origin: *`, 3.9 kB, no key) and write `sources/airquality.js`. _(REQ-126, REQ-127, REQ-129)_
- [x] **T-92** Write `pages/600.json` (`__rows__` slot, band legend, source host and path, Fetched row), check it with `render_page`, and add it to `pages/100.json` and the README page table. _(REQ-127, REQ-128)_
- [x] **T-93** Save `test/fixtures/airquality.json`, register page 600 in `API_PAGES` and add adapter tests for bands, widths, missing values and both error paths. _(REQ-126, REQ-127, REQ-128, REQ-129)_
- [x] **T-94** Add `sources/airquality.js` to `.kiro/steering/structure.md`, run the validator and the full test command. _(REQ-124, REQ-128)_
