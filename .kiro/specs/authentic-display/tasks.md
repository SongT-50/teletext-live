# Tasks - Authentic Display

Tasks continue from `.kiro/specs/page-from-api/tasks.md` (last used: T-94). They are ordered by dependency. Each task references the requirement IDs it satisfies (see `requirements.md` in this folder).

**Count: this file defines 19 tasks** (T-95 to T-113).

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
