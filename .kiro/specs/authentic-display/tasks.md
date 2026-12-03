# Tasks - Authentic Display

Tasks continue from `.kiro/specs/page-from-api/tasks.md` (last used: T-94). They are ordered by dependency. Each task references the requirement IDs it satisfies (see `requirements.md` in this folder).

**Count: this file defines 104 tasks** (T-95 to T-113, T-126 to T-196 and T-217 to T-230; T-114 to T-125 belong to `page-from-api`).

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

## Records round (2026-12-03)

Requirements REQ-197 to REQ-206 are written first (`requirements.md`, same heading). Tests come before the change they check (`test/records-round.test.js`, plus edits to the tests that pinned the old behaviour).

- [x] **T-155** Write REQ-197 to REQ-206 in `requirements.md`, this section, and the count lines. _(REQ-197 to REQ-206)_
  Result 2026-12-03: 10 requirements, 11 tasks. Counts: 64 requirements here, 182 in all specs; 59 tasks here, 165 in all specs.

- [x] **T-156** Copy the session transcripts unchanged into `docs/kiro-sessions/transcripts/` after reading them for names, e-mail addresses, home paths and tokens; write the index `README.md`; mark the two CRLF `.jsonl` files `-text` in `.gitattributes`. _(REQ-197, REQ-198)_
  Result 2026-12-03: 29 files copied (13 prompts, 14 logs, 2 timed files), SHA-256 equal to the source files. A pattern scan and a read of every prompt found no name, e-mail address, home path or token. The public GitHub handle `SongT-50` appears in some output; it is already in the README badge and was left as it is. The agent column of the index is "inferred" where it was read from `FIRINGS.log` (the logs do not print the agent name).

- [x] **T-157** Correct the refusal record from `08_page610.timed.jsonl`: `LOG.md`, REQ-153, the `page-maker` prompt, `docs/kiro-sessions/README.md`, the test that pinned "none probed". _(REQ-199)_
  Result 2026-12-03: the transcript shows `probe_api` twice (both passed), `list_pages`, one repo check, then the refusal; no file and no log entry were written by the agent. `LOG.md` now says so, and that the rule changes were made by the `teletext-dev` agent in session 08a from a prompt written by a person.

- [x] **T-158** README, `tech.md`: the CI workflow ran. _(REQ-200)_
  Result 2026-12-03: first run on commit `1837e66`, green on `ubuntu-latest` and `windows-latest`; badge kept. The older results of T-149 and T-154 stay as history ("has not run on GitHub yet" was true then).

- [x] **T-159** Tests, then `tools/count-facts.mjs` `classifyFirings()` and the README wording. _(REQ-201)_
  Result 2026-12-03: `firings` replaces `firingsLines` and `firingsFailures`; the classes add up to `total` and the real log has none in `other`. Most failing write checks are runs against a half-written multi-file change.

- [x] **T-160** Tests, then page 910: "SITE FILES" total without the api class, the API bodies row, the three note rows, and the README paragraph. _(REQ-202)_
  Result 2026-12-03: the "MEASURED / NOT MEASURED" note rows are replaced by the scope note; the time statement moved to row 3 ("Time: tab visible and awake, 5 s beat") and the unmeasured count moved into the counts row ("API hidden"). Every row is still 40 cells.

- [x] **T-161** Tests, then `readBody()` in the six adapters, `bodyBytes` in their results, `apiBodies` in `engine/kiosk-log.js`, the pass-through in `engine/main.js`, and `tools/refresh-snapshots.mjs` (snapshots do not keep `bodyBytes`). _(REQ-203)_
  Result 2026-12-03: the helper is repeated in each adapter because adapters import nothing (the allowed helper list is unchanged). A response object without `text()` still works.

- [x] **T-162** Tests, then `PLACEHOLDER` in `engine/renderer.js`, its use in `engine/main.js` and the MCP server, and dim colouring of the dots. _(REQ-204)_
  Result 2026-12-03: `????` is gone from the engine; the contract checker and the MCP test look for `PLACEHOLDER` instead, so a missing binding is still found.

- [x] **T-163** Tests, then `style.css`: credit line 16 px, `#e8e8e8`, `--tt-credit-h` 3.5 rem. _(REQ-205)_
  Result 2026-12-03: contrast against `#0d0d0d` is above 7:1 for text and for the cyan links; the picture budget and the kiosk budget use the same variable. Not looked at in a browser at 1080p in this session: the check is by formula and by test.

- [x] **T-164** Wording: page 300 second row, README intro, "Adding a new page", project layout. _(REQ-206)_
  Result 2026-12-03: page 300 reads "N events, magnitude 4.5 and up"; the README says a live page is a page JSON plus an adapter.

- [x] **T-165** Update the count lines and the pinned totals; run the validator and the full test command; record the result. _(REQ-197 to REQ-206)_
  Result 2026-12-03: validator: all 12 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 455 tests, 455 pass, 0 fail (32 new: `test/records-round.test.js`). Not done: a fresh `git clone` run with `core.autocrlf=true`, a look at the credit line in a browser at 1080p, and nothing was committed.

## Round 3 (2026-12-03): the screen must explain itself

Requirements REQ-207 to REQ-212 are written first (`requirements.md`, same heading). Tests come before the change they check (`test/explain-round.test.js`, plus edits to the tests that pinned the old totals, the old kiosk list and the old page count).

- [x] **T-166** Write REQ-207 to REQ-212 in `requirements.md`, this section and the design, and the count lines. _(REQ-207 to REQ-212)_
  Result 2026-12-03: 6 requirements, 8 tasks. Counts: 70 requirements here, 188 in all specs; 67 tasks here, 173 in all specs.

- [x] **T-167** Tests first, then `engine/caption.js`: `DEFAULT_CAPTION`, `CAPTION_MAX`, `parseCaption()` (decode, strip control and bidi characters, collapse whitespace, cap at 120 code points, default) and `nextLabel()`. _(REQ-208, REQ-210)_
  Result 2026-12-03: parseCaption decodes with URLSearchParams, strips C0/C1 controls and bidi marks, collapses whitespace and cuts at 120 code points; nextLabel rounds seconds up and cuts the title at 24. 13 unit tests in test/explain-round.test.js.

- [x] **T-168** Tests first, then `index.html` (`#tt-caption`, `#tt-caption-text`, `#tt-next`) and `style.css` (`--tt-caption-h`, 28 px system font, kiosk-only, budget in the picture width and the frame height). _(REQ-207)_
  Result 2026-12-03: `#tt-caption` (classes tt-caption, tt-caption-text, tt-caption-next) sits between the frame and the credit footer; `--tt-caption-h` is 0px, and 108px under body.tt-kiosk; the kiosk picture width and frame min-height subtract it. Not looked at in a browser at 1080p: checked by formula and class-name tests.

- [x] **T-169** Tests first, then `pages/110.json`, its index entry, the `kiosk` array and `DEFAULT_KIOSK_PAGES`. _(REQ-209)_
  Result 2026-12-03: Page 110 written (generated once with `bitmapToSextants`, eight rising bars in magenta); index slot 11 (row 13, left); kiosk array and DEFAULT_KIOSK_PAGES start 100, 110. The existing ten slots did not move. The site address answered 200 before it was put on the page.

- [x] **T-170** Tests first, then `dueAt()` and `next()` in `engine/kiosk.js`, and in `engine/main.js` the caption (`textContent`), the once-per-second countdown and the title lookup. _(REQ-208, REQ-210)_
  Result 2026-12-03: `dueAt()` and `next()` added to createKiosk; main.js `initCaption()` sets the caption with textContent, and a single unregistered 1 s interval writes the label when it changes. Titles come from pages/NNN.json, one request per page.

- [x] **T-171** README "Kiosk mode" (caption, page 110, countdown, Korean example URL), page table, project layout; steering `product.md`, `structure.md`, `tech.md`. _(REQ-211)_
  Result 2026-12-03: README Kiosk section (caption, page 110, countdown, Korean example URL encoded and decoded), page table row, project layout; product, structure and tech steering updated.

- [x] **T-172** Update the count lines and the pinned totals in the specs, the README and the tests that state them. _(REQ-212)_
  Result 2026-12-03: Counts: 70 requirements here, 188 in all specs; 67 tasks here, 173 in all specs; pinned totals in authentic-display, round2 and pages-from-api tests, README intro and Facts table (pages 13, index slots 11).

- [x] **T-173** Run the validator and the full test command; record the result. _(REQ-207 to REQ-212)_
  Result 2026-12-03: validator: all 13 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 494 tests, 491 pass, 2 fail, 1 skipped (39 new, 31 of them in `test/explain-round.test.js`). The 2 failures are the two REQ-182 line-ending subtests, which already failed before this round: `git ls-files --eol` reports `i/crlf` for the two `-text` transcript `.jsonl` files that REQ-198 keeps byte for byte. Because of them `tools/count-facts.mjs` reports `fail: 2` and the Facts-table test, which requires 0, fails too. Not done: a look in a browser at 1080p, a fresh clone with `core.autocrlf=true`, and nothing was committed. Capacity note: page 110 took slot 11 of 16, five remain; the two capacity tests now ask for five free slots instead of six.

## Reveal regression (2026-12-03)

Spec first (REQ-213), then the failing test, then the fix.

- [x] **T-174** Write the failing test for the reveal regression, then fix it: the re-render uses the bindings last drawn. _(REQ-213)_
  Result 2026-12-03: `test/reveal-rerender.test.js` (15 tests) failed 13 of 15 against the old `renderCurrentPage`, which resolved the template against `{}`. Fix in `engine/main.js`: every data paint goes through `drawData`, which records the bindings and fetch time in `_drawn`; `renderCurrentPage` redraws from them (sub-pages through `layoutSubPages`, map rows through `buildMapRowsPage`, the error page as recorded); a new page definition clears `_drawn`. The cached pre-render now also draws page 500 map rows.

- [x] **T-175** Verify pages 200, 300, 400, 500, 600 and 610, run the validator, the full suite and a fresh-clone run, and keep the counts equal. _(REQ-213)_
  Result 2026-12-03: pages 200, 300 (all sub-pages), 400, 500, 600 (all sub-pages) and 610 verified with recorded or synthetic adapter responses, fresh and cached, reveal on and off, through the real adapters and the renderer. Counts: 71 requirements here, 189 in all specs; 69 tasks here, 175 in all specs; 509 tests. Not done: a look in a real browser; nothing was committed.

## Round 4 (2026-12-03): the board shows the agent's own work

Requirements REQ-214 to REQ-221 are written first (`requirements.md`, same heading). Tests come before the code they check (`test/build-status.test.js`, `test/try.test.js`, `test/wording.test.js`, plus edits to the tests that pinned the old totals and the old page count).

- [x] **T-176** Write REQ-214 to REQ-221 in `requirements.md`, this section and the design, and the count lines. _(REQ-214 to REQ-221)_
  Result 2026-12-03: REQ-214 to REQ-221 written in `requirements.md`, the Round 4 section here and in `design.md`; count lines now 79 requirements and 79 tasks in this spec, 197 requirements and 185 tasks in all four.

- [x] **T-177** Tests first, then `tools/hooks/status.mjs`: pure `nextStatus` and `writeBuildStatus` with injected clock and file system. _(REQ-214)_
  Result 2026-12-03: `tools/hooks/status.mjs`: `nextStatus` is pure (no clock, no fs, no env); `writeBuildStatus` takes `fs`, `now`, `file` and `warn`, writes a temp file and renames it, falls back to a direct write, and never throws. 7 + 4 tests in `test/build-status.test.js`.

- [x] **T-178** Tests first, then wire `session-start.mjs`, `post-write.mjs` and `stop.mjs` to write `data/build-status.json` (`TTL_BUILD_STATUS` override, write errors swallowed); commit the first record. _(REQ-215)_
  Result 2026-12-03: `session-start.mjs`, `post-write.mjs` and `stop.mjs` call `writeBuildStatus` after `logFiring`; exit codes and printed output are unchanged. `TTL_BUILD_STATUS` redirects the file. Tests run the two short hooks as subprocesses against a scratch folder, including an unwritable path (exit 0, one stderr line); `stop.mjs` is checked by reading it, because it runs the whole suite. `data/build-status.json` is the first record, made by the real writer.

- [x] **T-179** Tests first, then `engine/build-status-view.js`, `pages/920.json`, the index slot, and the kiosk refusals in `engine/kiosk.js` and `tools/validate-pages.mjs`. _(REQ-216, REQ-217)_
  Result 2026-12-03: `engine/build-status-view.js` (parse, bindings, page, loader), `pages/920.json`, index slot 12 (`920 Build status`, slots 1 to 11 did not move), `920` added to `HIDDEN` in `engine/kiosk.js` and refused by the validator. 6 states (green, failing, no checks yet, huge values, missing, unreadable) render 24 x 40 with the eight colours; colour rules, strip order and the note are tested. Amended 2026-12-03 (no new ids): the state line shows test counts, `ALL GREEN 564/564`, `3 FAILING 561/564`, `VALIDATOR FAIL 564/564` (REQ-216); tests first.

- [x] **T-180** Wire page 920 in `engine/main.js`: no-store fetch, 3 s page-scoped timer, token check, skip identical redraws, reveal redraw. _(REQ-217)_
  Result 2026-12-03: `renderBuildStatusPage` in `engine/main.js`: `cache: 'no-store'` fetch of `data/build-status.json`, token check, 3 s `registerTimer` that releases itself, identical redraws skipped, a REVEAL toggle repaints the last picture (`_drawn`). No `setInterval`, no other origin. Not looked at in a browser; checked by source-pattern tests and the Node page model.

- [x] **T-181** Tests first, then `tools/mcp/try.mjs` (`--verbose`, `--fetch`, error exits). _(REQ-218)_
  Result 2026-12-03: `tools/mcp/try.mjs`: spawns the real server, `initialize`, `notifications/initialized`, `tools/call render_page`; prints block 1 exactly as returned; `--verbose` and `--fetch` as specified; one-line errors with exit 1; 20 s limit. 8 tests in `test/try.test.js`, including a cell-for-cell comparison of pages 100 and 610 with the renderer. `--fetch` was not run against the internet. Amended 2026-12-03 (no new ids): default output now uses the bundled snapshot as bindings with a `bindings: bundled snapshot of <date>` line, `--raw` keeps the placeholders, and `render_page` never prints the raw `__rows__` marker (an unfilled slot is one placeholder row); `test/try.test.js` and `test/mcp.test.js` were written first and failed.

- [x] **T-182** README "Try it in 60 seconds" box, README and `docs/kiro-sessions/README.md` entries for `try.mjs`, page 920 and the build-status file. _(REQ-219)_
  Result 2026-12-03: README "Try it in 60 seconds" box (three commands, one sentence, what each needs), page 920 table row, hooks section "Build status on the board", project layout, `docs/kiro-sessions/README.md` line for `try.mjs`.

- [x] **T-183** Wording sweep in README, `docs/`, steering, agents, the MCP server header and the specs; `test/wording.test.js` keeps it. _(REQ-220)_
  Result 2026-12-03: Searched README, `docs/` (not the transcripts), steering, agents, the skill, the MCP server header and the three older specs. No "only such", "first of its kind" or "6 ms" claim existed. Changed: "SEE the screen" and "the agent sees" (`page-maker.json`, `teletext-screen.mjs`, page-from-api requirements and design) to "reads the rendered 40 x 24 grid as text"; "24 rows cost 1.9 kB, not 20 kB" to a plain size; the limits sentence is in the README MCP paragraph only. `test/wording.test.js` keeps this.

- [x] **T-184** Steering (`product.md`, `structure.md`, `tech.md`), count lines and pinned totals. _(REQ-221)_
  Result 2026-12-03: `product.md` (row 920), `structure.md` (new files, the `data/build-status.json` exception, a Build status rule), `tech.md` (build status, try.mjs); README intro and Facts table; page-from-api count line; pinned totals in `authentic-display`, `round2`, `pages-from-api` and `explain-round` tests; the two capacity tests now ask for four free slots instead of five.

- [x] **T-185** Run the validator, the full test command and a fresh-clone run; record the real result. _(REQ-214 to REQ-221)_
  Result 2026-12-03: validator: all 14 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 564 tests, 564 pass, 0 fail, 0 skipped (55 new: 37 in `test/build-status.test.js`, 8 in `test/try.test.js`, 10 in `test/wording.test.js`). A fresh `git clone` of HEAD with the uncommitted working tree copied over it (nothing is committed, so a plain clone would not contain the round): same result, 14 pages valid, 564 of 564. Counts: 79 requirements here, 197 in all specs; 79 tasks here, 185 in all specs; 14 pages, 12 of 16 index slots. Not done: a look at page 920 in a real browser, `try.mjs --fetch` against the live internet, a clone with `core.autocrlf=true`, and nothing was committed. The 85 skipped lines of `FIRINGS.log` are not counted as checks by page 920, on purpose.

  Amendment 2026-12-03 (two fixes, no new ids; tests written first and seen failing): REQ-216 state line shows test counts (ALL GREEN 564/564), REQ-218 	ry.mjs draws the bundled snapshot by default (--raw, --fetch) and 
ender_page never prints the raw __rows__ marker. Real run after the fixes: validator all 14 page files valid; 
ode --test 570 tests, 570 pass, 0 fail, 0 skipped (6 new: 4 in 	est/build-status.test.js, 2 in 	est/mcp.test.js, 	est/try.test.js rewritten, 10 tests there now). Counts unchanged otherwise: 197 requirements, 185 tasks. Nothing was committed.

## Header clock and transcripts 12 to 17 (2026-12-03)

Requirements REQ-222 (new) and the amendments to REQ-197 and REQ-198 are written first (`requirements.md`, same heading). Tests come before the code they check (`test/header-clock.test.js`, plus edits to `test/records-round.test.js`).

- [x] **T-186** Write `test/header-clock.test.js` and see it fail; add `engine/header-time.js`, make `renderPage` stamp row 0, point `engine/clock.js` at the shared segment builder; say in the `render_page` tool description and the README that the MCP output keeps a fixed placeholder clock. _(REQ-222)_
  Result 2026-12-03: `test/header-clock.test.js` (25 tests) was written first and failed 20 of 25 on the old code. Cause: the page files carry `01Dec 00:00:00` in row 0 and `startClock` writes only when the second changes, so the placeholder stayed up to the next second boundary. Fix: new `engine/header-time.js` (segment builder and `stampHeaderTime`), `renderPage(pageObj, gridEl, now = new Date())` stamps row 0 first, `engine/clock.js` imports the shared builder. After the fix 25 of 25 pass: all 14 page files, three sub-pages of 300, string and cell-array rows, a non-header row 0 left alone, the one `renderPage` call in `main.js`. `test/reveal-rerender.test.js` masks the 14 clock cells in its grid snapshots because it draws one page at two moments; every other cell is still compared. The MCP tool description and the README say that `render_page` keeps the fixed placeholder clock `01Dec 00:00:00`. Not looked at in a browser: the claim rests on the stamp running in the same synchronous call that builds the cells.

- [x] **T-187** Read the files of sessions 12 to 17 for names, e-mail addresses, home paths and tokens; copy them into `docs/kiro-sessions/transcripts/` (one path shortened, noted in the index); add the six index rows; state which sessions are not recorded; update the pinned file counts in `test/records-round.test.js`. _(REQ-197, REQ-198)_
  Result 2026-12-03: sessions 12 to 17 (12 files: 6 prompts, 5 logs and 1 timed file; the folder now has 19 `.md` prompts, 19 `.log` and 3 `.jsonl`, besides its `README.md`) read for names, e-mail addresses, home paths and tokens: none, apart from the temporary-folder path in `12_records-and-polish.md` (contains the machine user name), which is written `<temp>/transcripts` in the copy; the other 11 copied files have the same SHA-256 as the sources. The public GitHub handle in the repository URL appears in sessions 12 and 13 and was left, as in REQ-197. The index has rows 12 to 17 and says which sessions are not recorded: the first seven (2026-12-01) and session 18, until a later commit. Test pins in `test/records-round.test.js` updated and three tests added. Found and not changed: the spec amendments of session 17 are dated 2026-12-03, while its commit is dated 2026-12-03.

- [x] **T-188** Count lines and pinned totals; run the validator, the full test command and a fresh-clone run; record the real result. _(REQ-222, REQ-197, REQ-198)_
  Result 2026-12-03: counts now 198 requirements (80 here), 188 tasks (82 here, all ticked), 14 pages, 12 of 16 slots; the page-from-api count line said "define 150" for 44 + 33 + 79 and now says 157 for 44 + 33 + 80. Validator: all 14 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 598 tests, 598 pass, 0 fail, 0 skipped (28 new: 25 in `test/header-clock.test.js`, 3 in `test/records-round.test.js`). Fresh clone with `core.autocrlf=true` of HEAD with the 32 changed and new files copied over it: same two lines, and `git ls-files --eol` shows CRLF only for the two `-text` transcripts. Nothing is committed.


## Round 5 (2026-12-03): package and audit

Requirements REQ-223 to REQ-228 are written first (`requirements.md`, same heading). Tests come before the files they check (`test/power-audit.test.js`).

- [x] **T-189** Write REQ-223 to REQ-228 in `requirements.md`, this section and the design, and the count lines. _(REQ-223 to REQ-228)_
  Result 2026-12-03: REQ-223 to REQ-228 written in `requirements.md`, the Round 5 section here and in `design.md`; count lines now 86 requirements and 90 tasks in this spec, 204 requirements and 196 tasks in all four.

- [x] **T-190** Tests first: `test/power-audit.test.js` (manifest, layout, identical copies, `mcp.json`, README section, citation integrity over all four specs). _(REQ-223, REQ-224, REQ-225, REQ-227)_
  Result 2026-12-03: `test/power-audit.test.js`, 21 tests in 5 groups (manifest and layout, identical copies and `mcp.json`, README section and LOG entry, audit report, citation integrity). Written before the Power files and the report. At the first run, after the Power files existed but before the report and the LOG entry, 15 of the 17 tests that could run passed; the LOG-entry test and the audit-report group failed because those files did not exist yet.

- [x] **T-191** Create `powers/teletext-page-author/` (`plugin.json`, `mcp.json`, `dev.kiro/INSTRUCTIONS.md`, copies of the skill and the three steering files); list `powers/` in `structure.md`. _(REQ-223, REQ-224)_
  Result 2026-12-03: `powers/teletext-page-author/` with `plugin.json`, `mcp.json`, `dev.kiro/INSTRUCTIONS.md`, `skills/add-teletext-page/SKILL.md` and `dev.kiro/steering/{product,structure,tech}.md` (copies, byte-equal to their sources). `structure.md` lists `powers/teletext-page-author/` and `powers/` in the root rule.

- [x] **T-192** Install the Power with `kiro-cli powers install`, record the real output, write the README section "Use it in your own Kiro". _(REQ-225)_
  Result 2026-12-03: `kiro-cli powers install <path>` printed `Installed power "teletext-page-author"` (exit 0); the files are in `~/.kiro/powers/installed/teletext-page-author`. The README section "Use it in your own Kiro" has the command. Manual step left and not claimed: activation by keyword in a new chat, and the IDE route (Powers panel, Add Custom Power). `kiro-cli powers` has `install` and `uninstall` and no `list`.

- [x] **T-193** Audit the four specs one after another (no sub-agent tool in this session), write `docs/kiro-sessions/AUDIT-2026-12-03.md`. _(REQ-226)_
  Result 2026-12-03: four specs audited one after another, because this session had no sub-agent tool; `docs/kiro-sessions/AUDIT-2026-12-03.md`. Findings: REQ-032 uncited, T-29 and T-30 cite words, T-39 superseded in part, T-30 and T-94 have no recorded result, REQ-050 and REQ-052 have no test. The other two specs had no drift.

- [x] **T-194** Repair the citation drift in `teletext-live/tasks.md` (T-18, T-29, T-30). _(REQ-227)_
  Result 2026-12-03: T-18 cites REQ-032, T-29 cites REQ-040 to REQ-046, T-30 cites the ids that existed then; audit notes under T-30, T-39 and T-94. `test/power-audit.test.js` now fails on an uncited REQ, a task without an id and an undefined id, over all four specs.

- [x] **T-195** Add the LOG.md entry for this round: what ran and what did not. _(REQ-228)_
  Result 2026-12-03: `docs/kiro-sessions/LOG.md` has the Round 5 entry: the install ran, the sub-agents did not (no sub-agent tool in this session), the manual steps left.

- [x] **T-196** Count lines and pinned totals; run the validator, the full test command and a fresh-clone run; record the real result. _(REQ-223 to REQ-228)_
  Result 2026-12-03: Count lines (86 requirements and 90 tasks here, 204 and 196 in all four), the README sentence and Facts table, and the totals pinned in `test/authentic-display.test.js`, `test/round2.test.js` and `test/pages-from-api.test.js` updated. `node tools/validate-pages.mjs` reports all 14 page files valid; `node --test "test/*.test.js" test/grid-invariant.js`: 622 tests, 622 pass, 0 fail, 0 skipped (21 new, all in `test/power-audit.test.js`; 601 before). Fresh clone with `core.autocrlf=true` of HEAD with the 23 changed and new files copied over it: same two lines, and `git ls-files --eol` shows CRLF only for the `-text` transcripts. Nothing is committed.


## Trial round (2026-12-03): notes from the screen and housekeeping

Requirements REQ-249 to REQ-251 and the amendments to REQ-197 and REQ-198 are written first (`requirements.md`, same heading). Tests come before the files they check (`test/trial-round.test.js`, plus edits to `test/records-round.test.js`).

- [x] **T-217** Write REQ-249 to REQ-251 and the two amendments in `requirements.md`, this section and the design, and the count lines. _(REQ-249 to REQ-251, REQ-197, REQ-198)_
  Result 2026-12-03: written; count lines 89 requirements and 96 tasks in this spec, 227 requirements and 222 tasks in all four.

- [x] **T-218** Tests first: `test/trial-round.test.js` (page 300 title and rows, index entry, fallback index, README table, fullscreen text on pages 101 and 110 and in the README, `docs/TRIAL.md`, transcripts 18 to 23 and their index) and the changed pins in `test/records-round.test.js`. _(REQ-249, REQ-250, REQ-251, REQ-197, REQ-198)_
  Result 2026-12-03: `test/trial-round.test.js` (18 tests in 4 groups) was written before any page, README or docs change and failed 16 of 18 on the old files (the two that passed were the unchanged-data checks of page 300). The pins of REQ-197, REQ-198 and REQ-206 in `test/records-round.test.js`, and the label pins in `test/explain-round.test.js`, were changed to the new state; none was loosened (the 40-cell and sub-page checks are as before).

- [x] **T-219** Page 300 says "world": title, double-height row, count row, index entry on page 100, fallback index in `engine/main.js`, README page table. _(REQ-249)_
  Result 2026-12-03: `pages/300.json`: title `WORLD EARTHQUAKES`, double-height row `WORLD EARTHQUAKES M4.5+ 24H`, count row `{{count}} events worldwide, M4.5+` (a first draft with "magnitude 4.5+" was 45 cells and was shortened to 40). `pages/100.json` slot 4 reads `300 World quakes` (20 cells, no slot moved), the fallback index in `engine/main.js` and the README table and countdown example say the same. The validator accepts all 16 pages.

- [x] **T-220** Fullscreen guidance on pages 101 and 110 and in the README kiosk section. _(REQ-250)_
  Result 2026-12-03: Page 101 has a FULLSCREEN block (heading and two lines) and a shorter NAVIGATION, FASTEXT and HOLD block; every earlier fact, the REQ-083 hint, `910 = log (x x resets)` and the absence of `F5` and `F6` are kept. Page 110 has `Fullscreen: F11, Mac Ctrl+Cmd+F` on row 22. The README kiosk section gives the reason (user gesture) and the two shortcuts. No code changed; the `f` key stays. The kiosk has no operator help text, and the caption is for passers-by, so the caption is not changed.

- [x] **T-221** Write `docs/TRIAL.md` and point to it from `docs/kiro-sessions/README.md`. _(REQ-251)_
  Result 2026-12-03: `docs/TRIAL.md` has the statement of scope, five findings (F5, the machine timestamp, world earthquakes, fullscreen, the auction request) each with what was found, what was changed and requirement ids, and the one reaction quoted as the author reported it. It has no measured figure and says page 910 holds them. `docs/kiro-sessions/README.md` links to it.

- [x] **T-222** Read the files of sessions 18 to 23, copy them into `docs/kiro-sessions/transcripts/`, extend the index, state what is not recorded; count lines and pinned totals; run the validator, the full test command and a fresh-clone run and record the real result. _(REQ-197, REQ-198, REQ-249, REQ-250, REQ-251)_
  Result 2026-12-03: sessions 18 to 23 (12 files: 6 prompts, 3 logs and 3 timed files; the folder now has 25 `.md` prompts, 22 `.log` and 6 `.jsonl`, besides its `README.md`) were read for names, e-mail addresses, home paths and tokens before copying: none. The author had already shortened the machine paths to `<home>` and `<temp>`; the copies have the same SHA-256 as the files received. The index has rows 18 to 23, says that the first seven sessions and session 24 are not recorded, and that the folder holds sessions 01 to 23. Count lines: 227 requirements (89 here), 222 tasks (96 here, all ticked), 16 pages, 14 of 16 slots. Validator: all 16 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 765 tests, 765 pass, 0 fail, 0 skipped (18 new, all in `test/trial-round.test.js`; 747 before). Fresh clone with `core.autocrlf=true` of HEAD with the 37 changed and new files copied over it: same two lines, and `git ls-files --eol` shows CRLF only for the three tracked `-text` transcripts. Not looked at in a browser: the layout of pages 101, 110 and 300 is checked cell by cell in Node. Nothing is committed.

## Consistency round 2 (2026-12-03): record and wording problems

- [x] **T-223** Write REQ-252 to REQ-257 in `requirements.md`, this section and the design, and the count lines. _(REQ-252 to REQ-257)_
  Result 2026-12-03: written first; count lines 95 requirements and 104 tasks in this spec, 233 requirements and 230 tasks in all four.
- [x] **T-224** Tests first: `test/consistency-round2.test.js`, and the amended pins in `test/build-status.test.js`; run them and record which fail. _(REQ-252 to REQ-257)_
  Result 2026-12-03: the new file (31 tests in 6 groups) was run before any change: 27 failed and 4 passed. The four that passed had a subject that was already right: every LOG entry has a date, the credit fields of the page JSON, the commit step adds one file with one message, and the sentences giving property-test numbers. (One more test, the loop-count pin of REQ-257, failed on the first run because of a mistake in the test itself, a 1 000-iteration generator check, and was fixed.) Item 6 of the review (the number of property-test cases) found no wrong sentence: every number in README, docs, specs and steering already equalled the loops (500 in `test/properties.test.js`, 1 000 in `test/grid-invariant.js`), so nothing was rewritten and the test only pins them.
- [x] **T-225** `docs/kiro-sessions/LOG.md`, `docs/kiro-sessions/README.md`, and the wrong-day marks of the Rules round 3 amendment. _(REQ-252)_
  Result 2026-12-03: the LOG entries for sessions 22 and 23 name the `teletext-dev` agent and the prompt written by a person, and say why `page-maker` was not used; the last entry is dated 2026-12-03; "2026-12-04" now appears only as the deadline.
- [x] **T-226** Page 920: session line and strip legend. _(REQ-253)_
  Result 2026-12-03: `Session: <n> checks, <m> failed earlier`; row 19 `Last 24 checks`, `STRIP_COL` 16, no `now` label; pins in `test/build-status.test.js` amended.
- [x] **T-227** `formatLocalTime` offset option, `render_page` `tz`, `try.mjs --tz`, the README box. _(REQ-254)_
  Result 2026-12-03: `formatLocalTime(value, { tzOffsetMin })`; `render_page` imports it and takes `tz` (default +00:00, bad values refused); the two old pins of the raw ISO row (`test/mcp.test.js`, `test/try.test.js`) now expect `02Jan 03:04 +00:00` and `03Dec 03:00 +00:00`; README box uses `--fetch` and lists what differs.
- [x] **T-228** Read the three providers' terms again and rewrite the "Not verified" cells. _(REQ-255)_
  Result 2026-12-03: USGS (copyrights page: public domain, credit request, quoted), Korea Public Data Portal (dataset 15141809 page: "이용허락범위 제한 없음", free of charge, quoted). Where The ISS At stays "not verified": the developer, home and about pages hold no licence (only "© 2013 Linzig, LLC"); `/terms` and `/w/terms` returned no page. Two earlier dataset-page guesses (15141808, others) were different APIs and were not used.
- [x] **T-229** README "After the submission deadline" and the workflow guard step. _(REQ-256)_
  Result 2026-12-03: new README section; step `Guard, only the data file may change` before the commit step, same `if`; the test runs the script in a scratch repo (clean, data file only, another tracked file, untracked file, deleted data file). The tag was not created.
- [x] **T-230** Property-test count pin, steering and Power copies, README Facts table, validator, full suite and a fresh-clone run. _(REQ-257)_
  Result 2026-12-03: the property-test pin is part of `test/consistency-round2.test.js`; steering `tech.md` and `structure.md` and their Power copies updated; README Facts table equals `node tools/count-facts.mjs` (233 requirements, 230 tasks, all ticked, 796 tests). Validator: all 16 page files valid. `node --test "test/*.test.js" test/grid-invariant.js`: 796 tests, 796 pass, 0 fail, 0 skipped. Fresh clone with core.autocrlf=true (HEAD plus the 31 changed and new files): same result.