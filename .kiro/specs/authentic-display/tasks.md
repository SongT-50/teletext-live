# Tasks - Authentic Display

Tasks continue from `.kiro/specs/page-from-api/tasks.md` (last used: T-94). They are ordered by dependency. Each task references the requirement IDs it satisfies (see `requirements.md` in this folder).

**Count: this file defines 31 tasks** (T-95 to T-113 and T-126 to T-137; T-114 to T-125 belong to `page-from-api`).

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
