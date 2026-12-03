# Tasks - Authentic Display

Tasks continue from `.kiro/specs/page-from-api/tasks.md` (last used: T-94). They are ordered by dependency. Each task references the requirement IDs it satisfies (see `requirements.md` in this folder).

**Count: this file defines 48 tasks** (T-95 to T-113 and T-126 to T-154; T-114 to T-125 belong to `page-from-api`).

---

## Phase 18 - Specification

- [x] **T-95** Write `requirements.md`, `design.md` and `tasks.md` in `.kiro/specs/authentic-display/` before any code. Verify each review finding in the code and record the result. _(REQ-130 to REQ-152)_

## Phase 19 - Font

- [x] **T-96** Add `fonts/bedstead.otf` (Bedstead 3.261), `fonts/bedstead.woff2` (one-off fontTools conversion) and `fonts/LICENSE-bedstead.txt`. Check the sextant mapping against the glyph outlines. _(REQ-130, REQ-132)_

- [x] **T-97** Add `@font-face`, weight 400, `font-display: block` and the preload link. Tests in `test/authentic-display.test.js`. _(REQ-130)_

## Phase 20 - Mosaic graphics

- [x] **T-98** Tests first, then `engine/mosaic.js`: 64 distinct code points, round trip, bitmap conversion, noise row. _(REQ-132)_

- [x] **T-99** Make `enforceRowCells()` code-point aware and mark sextants as blocks. Extend the 40 × 24 property test with sextant rows. _(REQ-133)_

- [x] **T-100** Page 100: mosaic masthead on rows 1 to 3, list moved, `lostLine` updated. Test reads the mosaic back and checks the letters. _(REQ-134)_

- [x] **T-101** Page 500 and `sources/iss.js`: 80 × 36 land bitmap, 12 map rows, `latLonToCell` 12 rows, tests updated. _(REQ-135)_

- [x] **T-102** Page 777: sextant noise and restore sweep in `lost-view.js`. `lost.js` is not touched. _(REQ-136)_

## Phase 21 - Frame and layout

- [x] **T-103** `index.html` and `style.css`: bezel, 4:3 picture area, side or below remote, 44 px keys, no layout shift. _(REQ-137, REQ-138)_

- [x] **T-104** `engine/scaler.js`: `computeScale()`, measure picture and grid, re-measure on font load. _(REQ-131)_

## Phase 22 - Header

- [x] **T-105** `engine/seek.js` and wiring in `main.js`: header roll while loading, reduced motion, stop on first render and on navigation. Clock and sub-page checks. _(REQ-139, REQ-140, REQ-141)_

## Phase 23 - Flash and CRT

- [x] **T-106** Flash: `--tt-flash-period: 1.28s`, 75 % on, reduced-motion rule. Test pins the values. _(REQ-142)_

- [x] **T-107** CRT overlay in CSS, `engine/display.js`, CRT button, `?crt=`, `prefers-contrast`. Contrast test from CSS values. _(REQ-143, REQ-144, REQ-145)_

## Phase 24 - Kiosk

- [x] **T-108** Tests first, then `engine/kiosk.js` and wiring in `main.js` (rotation, pause, `f`, re-arm after `cancelAll`). _(REQ-146, REQ-148, REQ-149)_

- [x] **T-109** `kiosk` array in `pages/100.json` and validator checks. _(REQ-147)_

- [x] **T-110** Kiosk line on page 101 and README section. _(REQ-150)_

## Phase 25 - Wording and records

- [x] **T-111** Replace broadcaster names in README, `product.md` and the `clock.js` comment. Test scans for brand names. _(REQ-151)_

- [x] **T-112** Update `tech.md` (self-hosted font allowed), `structure.md`, README counts and layout. _(REQ-152)_

- [x] **T-113** Run the validator and the full test suite. Render pages 100 and 500 as text. Screenshot check in a headless browser. _(REQ-130 to REQ-152)_
  Result 2026-12-03: `node tools/validate-pages.mjs` reports all 10 page files valid; `node --test "test/*.test.js" test/grid-invariant.js` passes 243/243. Pages 100 and 500 rendered with `engine/renderer.js`: 24 rows, every row 40 cells. Headless Chrome screenshots at 1920 × 1080, 1280 × 800, 390 × 844 and 844 × 390 (`?kiosk=1`, `?crt=0` included) showed Bedstead loaded, the 4:3 picture filling the height, and the remote beside or below it.

---

## Round 2 (2026-12-03): the first real screen

Tasks continue after the highest id in all specs (T-125, in `page-from-api`). Requirements: REQ-166 to REQ-181. Tests are written before the code they cover.

## Phase 26 - Specification

- [x] **T-126** Write the Round 2 section in `requirements.md`, `design.md` and `tasks.md`, after checking the findings in the code (F5 and F6 handlers, the three adapter call sites, the error fallback, the grid generator). _(REQ-166 to REQ-181)_
  Result 2026-12-03: 

## Phase 27 - Keys

- [x] **T-127** Tests, then `engine/navigator.js`: remove `F5` and `F6`, keep Ctrl, Alt and Meta pass-through. Update page 101, the page 777 hint line, the navigator header comment and the README key table. _(REQ-166, REQ-167)_
  Result 2026-12-03: 

## Phase 28 - Kiosk run log

- [x] **T-128** Tests, then `engine/kiosk-log.js`: state, storage key, `start`, `beat`, `turn`, `fetchResult`, `paused`, `addResource`, `read`, `reset`, formatters. _(REQ-168 to REQ-171)_
  Result 2026-12-03: 

- [x] **T-129** Tests, then `engine/kiosk-log-view.js` (runtime and page 910 bindings), `onPause` in `engine/kiosk.js`, and the wiring in `engine/main.js` (`fetchSource`, heartbeat re-arm, `turn`, `x` reset, page 910 draw and refresh). _(REQ-172)_
  Result 2026-12-03: 

- [x] **T-130** `pages/910.json`, the index entry on page 100, `NOT_ROTATED` in `engine/kiosk.js`, the validator rule for the kiosk list. Page 101 and README mention the reset key. _(REQ-173, REQ-174)_
  Result 2026-12-03: 

## Phase 29 - Snapshots

- [x] **T-131** Tests, then `engine/snapshot.js`: `resolveSource`, `parseSnapshot`, `snapshotMarkerCells`. Live beats cache beats snapshot. _(REQ-175 to REQ-177)_
  Result 2026-12-03: 

- [x] **T-132** `tools/refresh-snapshots.mjs`; record `airquality` and `daejeon` from the fixtures and the other four live; commit-ready files under `data/snapshots/`. Test the files' shape. _(REQ-175, REQ-178)_
  Result 2026-12-03: 

- [x] **T-133** Wire `resolveSource()` and the marker row into `engine/main.js` (`_snapshotMark`, `paint()`, ISS quick refresh clears it). _(REQ-176, REQ-177)_
  Result 2026-12-03: 

## Phase 30 - Property tests and skill

- [x] **T-134** `test/properties.test.js`: seeded generator, 500 page definitions, mosaic bitmaps, `latLonToCell`. _(REQ-179)_
  Result 2026-12-03: 

- [x] **T-135** `.kiro/skills/add-teletext-page/SKILL.md` and its test. _(REQ-180)_
  Result 2026-12-03: 

## Phase 31 - Records

- [x] **T-136** Update `structure.md`, `tech.md`, README (pages table, key table, snapshots, counts), the count lines of all specs and the two tests that pin the totals. _(REQ-181)_
  Result 2026-12-03: 

- [x] **T-137** Run the validator and the full test command. _(REQ-166 to REQ-181)_
  Result 2026-12-03: 

## Consistency round (2026-12-03)

Requirements REQ-182 to REQ-191 are written first (`requirements.md`, same heading). Tests come before the change they check.

- [x] **T-138** Add `.gitattributes` (`* text=auto eol=lf`, fonts and images binary), run `git add --renormalize .`, convert the working-tree files that were CRLF or mixed, and add the line-ending tests to `test/consistency.test.js`. _(REQ-182)_
  Result 2026-12-03: before, a fresh clone with `core.autocrlf=true` failed 10 tests (374 run); `git ls-files --eol` showed 8 text files as `w/crlf` or `w/mixed`. After, every text file is `i/lf w/lf`. The clone result is in T-148.

- [x] **T-139** Run the spec-sync check by hand over all four `tasks.md` files (task boxes, REQ citations, order, REQs no task cites). Tick T-121 to T-125 with evidence and fix the stale "No data page has been added yet" line. _(REQ-183)_
  Result 2026-12-03: 167 REQs, no unticked task left, no out-of-order or duplicate id. Two teletext-live tasks (T-29, T-30) cite "design test strategy" and "all REQ" instead of ids, and REQ-032 is cited by no task by id; both are old and left as they are. T-121 to T-125 ticked after checking the adapter, page, fixture, `API_PAGES` entry, index slot, kiosk entry and a render with a dead endpoint (24 rows, `NO DATA`).

- [x] **T-140** Write `tools/count-facts.mjs` and the "Facts" table test in `test/consistency.test.js` (the suite runs once inside it; the child run sets `TTL_COUNT_FACTS=1`). _(REQ-184)_
  Result 2026-12-03: the script prints specs, requirements, tasks, tests, pages, index slots, IDE hooks, CLI agent hooks, agents, MCP tools, skills, `FIRINGS.log` lines and failures, commits.

- [x] **T-141** Recount and correct `README.md`, the count lines of the four `requirements.md` files and the two `tasks.md` files; add the "Facts" table. _(REQ-184)_
  Result 2026-12-03: 167 requirements (44 + 33 + 41 + 49), 148 tasks, all ticked; kiosk list now includes 610; the "no page has been added" sentence is gone (pages 600 and 610 were made with `page-maker`). The index shows 16 slots with 10 used, as the README already said.

- [x] **T-142** Tests, then `pages/910.json` and `engine/kiosk-log-view.js`: the byte breakdown over two rows (`dataSplitA`, `dataSplitB`) and the MEASURED text in three rows. _(REQ-185)_
  Result 2026-12-03: the `font 52.2 kB a` cut-off is gone; the largest values still fit in 40 cells.

- [x] **T-143** Tests, then local time with zone offset on page 910: `localStamp`, `zoneOffset` and the `tzOffsetMin` option. _(REQ-186)_
  Result 2026-12-03: `since 01Dec 09:30 +09:00` for `2026-12-01T00:30Z` at +09:00; tests inject the offset, so they do not depend on the machine's zone.

- [x] **T-144** Tests, then `style.css`: keys 56 px above 1200 px, 48 px below (fastext 44 px at least). _(REQ-187)_
  Result 2026-12-03: the remote column stays 240 px; `--tt-pw` is unchanged.

- [x] **T-145** State exactly what the `PostToolUse` hook sees (`README.md`, `docs/kiro-sessions/README.md`, both agents, `stop.mjs`, `post-write.mjs`, `structure.md`, `tech.md`) and name `Stop` as the safety net. _(REQ-188)_
  Result 2026-12-03: `FIRINGS.log` has `check-after-write` lines for `pages/610.json` and none for `pages/600.json`, which was made through the shell; a test pins both.

- [x] **T-146** Bring `product.md`, `structure.md`, `tech.md` and the three IDE hook prompts up to date. _(REQ-189)_
  Result 2026-12-03: the IDE hooks stay unfired; their prompts now run the real validator, state the real adapter import rule and check count lines.

- [x] **T-147** Fix the refusal entry in `docs/kiro-sessions/LOG.md` (`Files: none`, `Tests: not run`) and add "Data sources and licences" to the README after reading each provider's terms page. _(REQ-190, REQ-191)_
  Result 2026-12-03: terms read for Open-Meteo (licence and terms pages), Frankfurter (home and v1 pages) and the ECB (copyright page). USGS and wheretheiss.at: "not verified". Open-Meteo asks for a link next to the data and the pages show only the host name as text: recorded as a known gap.

- [x] **T-148** Run the validator and the full test command in the working tree and in a fresh clone (`git clone . <temp>`). _(REQ-182 to REQ-191)_
  Result 2026-12-03: validator: all 12 page files valid. Working tree: `node --test "test/*.test.js" test/grid-invariant.js`: 401 tests, 401 pass, 0 fail. Fresh clone with `core.autocrlf=true` (a clone of a temporary commit of this working tree, since the changes are not committed): 401 tests, 401 pass, 0 fail, every text file `i/lf w/lf`. Before the fix the same check on the committed state failed 10 of 374.

### Addition: continuous integration and credit line

Requirements REQ-192 to REQ-196 are written first (`requirements.md`, same heading). Tests come before the change they check.

- [x] **T-149** Audit that no test needs the network, then add `.github/workflows/test.yml` (push and pull_request, ubuntu and windows, Node 22, checkout and setup-node at v4 only). _(REQ-192, REQ-193)_
  Result 2026-12-03: the full suite was run with `globalThis.fetch` wrapped to log every non-loopback URL: none logged, so no fixture change was needed. `.github/workflows/test.yml` written. It has not run on GitHub yet; `test/ci-credit.test.js` checks its triggers, matrix, Node version, the two `uses:` lines and the two `run:` lines. `fetch-depth: 0` is set because `tools/count-facts.mjs` counts commits.

- [x] **T-150** Add the status badge to the top of `README.md` and the test that the workflow's test command equals the README's. _(REQ-194)_
  Result 2026-12-03: badge in README line 3; the test compares the workflow command with every `node --test` line of the README.

- [x] **T-151** Tests, then `engine/credit.js`, the footer in `index.html`, `style.css` (height budget, focus, kiosk) and the wiring in `engine/main.js` and `engine/lost-view.js`. _(REQ-195)_
  Result 2026-12-03: `engine/credit.js`, `<footer id="tt-credit">` after the frame, `--tt-credit-h` in the picture height budget (kiosk too, so the footer is never hidden), `onCredit` in `createLostView`. The REQ-187 formula test in `test/consistency.test.js` now expects the credit height in the formula.

- [x] **T-152** Tests, then the `credit` field in pages 200, 300, 400, 500, 600, 610 and 777, the validator rules, and the `page-maker` prompt, skill and README text. _(REQ-196)_
  Result 2026-12-03: credit in pages 200, 300, 400, 500, 600, 610, 777; `validatePage` and `validateCredits`; `page-maker` prompt, skill, README paragraph and the synthetic page of `test/pages-from-api.test.js` carry the field.

- [x] **T-153** Update steering (`structure.md`, `tech.md`), the count lines of the four `requirements.md` files and the two `tasks.md` files that state counts, and the README "Facts" table. _(REQ-192 to REQ-196)_
  Result 2026-12-03: 172 requirements (44 + 33 + 41 + 54), 154 tasks, all ticked; steering, README and the pinned totals in three test files updated.

- [x] **T-154** Run the validator and the full test command. _(REQ-192 to REQ-196)_
  Result 2026-12-03: validator: all 12 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 423 tests, 423 pass, 0 fail (22 new in `test/ci-credit.test.js`). Not run: a fresh clone with `core.autocrlf=true`, and the workflow on GitHub.
