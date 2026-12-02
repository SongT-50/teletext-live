# Tasks - The Lost Broadcast

Tasks continue from `.kiro/specs/teletext-live/tasks.md` (last used: T-48). They are ordered by dependency. Each task references the requirement IDs it satisfies (see `requirements.md` in this folder).

---

## Phase 11 - Pure game state

- [x] **T-49** Create `engine/lost.js`: `FRAGMENTS` (page, index, digit, row, col) as the single definition of the restore code, `CODE` derived from it, `fragmentText()`, `fragmentForPage()`. No imports, no DOM. _(REQ-070, REQ-071)_

- [x] **T-50** Add `createLostGame({storage, now})` to `engine/lost.js` with states LOCKED/TUNING/RESTORING/RESTORED, `collect(page, revealActive)`, `progress()`, `submitCode()`, `finishRestore()`, `getRestoredAt()`, `reset()`. RESTORING is memory-only. _(REQ-071, REQ-072, REQ-073, REQ-074, REQ-075)_

- [x] **T-51** Add `createSafeStorage()`, `serialise()`, `deserialise()` and `STORAGE_KEY = 'ttl.lost.v1'`: probe-then-use localStorage, in-memory fallback on missing storage, throwing access or throwing writes; reject malformed or tampered values. _(REQ-076, REQ-077)_

- [x] **T-52** Add the static generator `staticRowText()`, `staticRowCells()`, `restoreFrameRows()` using U+2580–U+259F block characters and the dim blue/cyan palette; every row exactly 40 characters. _(REQ-078)_

- [x] **T-53** Add `loadBulletinSources()` (adapter → cache → null per source, writes successful payloads to the cache) and `composeBulletin()` (warmest/coldest city, strongest quake, USD→EUR and USD→KRW, ISS lat/lon, per-line "no signal" fallback, newest fetch time). _(REQ-079, REQ-080)_

---

## Phase 12 - Engine hooks

- [x] **T-54** `engine/renderer.js`: add `applyFragment(rows, fragment)` and call it from `resolveBindings()` when a page has a `fragment` (concealed magenta cells, out-of-range placements ignored). Add `setRenderHook(fn)` called at the end of `renderPage()` with the page object and REVEAL state. Set `data-reveal-active` on revealed concealed cells so the existing CSS rule shows them. _(REQ-072)_

- [x] **T-55** `engine/navigator.js`: add `setDigitCapture(fn)` so a page can consume digits before the three-digit FSM; installing or clearing discards partial page input. `engine/timers.js`: add `releaseTimer(id)`. _(REQ-086, REQ-090)_

---

## Phase 13 - View and pages

- [x] **T-56** Create `engine/lost-view.js`: pure page builders (`indexLostRow`, `composeNoisePage`, `lockedLines`, `tuningLines`, `buildBulletinPage`, `buildResetPage`, `fastextFor`) and `createLostView()` controller with modes locked/tuning/restoring/restored/reset, static loop (340 ms), NO CARRIER (1.5 s), 3 s restoration (15 × 200 ms), 300 s bulletin refresh, reduced-motion handling, generation counter and `leave()`. All timers via `registerTimer`/`releaseTimer`. _(REQ-078, REQ-081, REQ-085, REQ-086, REQ-087, REQ-088, REQ-089, REQ-090)_

- [x] **T-57** Add `fragment` objects to `pages/200.json` (row 19), `pages/300.json` (row 3, col 25, the static table header above the sub-page rows), `pages/400.json` (row 20) and `pages/500.json` (row 7), on blank static stretches only. _(REQ-070, REQ-072)_

- [x] **T-58** Create `pages/777.json` and `pages/778.json` (`"view": "lost"`, 24 × 40 skeletons). Add `"lostLine": 12` and the dim "P777 ......... NO SIGNAL" row to `pages/100.json`. Add the REVEAL hint line to `pages/101.json`. _(REQ-069, REQ-082, REQ-083, REQ-084, REQ-089)_

- [x] **T-59** Wire `engine/main.js`: create the game and view at boot; render hook collects fragments; `navigateTo()` calls `lostView.leave()` after `cancelAll()`; page-100 line replaced from game state; `view: "lost"` pages delegated to the view with a nav-token `current()` check; reveal re-render refreshes the view; page 900 keeps working via `_ttLastPageDef`. _(REQ-069, REQ-072, REQ-082, REQ-084, REQ-086, REQ-090)_

- [x] **T-60** Accessibility: add a visually hidden `#tt-live` `role="status" aria-live="polite"` region to `index.html` with `.tt-sr-only` in `style.css`; announce every state change, fragment collection, digit entry, wrong code and the bulletin. _(REQ-091)_

---

## Phase 14 - Validation, tests, docs

- [x] **T-61** `tools/validate-pages.mjs`: import `engine/lost.js` and fail when page fragments disagree with `FRAGMENTS` (index, row, col, text), when a fragment overflows or overlaps text/bindings, when an unexpected page has a fragment, when 777/778 are missing or lack `"view": "lost"`, or when page 100's `lostLine` is invalid. _(REQ-070, REQ-084)_

- [x] **T-62** Write `test/lost.test.js` (`node --test`): state transitions, persistence round-trip with fake storage, storage-unavailable fallback, wrong/right code, reset, collection only with REVEAL, bulletin with one failing source, static rows always 40 chars, timers registered and cancelled on navigation, page JSON/validator agreement, wiring checks. _(REQ-070 – REQ-091)_

- [x] **T-63** Update `README.md`: pages 777/778 in the page table without the code, new test file in both test commands, "For judges" note with the fastest route and where the code lives. _(REQ-069, REQ-089)_

- [x] **T-64** Run `node tools/validate-pages.mjs` and the full `node --test` command including `test/lost.test.js`; all existing tests must still pass. _(REQ-001, REQ-070)_  
  _Done 2026-12-03 (run by the maintainer; an earlier session had been blocked by a shell that could not start processes). `node tools/validate-pages.mjs`: all 9 page files valid. `node --test test/*.test.js test/grid-invariant.js`: 109 tests, 109 pass, 0 fail._

---

## Review round 1 (2026-12-03)

Order per item: failing test, then fix. Tests go in `test/lost.test.js` unless noted.

- [x] **T-65** Add this section to `requirements.md` and `tasks.md`. _(REQ-092 – REQ-101)_

- [x] **T-66** Write failing tests for the navigation bug: reveal during navigation does not re-render or call `show()`, a settled page still re-renders, `leave()` clears capture, `refresh()` after `leave()` draws nothing, and `main.js` wiring uses the seam. _(REQ-092, REQ-093)_

- [x] **T-67** `engine/main.js`: track `_loadedToken`; export `revealRerenderTarget()`; the `reveal-change` handler re-renders only a settled page; the not-found revert marks the page settled. _(REQ-092, REQ-093)_

- [x] **T-68** Write failing tests for the bulletin: a stalled source times out to cache then fallback, other lines fill in at once, `onSource` fires per source, `composeBulletin` pending lines, view fills lines independently. _(REQ-094, REQ-095)_

- [x] **T-69** `engine/lost.js`, `engine/lost-view.js`, `engine/main.js`: per-source timeout with injectable timer, `onSource`, `pending` in `composeBulletin`, progressive drawing; `main.js` registers the timeout timers. _(REQ-094, REQ-095)_

- [x] **T-70** Write failing tests for storage: readable but write-throwing storage loads RESTORED; session writes win over unwritable stored values; removal hides stored value. _(REQ-096)_

- [x] **T-71** `engine/lost.js`: split read and write handling in `createSafeStorage()`. _(REQ-096)_

- [x] **T-72** Write failing tests for `aria-hidden` on noise cells (`test/lost.test.js`, renderer shim). _(REQ-097)_

- [x] **T-73** `engine/renderer.js` and `engine/lost-view.js`: `decor` flag, `aria-hidden="true"`; panel text unmarked. _(REQ-097)_

- [x] **T-74** Write the failing test for the readable index line, then change `indexLostRow()` and `pages/100.json`. _(REQ-098)_

- [x] **T-75** `README.md`: "For judges" states that every live page must be shown once with REVEAL on. _(REQ-099)_

- [x] **T-76** `.kiro/steering/structure.md`: bring in line with the real tree. _(REQ-100)_

- [x] **T-77** State the defined-requirement counts in `README.md` and both `requirements.md` files. _(REQ-101)_

- [x] **T-78** Run `node tools/validate-pages.mjs` and the full `node --test` command; record the result here. _(REQ-092 – REQ-101)_
  _Done 2026-12-03. `node tools/validate-pages.mjs`: all 9 page files valid. `node --test test/renderer.test.js test/grid-invariant.js test/sources.test.js test/fixes-round2.test.js test/fixes-round3.test.js test/lost.test.js`: 127 tests, 127 pass, 0 fail. The main.js navigation fix is covered by the `revealRerenderTarget` seam, a view-level scenario and wiring assertions; there is no browser-level test._
