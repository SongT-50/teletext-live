# Tasks — Teletext Live

Tasks are ordered by dependency. Complete each task before starting the next unless marked as parallelisable with a sibling. Each task references the requirement IDs it satisfies.

---

## Phase 1 — Static shell

- [x] **T-01** Create `index.html`: single entry point with the 40 × 24 grid container element, no inline scripts, `<script type="module" src="engine/main.js">`, and a `<noscript>` message. _(REQ-001)_

- [x] **T-02** Create `style.css`: CSS custom properties for the eight teletext colours (`--tt-black` … `--tt-white`), monospace font stack, grid/flexbox layout for 24 rows of 40 `tt-cell` spans, double-height row rule, flash keyframe animation, Fastext bar styles, and viewport-scaling rule for narrow screens. _(REQ-002, REQ-003, REQ-004, REQ-005, REQ-051)_

- [x] **T-03** Create `engine/renderer.js`: exports `renderPage(pageObj, gridEl)`. Accepts a fully-resolved page object (24 row objects, each with a 40-element `cells` array), clears the grid element, and writes `<span class="tt-cell" data-fg data-bg data-flash data-conceal data-double-height>` elements. Pads short rows, truncates long rows, substitutes white-on-black for unknown colour names. _(REQ-001, REQ-002, REQ-004, REQ-005, REQ-006, REQ-015)_

- [x] **T-04** Write unit tests for `renderer.js` in `test/renderer.test.js` covering all cases in the test strategy table. Run with `node --test`. _(REQ-001, REQ-002)_

---

## Phase 2 — Navigation FSM and clock

- [x] **T-05** Create `engine/navigator.js`: three-digit input FSM. Handles `keydown` for digits 0–9, function keys F1–F4 (Fastext), HOLD (F5 / `h`), REVEAL (F6 / `r`). Emits a `navigate` custom event when three digits are entered. Implements rolling header counter during digit entry. _(REQ-010, REQ-013, REQ-014, REQ-015)_

- [x] **T-06** Add on-screen keypad markup to `index.html` and wire it to the same FSM in `navigator.js` so tap events are indistinguishable from keyboard events. _(REQ-011)_

- [x] **T-07** Create `engine/clock.js`: exports `startClock(headerRowEl)`. Updates only the time cells in row 0 every second using `requestAnimationFrame` gated by a 1 s threshold. Format: `HH:MM:SS`, `Weekday DD Mon`. _(REQ-020)_

---

## Phase 3 — Data infrastructure

- [x] **T-08** Create `engine/cache.js`: exports `readCache(sourceKey)` → `{payload, timestamp}|null` and `writeCache(sourceKey, payload)`. Wraps `localStorage` in a try/catch; silently degrades if storage is unavailable. _(REQ-034)_

- [x] **T-09** Create `engine/main.js`: boots the app. Reads URL hash → initial page, listens for `navigate` events from `navigator.js`, loads `/pages/<NNN>.json`, resolves source bindings (dynamic `import()` of the adapter, then cache fallback, then error state synthesis), calls `renderer.renderPage()`, updates the URL hash, starts the clock. _(REQ-010, REQ-012, REQ-030, REQ-031, REQ-033)_

- [x] **T-10** Write the property-based 40 × 24 invariant test in `test/grid-invariant.js`. Hand-rolled generator, 1 000 random page objects per run, asserts post-render row and cell counts. _(REQ-001)_

---

## Phase 4 — Source adapters _(T-11 through T-14 are parallelisable)_

- [x] **T-11** Create `sources/weather.js`: fetches Open-Meteo for ~10 cities (Seoul, London, New York, Tokyo, Sydney, Lagos, São Paulo, Mumbai, Cairo, Toronto). Returns bindings for temperature (°C) and WMO weather-code label per city. Handles network errors. _(REQ-042)_

- [x] **T-12** Create `sources/earthquakes.js`: fetches USGS 4.5-day GeoJSON feed. Returns `__rows__` array for sub-page splitting; each row ≤ 40 chars showing magnitude, location, depth. Handles empty feature list and network errors. _(REQ-043)_

- [x] **T-13** Create `sources/currency.js`: fetches Frankfurter `/latest?from=USD` and `/latest?from=EUR`. Merges into bindings for GBP, JPY, KRW, CNY, CAD, AUD, CHF, INR, BRL. Handles errors. _(REQ-044)_

- [x] **T-14** Create `sources/iss.js`: fetches `https://api.wheretheiss.at/v1/satellites/25544`. Returns lat, lon, altitude, velocity bindings and a `__mapRow__` block-graphics string of 40 chars with the ISS plotted on a simplified world outline. Auto-refresh every 5 s is managed by `main.js` when page 500 is active. _(REQ-045)_

- [x] **T-15** Write source unit tests in `test/sources.test.js` for all four adapters (happy path + error path) using a mock `fetch` global injected via `globalThis.fetch`. _(REQ-031, REQ-033)_

---

## Phase 5 — Page definitions _(T-16 through T-22 are parallelisable)_

- [x] **T-16** Create `pages/100.json`: static index listing all 7 pages with one-line descriptions. 40 × 24 exactly. Fastext: green → 101, yellow → 200. _(REQ-040)_

- [x] **T-17** Create `pages/101.json`: static about/help page. Covers digit navigation, Fastext keys, HOLD, REVEAL, URL hash sharing. 40 × 24 exactly. Fastext: red → 100. _(REQ-041)_

- [x] **T-18** Create `pages/200.json`: weather page with `"source": "weather"`, `refreshSeconds: 300`. Rows contain `{{CITY_temp}}` and `{{CITY_condition}}` bindings for all 10 cities, source URL row, `{{fetchTime}}` row. 40 × 24 exactly. _(REQ-042, REQ-032)_

- [x] **T-19** Create `pages/300.json`: earthquakes page with `"source": "earthquakes"`, `refreshSeconds: 300`, `subPageRotateSeconds: 10`. Static header rows + `__rows__` injection zone. Error state rows declared inline. 40 × 24 base template. _(REQ-043)_

- [x] **T-20** Create `pages/400.json`: currency page with `"source": "currency"`, `refreshSeconds: 600`. Full example from design.md, verified 40 × 24. _(REQ-044)_

- [x] **T-21** Create `pages/500.json`: ISS page with `"source": "iss"`, `refreshSeconds: 5`. Rows show lat/lon/alt/velocity bindings and a `__mapRow__` injection zone. 40 × 24 exactly. _(REQ-045)_

- [x] **T-22** Create `pages/900.json`: meta page. Static rows that instruct the engine to render the JSON source of the last-visited page (special `"source": "meta"` or engine-handled magic key). 40 × 24 exactly. _(REQ-046)_

---

## Phase 6 — Sub-pages and special features

- [x] **T-23** Implement sub-page rotation in `main.js` / `navigator.js`: when a rendered page has more than one sub-page, start a timer using `subPageRotateSeconds`, advance the sub-page index, re-render. HOLD suspends the timer and shows "HOLD" in the header. _(REQ-014, REQ-043)_

- [x] **T-24** Implement REVEAL in `renderer.js`: toggle a module-level `revealActive` flag; when toggled, re-render cells with `data-conceal` to show/hide their `ch` value without a full page reload. _(REQ-015)_

- [x] **T-25** Implement the Fastext bar: `renderer.js` reads the page's `fastext` object and fills row 23 with four colour-labelled segments. `navigator.js` maps F1–F4 / on-screen button clicks to their page numbers. _(REQ-013)_

- [x] **T-26** Implement ISS 5-second auto-refresh: `main.js` detects `page === 500` and `refreshSeconds === 5`, sets an interval that calls the source adapter and patches only the changed cells in the grid rather than a full re-render. _(REQ-045)_

---

## Phase 7 — Polish and validation

- [x] **T-27** Add keyboard focus management: all on-screen controls (digit buttons, Fastext keys, HOLD, REVEAL) have `tabindex="0"` and `role="button"` or appropriate ARIA roles. Tab order matches visual layout. _(REQ-050)_

- [x] **T-28** Add `aria-label` to the grid container (`role="region"`, `aria-label="Teletext display"`) and to each interactive control. _(REQ-050)_

- [x] **T-29** Write `test/smoke.sh`: starts `python3 -m http.server 8765`, curls each of the 7 page URLs, checks for `<!DOCTYPE html>` in the response, kills the server. _(REQ-040 to REQ-046)_

- [x] **T-30** Run all tests (`node --test test/renderer.test.js test/sources.test.js test/grid-invariant.js`), fix any failures. Confirm zero console errors on first load in Chrome and Firefox. _(REQ-001 to REQ-006, REQ-010 to REQ-015, REQ-020, REQ-030 to REQ-034, REQ-040 to REQ-046: every requirement defined when this task was written)_
  Audit note 2026-12-03 (T-193): the run was ticked without a recorded result and the result is not reconstructed here. The current result is in T-196 of `authentic-display/tasks.md`.

- [x] **T-31** Create `README.md` at the repo root: one paragraph on what the project is, how to run locally (`npx serve .` or `python3 -m http.server`), how to add a new page (drop a JSON in `/pages/`, add an adapter in `/sources/`). _(REQ-030, REQ-031)_

---

## Dependency order summary

```
T-01 T-02
      └─ T-03 → T-04
T-05 → T-06
T-07
T-08 → T-09 (needs T-03, T-05, T-07, T-08)
T-10 (needs T-03)
T-11..T-14 (parallel, need T-08)
T-15 (needs T-11..T-14)
T-16..T-22 (parallel, need T-09)
T-23..T-26 (need T-09, T-16..T-22)
T-27..T-31 (final polish, need everything above)
```

---

## Phase 8 — Bug-fix and polish pass (2026-12-01)

- [x] **T-32** Fix grid clipping (REQ-052): remove `overflow: hidden` from `#tt-grid`; move it to `#tt-grid-wrapper`. Add `flex-shrink: 0` and `min-width: 1ch` to `.tt-cell` to prevent any column compression. _(REQ-052)_

- [x] **T-33** Implement full-viewport scaling (REQ-053): create `engine/scaler.js` exporting `initScaler()`. On load and on resize, compute a uniform `transform: scale(sf)` for `#tt-grid` where `sf = min(availW/naturalW, availH/naturalH)`. Set `#tt-grid-wrapper` width/height to the scaled footprint so the flex layout accounts for it. Update `index.html` to wrap `#tt-grid` in `#tt-grid-wrapper`. Restructure `#tt-frame` as `flex-direction: row` on wide screens, `column` on narrow. Call `initScaler()` from `engine/main.js` during boot. _(REQ-051, REQ-053)_

- [x] **T-34** Handle `hashchange` event (REQ-054): in `engine/main.js` `boot()`, add a `window.addEventListener('hashchange', ...)` listener. When the new hash is a valid 3-digit page number different from `_currentPageNum`, call `navigateTo()`. _(REQ-012, REQ-054)_

- [x] **T-35** Show cached weather data immediately (REQ-056): in `main.js` `resolveAndRender()`, read the cache before starting the network fetch and render immediately if a cache entry exists. After the fetch completes, update the display with fresh data. _(REQ-034, REQ-056)_

- [x] **T-36** Fastext bar: coloured text on black (REQ-055): change `buildFastextBar()` in `engine/renderer.js` to emit cells with `fg: colour, bg: 'black'` instead of `fg: 'black', bg: colour`. _(REQ-055)_

- [x] **T-37** Redraw ISS world map (REQ-057): rewrite `BASE_MAP` in `sources/iss.js` with more accurate continent outlines at 10 rows × 40 cols. Change ISS marker to a flashing white `█` (U+2588) by returning the ISS row as a mixed-colour cell array in `__mapRows__`. Add `renderWithMapRows()` to `main.js` that replaces `{{mapRowN}}` rows with the rich row objects after the normal text-binding pass. _(REQ-045, REQ-057)_

- [x] **T-38** Fix GitHub URL on page 100 (REQ-058): update `pages/100.json` row 22 from `github.com/teletext-live` to `github.com/SongT-50/teletext-live`. _(REQ-040, REQ-058)_

---

## Phase 9 — Bug-fix and polish pass round 2 (2026-12)

- [x] **T-39** Fix right-column clipping (REQ-059): change `#tt-grid` in `style.css` to `box-sizing: content-box` and replace `border: 2px solid #333` with `outline: 2px solid #333` so the border draws outside the content box and the 40ch width is preserved. Update scaler.js to measure natural grid size via `getBoundingClientRect()` (after resetting transform) and to read keypad width from `controlsEl.getBoundingClientRect().width` instead of a constant. Increase `#tt-controls` to 240 px wide, `.tt-digit/.tt-btn` min-height to 48 px and font-size to 1.1 rem, `.tt-fastext-key` min-height to 44 px; narrow-screen max-width to 360 px. Add CSS static assertions in `test/fixes-round2.test.js`. _(REQ-059, REQ-063)_
  Audit note 2026-12-03 (T-193): superseded in part. `box-sizing: content-box` and the keypad sizes still hold (`test/fixes-round2.test.js`, REQ-059, REQ-063). `engine/scaler.js` was rewritten in T-104 (REQ-131): it measures with `offsetWidth` and `clientWidth` in `computeScale()`, not `getBoundingClientRect()`. The grid outline became the bezel (`--tt-bezel` in `style.css`).

- [x] **T-40** Fix currency API redirect (REQ-060): update `sources/currency.js` to call `https://api.frankfurter.dev/v1/latest?base=USD` and `?base=EUR` directly (avoids the 301 → CORS break from the old `api.frankfurter.app` domain). Update `BASE_URL` constant and the comment header. _(REQ-060, REQ-044)_

- [x] **T-41** Fix stale async response race (REQ-061): add a module-level `_navToken` counter in `engine/main.js`. Increment it at the start of every `navigateTo()` call and capture as `myToken`. Before every `renderPage()` call that follows an `await`, check `myToken !== _navToken` and return without rendering if stale. Add `test/fixes-round2.test.js` test asserting the guard is present and logically correct. _(REQ-061)_

- [x] **T-42** Fix earthquakes sub-page rendering (REQ-062): rewrite blank-filler trimming in `renderWithSubPages` (engine/main.js) to exclude leading blank rows from `staticAfter`, giving up to 16 usable body rows per sub-page. Add magnitude-colour logic in `sources/earthquakes.js` (red ≥ 6, yellow ≥ 5, cyan otherwise). Patch sub-page "N/M" indicator into the header after each sub-page render. Add tests. _(REQ-062, REQ-043)_

- [x] **T-43** Increase on-screen keypad size (REQ-063): `#tt-controls` width → 240 px; `.tt-digit/.tt-btn` min-height → 48 px, font-size → 1.1 rem; `.tt-fastext-key` min-height → 44 px; narrow-screen max-width → 360 px. _(REQ-063, REQ-059)_ _(Implemented as part of T-39)_

- [x] **T-44** Fix ISS world map and marker (REQ-064): rewrite `BASE_MAP` in `sources/iss.js` with improved continent outlines. Export `latLonToCell()` as a pure function. Change ISS marker to U+2588 (█), fg white, bg red, flash true — always wins over any map character. Add tests: lat=0/lon=0 → (row 5, col 20); boundary lon ±180 → cols 0/39; marker colour/flash assertions. _(REQ-064, REQ-045)_

- [x] **T-45** Confirm weather batch request (REQ-065): verify `sources/weather.js` already makes exactly one Open-Meteo request with comma-separated lat/lon lists (no change needed). Add a test asserting `globalThis.fetch` is called exactly once. _(REQ-065, REQ-042)_

---

## Phase 10 — Bug-fix pass round 3 (2026-12)

- [x] **T-46** Fix sub-page timer leak on navigation (REQ-066): create `engine/timers.js` exporting `registerTimer(id)`, `cancelAll()`, `timerCount()`. Replace all page-scoped `setTimeout` calls in `engine/main.js` with `registerTimer(setTimeout(...))`. Call `cancelAll()` at the start of `navigateTo()`. Pass the nav token into `renderWithSubPages` and `scheduleSubPageRotation`; the rotation `advance` callback checks `navToken !== _navToken` before rendering or rescheduling. _(REQ-066)_

- [x] **T-47** Fix page 500 legend and page 400 source URL (REQ-067): change `pages/500.json` row 8 `cells` from "World Map  (* = ISS position)" to "World Map (flashing block = ISS)" (padded to 40 chars). Change `pages/400.json` row 21 `cells` from "Source: api.frankfurter.app" to "Source: api.frankfurter.dev" (padded to 40 chars). Run `validate-pages.mjs` to confirm both files remain 40 × 24. _(REQ-067)_

- [x] **T-48** Fix magnitude colours on cached sub-pages (REQ-068): pass the current nav token to `renderWithSubPages` from both the cache pre-render path and the fresh-data path in `resolveAndRender`. Because each `scheduleSubPageRotation` call now carries its own nav token, the timer started for the cached render is implicitly superseded when the fresh-data render starts its own timer with the same (still-valid) token. Add tests: (a) timer module unit tests (registerTimer, cancelAll, timerCount); (b) assert that sub-page 2/2 rows retain fg colours after a cache→refresh cycle. _(REQ-068, REQ-062)_
