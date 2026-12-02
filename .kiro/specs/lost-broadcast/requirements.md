# Requirements - The Lost Broadcast

Requirement IDs continue from `.kiro/specs/teletext-live/requirements.md` (last used: REQ-068). Each user story uses EARS acceptance criteria format.

**Count: this file defines 33 requirements** (REQ-069 to REQ-101, no gaps). The base spec defines 44 more, and its numbering has gaps: 77 in total. A REQ number is an identifier, not a count.

The Lost Broadcast is a hidden second mode. Behind the live data pages sits a dead channel (page 777). The visitor brings it back by collecting four concealed fragments with REVEAL, typing the four-digit restore code, and watching the signal return as a live "last bulletin". It fits the Kiroween "Resurrection" category: the visitor personally resurrects a broadcast.

All rules from the product and tech steering files still apply: no backend, no build step, no dependencies, every page exactly 40 × 24, eight-colour palette.

---

## Concept and discovery

**REQ-069** - Hidden channel concept  
As a visitor, I want a dead channel hidden behind the normal pages so that exploring the service rewards curiosity.

- WHEN the visitor opens page 100, THEN one extra dim line reads "P777 ......... NO SIGNAL" in the index table area.
- The mode adds no network calls of its own before it is solved. After it is solved, page 777 reuses the existing source adapters and cache.
- The four live pages (200, 300, 400, 500) keep their layout, data and source/fetch-time rows unchanged.

**REQ-070** - Single definition of the restore code  
As a maintainer, I want the code digits defined in exactly one place so that pages and engine cannot drift apart.

- The restore code and the four fragments (page, index, digit, row, column) are defined only in `engine/lost.js`; the code is derived from the fragments.
- Each of `pages/200|300|400|500.json` carries a `fragment` object `{ index, row, col, text }` that the renderer draws.
- WHEN `node tools/validate-pages.mjs` runs, THEN it fails if any page's fragment index, row, column or text disagrees with `engine/lost.js`, if a page outside the four carries a fragment, if the fragment does not fit in 40 columns, or if it overlaps text or bindings on its row.
- The validator also fails if `pages/777.json` or `pages/778.json` is missing or lacks `"view": "lost"`, or if `pages/100.json` lacks a valid `lostLine` row containing the P777 line.
- `pages/101.json`, `pages/777.json` and `pages/778.json` never contain the code.

## Game state

**REQ-071** - State machine  
As a developer, I want the game state in a pure module so that it can be unit tested without a browser.

- `engine/lost.js` has no DOM access and no imports.
- States are LOCKED, TUNING, RESTORING and RESTORED. LOCKED applies below four collected fragments; TUNING at four; RESTORING after the correct code; RESTORED once the restoration sequence has finished.
- It exports functions for collecting fragments, checking the code, finishing the restoration, resetting, and serialising to storage.

**REQ-072** - Fragments are concealed and collected with REVEAL  
As a visitor, I want REVEAL to uncover a fragment on each live page.

- WHEN a page with a `fragment` is resolved, THEN the renderer places the fragment text (for example "FRAGMENT 2/4: n") into the given row and column as concealed cells, using the existing conceal/reveal mechanism.
- WHEN REVEAL is off, THEN those cells render as blanks; WHEN REVEAL is on, THEN the text is visible.
- WHEN a page object with a fragment is rendered while REVEAL is active, THEN that fragment is marked collected. WHEN REVEAL is off, THEN nothing is collected.
- Fragment placement never changes the page to anything other than 24 rows × 40 cells and never overwrites live data.

**REQ-073** - Code entry  
As a visitor, I want a wrong code to be rejected and the right code to restore the signal.

- WHEN a code is submitted outside TUNING, THEN it is rejected as "not-tuning".
- WHEN the submitted value is not exactly four digits, THEN it is rejected as "invalid".
- WHEN four digits differ from the restore code, THEN the result is "wrong" and the state stays TUNING.
- WHEN four digits equal the restore code, THEN the state becomes RESTORING.

**REQ-074** - Reset in the state machine  
As a judge, I want to replay the game.

- WHEN reset is called, THEN collected fragments, restore time and the RESTORING flag are cleared, the stored value is removed, and the state is LOCKED.

**REQ-075** - Solved state is stable  
As a visitor, I want a solved game to stay solved.

- WHILE the state is RESTORING or RESTORED, THEN collecting fragments has no effect.

## Persistence

**REQ-076** - Persistence  
As a visitor, I want progress to survive a reload.

- Progress is stored under the key `ttl.lost.v1` as JSON `{ v: 1, collected: [pages], restoredAt: ISO|null }`.
- WHEN a stored value is malformed, has another version, lists unknown pages, or has `restoredAt` without all four fragments, THEN the invalid parts are ignored.
- RESTORING is never stored; after a reload during RESTORING, the state is TUNING (or RESTORED if the sequence had finished).

**REQ-077** - Storage unavailable  
As a visitor with blocked storage, I want the game to still work during the session.

- WHEN `localStorage` is missing, throws on access, or throws on write, THEN progress is kept in memory and no exception escapes.

## Static noise and restoration

**REQ-078** - Static noise  
As a visitor, I want authentic animated static on the dead channel.

- Static rows are built from teletext block characters (U+2580–U+259F) and spaces, in exactly 40 characters / 40 cells, using only dim colours (blue, cyan on black).
- The static is re-randomised about 3 times per second (interval at least 300 ms) so that it stays within the existing flashing-rate limits.
- WHEN prefers-reduced-motion is set, THEN a single still frame is shown and no animation timer runs.
- The restoration frames are 22 rows of 40 characters; rows above a sweep line are clean and the static density falls to zero by the last frame.

## Last bulletin

**REQ-079** - Bulletin composition  
As a visitor, I want the restored broadcast to be live.

- The bulletin has one summary line each for: warmest and coldest city (weather), strongest quake of the last 24 h (earthquakes), USD→EUR and USD→KRW (currency), ISS latitude and longitude (iss).
- Lines are composed from the existing source adapters' bindings, fetched via the adapters and written to the existing cache.
- Each line fits within 38 characters.

**REQ-080** - Per-line fallback  
As a visitor, I want one broken source not to blank the whole bulletin.

- WHEN an adapter throws or returns an error, THEN the loader uses the cached payload if one exists.
- WHEN no cached payload exists, THEN only that line shows "<Source>: no signal"; the other lines are unaffected.

**REQ-081** - Restored page content  
As a visitor, I want proof that I restored the signal.

- WHEN the state is RESTORED, THEN page 777 shows "SIGNAL RESTORED" in a double-height row and the local date and time at which this visitor restored it.
- The page lists the source URLs and the latest fetch timestamp, as every data page must.

## Pages

**REQ-082** - Index line reflects progress  
As a visitor, I want page 100 to show when the channel is on air.

- WHEN the game is not RESTORED, THEN the line is blue and reads "P777 ......... NO SIGNAL".
- WHEN the game is RESTORED, THEN the line is yellow and reads "P777 LAST BULLETIN ... ON AIR".
- The state is conveyed by the words, not by colour alone.

**REQ-083** - About page hint  
As a visitor, I want one nudge that REVEAL hides something.

- Page 101 has one extra line saying REVEAL also hides something else, without naming the code, page 777 or the number of fragments.

**REQ-084** - Page files  
As a developer, I want the hidden pages to follow the existing page conventions.

- `pages/777.json` and `pages/778.json` are 24 × 40 page files with `"view": "lost"`, drawn by `engine/lost-view.js`.
- Page 900 renders the JSON of pages 777 and 778 like any other page.

**REQ-085** - Locked page  
As a visitor, I want page 777 to tell me where I stand.

- WHEN the state is LOCKED, THEN page 777 shows animated static, "NO SIGNAL", "FRAGMENTS n/4", for each of 200/300/400/500 whether it is FOUND or HIDDEN, and a hint to use REVEAL on the live pages.

## Tuning and restoration

**REQ-086** - Tuning input  
As a visitor, I want to type the code on the keypad or keyboard.

- WHILE page 777 is in TUNING, THEN digits are captured as code input instead of three-digit page entry, and the grid shows the typed digits.
- WHEN four digits are entered and the code is wrong, THEN a flashing "NO CARRIER" line appears, the input is cleared, and the prompt returns after 1.5 s.
- Fastext keys still navigate. WHEN the visitor leaves page 777, THEN partial input is discarded and digit capture is released.

**REQ-087** - Restoration sequence  
As a visitor, I want a short ceremony when I get the code right.

- WHEN the code is right, THEN the static thins out row by row for 3 seconds and then the restored page appears.
- WHEN prefers-reduced-motion is set, THEN the sequence is skipped to the end.
- WHEN the visitor navigates away mid-sequence, THEN the restoration completes and is stored.

**REQ-088** - Restored page is live  
As a visitor, I want to revisit the bulletin.

- WHEN the state is RESTORED, THEN page 777 shows the bulletin on every visit and refreshes the data every 300 s while it is displayed.
- WHILE sources are loading, THEN the lines show "..." and the page is still 24 × 40.

**REQ-089** - Reset page  
As a judge, I want a documented way to replay the game.

- Page 778 "RESET SIGNAL" resets the game on arrival. Page 777 in its restored state shows a green Fastext link to 778.
- Page 778 links back to 777 via Fastext.

## Engineering and accessibility

**REQ-090** - Timers are page-scoped  
As a user, I want no animation to continue after I navigate.

- All timers of page 777 (static, NO CARRIER revert, restoration, bulletin refresh) are registered through `engine/timers.js` and cancelled by `cancelAll()` on navigation.
- Callbacks check the navigation token and stop rescheduling once stale.
- Fired timers are released so a long-running static loop does not grow the registry.

**REQ-091** - Accessibility and architecture  
As a screen-reader user, I want each state announced.

- `index.html` contains a visually hidden `aria-live="polite"` region (`#tt-live`); the game announces state changes, fragment collection, digit entry, wrong codes and the restored bulletin there.
- Hidden channel text is always spelled out (FOUND/HIDDEN, NO SIGNAL, NO CARRIER); colour is never the only signal. Flashing uses the existing flash rate.
- No inline scripts, no new dependencies, no build step.

---

## Review round 1 (2026-12-03)

An independent code review and a mock judging pass found the issues below. Each requirement has a regression test, except REQ-099 to REQ-101 which are documentation and are checked by static assertions.

**REQ-092** - A reveal re-render never restarts a page that is being left  
As a visitor, I want REVEAL pressed while a page is loading to leave the loading state alone.

- WHILE a navigation is in progress (the page definition on screen belongs to an older navigation token than the current one), THEN a REVEAL toggle updates the reveal state but does not re-render, and never calls `show()` on the lost view.
- WHEN a "page not found" notice reverts to the previous page, THEN that page is marked settled again so later REVEAL toggles re-render it.
- Regression: on page 777 in TUNING, press RED (go to 100), press REVEAL while 100 loads, type `200`. The digits go to the three-digit page entry, P777 is not redrawn, and the hash stays on the page being loaded.

**REQ-093** - Digit capture is released when navigation away starts  
As a visitor, I want the keypad back the moment I leave page 777.

- WHEN `navigateTo()` starts, THEN the lost view's digit capture is cleared before any await, so digits typed while the next page loads are never consumed as restore-code digits.
- `refresh()` on a view that has been left draws nothing and installs no capture.

**REQ-094** - Per-source timeout and fallback in the bulletin  
As a visitor, I want one stalled API not to hold up the other three.

- Each bulletin source has its own timeout (default 6 s). WHEN a source does not answer in time, THEN that source falls back to its cached payload, then to `null` (the per-line fallback text).
- The timeout timer is injectable, cleared as soon as the source settles, and registered with `engine/timers.js` by `main.js` so navigation cancels it.
- A late answer after the timeout is ignored.

**REQ-095** - Bulletin lines fill in independently  
As a visitor, I want each LAST BULLETIN line to appear as soon as its own source is ready.

- `loadBulletinSources()` accepts `onSource(name, result)` and calls it as each source settles.
- `composeBulletin(results, pending)` shows "..." only for the sources listed in `pending`; pending sources never count as failed.
- WHILE the bulletin refreshes, THEN lines that already have data keep it until their own source answers.
- The page stays exactly 24 × 40 at every step.

**REQ-096** - Reading saved progress does not depend on writing  
As a visitor with full storage, I want my saved progress to load.

- WHEN storage can be read but a write throws (for example quota exceeded), THEN `createSafeStorage()` still reads the saved value, so a RESTORED game loads as RESTORED.
- Failed writes fall back to memory; a value written in the session takes precedence over an older stored value that could not be overwritten, and a removal that could not be stored hides the stored value.
- No call throws.

**REQ-097** - Noise cells are hidden from assistive technology  
As a screen-reader user, I want hundreds of changing static cells not to appear in the accessibility tree.

- Cells that only carry static noise are marked `decor: true` by `lost-view.js` and rendered with `aria-hidden="true"` by `renderer.js`; the flag survives `enforceRowCells()`.
- Panel text (SIGNAL FOUND, FRAGMENTS n/4, the code prompt, NO CARRIER) is not marked and stays readable.
- Normal pages are unchanged: no cell outside the lost view carries the flag.

**REQ-098** - The locked index line is readable  
As a visitor, I want to see the P777 line on page 100.

- WHEN the game is not RESTORED, THEN the line shows "P777 ......... NO SIGNAL" with the dots and "P777" in cyan and "NO SIGNAL" in magenta (eight-colour palette only), no cell blue on black.
- The line stays 40 cells, keeps the words, and `pages/100.json` carries the same line with a readable colour.

**REQ-099** - README "For judges" states the real rule  
As a judge, I want to know that knowing the code does not skip the hunt.

- The README says that the LOCKED state never captures digits, so each of pages 200, 300, 400 and 500 must be shown once with REVEAL on before the code works on page 777.

**REQ-100** - Structure steering matches the tree  
As a maintainer, I want `.kiro/steering/structure.md` to describe the real repository.

- It lists `engine/scaler.js`, `engine/timers.js`, `test/fixes-round2.test.js`, `test/fixes-round3.test.js`, `tools/` (with `tools/hooks/`) and `.kiro/agents/`, and every other file in the tree.

**REQ-101** - Requirement counts are stated  
As a reader, I want to know how many requirements exist so that "REQ-0xx" is not read as a count.

- `README.md` and each `requirements.md` state the number of requirement IDs actually defined and say that the numbering has gaps.
- Defined counts: teletext-live 44 (IDs run to REQ-068 with 24 unused), lost-broadcast 33 (REQ-069 to REQ-101, no gaps), 77 in total.
