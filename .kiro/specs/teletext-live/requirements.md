# Requirements — Teletext Live

Requirement IDs: REQ-NNN. Each user story uses EARS acceptance criteria format.

**Count: this file defines 44 requirements.** The IDs run from REQ-001 to REQ-068 but the numbering has gaps (24 numbers are unused), so a number is an identifier, not a count. The Lost Broadcast adds 33 more in `.kiro/specs/lost-broadcast/requirements.md`: 77 in total.

---

## Grid and rendering

**REQ-001** — Grid dimensions  
As a user, I want every page to fill a 40-column × 24-row grid so that the teletext aesthetic is consistent and no layout shift occurs between pages.

- WHEN any page is rendered, THEN the DOM contains exactly 24 row elements each containing exactly 40 character cells.
- WHEN a data-bound row is shorter than 40 characters, THEN the renderer pads it to 40 with spaces in the background colour.
- WHEN a data-bound row exceeds 40 characters, THEN the renderer truncates it at column 40 with no overflow.

**REQ-002** — Colour palette  
As a user, I want the eight classic teletext colours so that the visual language is authentic.

- WHEN a cell is rendered, THEN its foreground and background are drawn from {black, red, green, yellow, blue, magenta, cyan, white} only.
- WHEN an unknown colour name appears in a page definition, THEN the renderer substitutes white on black and logs a console warning.

**REQ-003** — Font  
As a user, I want a pixel/teletext-style monospace font so the grid looks like a real teletext set.

- WHEN the page loads, THEN the grid uses a CSS monospace font stack that includes at least one teletext-style fallback before the generic `monospace`.
- WHERE no font file is shipped; system fonts only.

**REQ-004** — Double-height rows  
As a page author, I want to mark a row as double-height so that section titles look like authentic teletext headings.

- WHEN a row has `"doubleHeight": true`, THEN it renders at 2× vertical scale while still occupying its single grid row slot.

**REQ-005** — Flashing text  
As a page author, I want individual cells to flash so I can draw attention to live-updated values.

- WHEN a cell has `"flash": true`, THEN its content toggles visible/invisible on a ~1 Hz cycle via CSS animation.

**REQ-006** — Block (mosaic) graphics  
As a page author, I want to place block-graphic characters so I can draw simple maps and icons within the character grid.

- WHEN a cell contains a Unicode block element (U+2580–U+259F, U+2588), THEN it renders at full cell width/height without line-height gaps.

---

## Navigation

**REQ-010** — Three-digit page entry (keyboard)  
As a user, I want to type three digits on my keyboard to navigate to a page so that I can browse exactly like a real teletext set.

- WHEN the user presses three digit keys in sequence, THEN the header page counter updates after each digit, rolling through intermediate values.
- WHEN the third digit is entered, THEN the engine attempts to load the target page within 300 ms.
- IF the target page does not exist, THEN the display stays on the current page and shows a "Page not found" message in the header for 2 s.

**REQ-011** — Three-digit page entry (on-screen keypad)  
As a mobile user, I want an on-screen numeric keypad so I can navigate without a physical keyboard.

- WHEN the user taps digits on the on-screen remote, THEN the behaviour is identical to REQ-010.

**REQ-012** — URL hash routing  
As a user, I want page number to be reflected in the URL hash so I can bookmark or share a specific page.

- WHEN a page is displayed, THEN the URL hash is `#<page>` (e.g. `#300`).
- WHEN the page loads with a valid hash, THEN that page is shown immediately.

**REQ-013** — Fastext colour-key links  
As a user, I want four colour-key buttons (red, green, yellow, cyan) on the bottom row linking to related pages.

- WHEN a page defines fastext links, THEN the bottom row renders them as coloured labels with their target page numbers.
- WHEN the user presses the corresponding function key (F1–F4) or clicks the button, THEN navigation goes to that page.

**REQ-014** — HOLD key  
As a user, I want to freeze sub-page rotation with a HOLD key so I can read a sub-page at my own pace.

- WHEN HOLD is active, THEN sub-page rotation stops and "HOLD" appears in the header.
- WHEN HOLD is pressed again, THEN rotation resumes.

**REQ-015** — REVEAL key  
As a user, I want a REVEAL key to uncover concealed text (e.g. quiz answers).

- WHEN REVEAL is inactive, THEN cells marked `"conceal": true` render as spaces.
- WHEN the user presses REVEAL, THEN concealed cells show their actual characters.

---

## Header

**REQ-020** — Header format  
As a user, I want the top row to show the page number, service name, and a live clock.

- WHEN any page is active, THEN row 0 matches the pattern `P<NNN>  TELETEXT LIVE  <NNN> <Weekday DD Mon> <HH:MM:SS>` exactly 40 characters wide.
- WHEN the clock ticks, THEN the time field updates every second without re-rendering the whole page.

---

## Data pages and sources

**REQ-030** — Page file format  
As a page author, I want each page described in a single JSON file so I can publish a new page without touching the engine.

- WHEN the engine loads page NNN, THEN it reads `/pages/NNN.json` and resolves all data bindings before rendering.
- WHEN a page JSON file fails schema validation, THEN the engine renders a "Page format error" state on that page.

**REQ-031** — Data source adapters  
As a page author, I want named data-source adapters so my page can reference live data by name.

- WHEN a page declares `"source": "<name>"`, THEN the engine dynamically imports `/sources/<name>.js` and calls its exported `fetch()`.
- WHEN a source module does not exist, THEN the engine renders the data-error state without throwing an uncaught exception.

**REQ-032** — Source and timestamp display  
As a user, I want to see where data comes from and how fresh it is on every data page.

- WHEN a data page renders successfully, THEN it shows the source URL and the fetch timestamp (ISO 8601, truncated to seconds) somewhere on the page.
- WHEN cached data is used, THEN the timestamp shown is the cache write time, not the current time.

**REQ-033** — Error state  
As a user, I want a readable in-grid error message when a live API fails so I always see something meaningful.

- WHEN a fetch fails and no cache exists, THEN the page displays an error state occupying at least 3 rows of the grid in white on red.
- WHEN a fetch fails but cached data exists, THEN the page renders with cached data and a "CACHED" indicator.
- NEVER is a data page rendered completely blank.

**REQ-034** — localStorage caching  
As a user, I want the last good API response cached so the page works offline or during API outages.

- WHEN a fetch succeeds, THEN the payload is written to `localStorage` under the key `tt_cache_<source>` with an ISO timestamp.
- WHEN the application starts, THEN it reads any existing cache entry before making a new network request.
- WHEN `localStorage` is unavailable, THEN the app continues without caching and without throwing.

---

## Specific pages

**REQ-040** — Page 100: Index  
As a user, I want an index page listing all available pages with descriptions.

- WHEN page 100 is loaded, THEN it lists every available page number and a short description, all within the 40 × 24 grid.

**REQ-041** — Page 101: About  
As a user, I want an about page explaining controls and provenance.

- WHEN page 101 is loaded, THEN it explains keyboard navigation, Fastext keys, HOLD, and REVEAL within the grid.

**REQ-042** — Page 200: Weather  
As a user, I want current weather for ~10 world cities.

- WHEN page 200 loads, THEN it shows temperature (°C) and weather condition for at least Seoul, London, and New York from Open-Meteo.
- WHEN the API fails, THEN REQ-033 applies.

**REQ-043** — Page 300: Earthquakes  
As a user, I want to see recent significant earthquakes.

- WHEN page 300 loads, THEN it lists M 4.5+ earthquakes in the last 24 h from the USGS feed, paginated into sub-pages of at most 20 data rows each.
- WHEN no earthquakes meet the threshold, THEN the page says "No events in last 24 h".

**REQ-044** — Page 400: Currency  
As a user, I want exchange rates vs USD and EUR.

- WHEN page 400 loads, THEN it shows at least 10 currency pairs sourced from Frankfurter API.

**REQ-045** — Page 500: ISS position  
As a user, I want to see where the ISS is right now on a world map.

- WHEN page 500 loads, THEN it shows ISS latitude, longitude, altitude, and velocity, and plots its position on a block-graphics world-map within the grid.
- WHEN the page is active, THEN ISS position refreshes automatically every 5 s.

**REQ-046** — Page 900: Meta  
As a developer, I want to see the raw page definition of any page.

- WHEN page 900 is loaded, THEN it renders the JSON source of a nominated page (default: the previously visited page) formatted within the 40-column grid.

---

## Accessibility and device support

**REQ-050** — Keyboard accessibility  
As a keyboard user, I want all interactive controls reachable via keyboard.

- WHEN the user tabs through the page, THEN all navigation controls (keypad digits, Fastext keys, HOLD, REVEAL) receive focus in a logical order.

**REQ-051** — Responsive scaling  
As a mobile user, I want the grid to scale to fit my viewport.

- WHEN the viewport is narrower than the natural grid width, THEN the grid scales uniformly (CSS `transform: scale` or `font-size` vw units) so no horizontal scroll is required.
- WHEN the grid scales, THEN the 40 × 24 character structure is preserved; no wrapping occurs.

---

## Visual polish and bug fixes (2026-12-01)

**REQ-052** — Grid clipping  
As a user, I want all 40 columns visible at every viewport size so no characters are cut off.

- WHEN the page renders, THEN the rightmost column (column 40) is never clipped by the grid container or any ancestor element.
- WHEN the grid is scaled, THEN `overflow: hidden` is applied only to the wrapper element, never to `#tt-grid` itself.

**REQ-053** — Viewport scaling  
As a user, I want the grid to fill the available viewport space on desktop and mobile so I am not staring at a tiny 360 px box.

- WHEN the viewport is wider than 680 px, THEN the grid is displayed beside the keypad, and a uniform CSS scale factor is computed so the grid fills the available height and width without horizontal scroll.
- WHEN the viewport is 680 px or narrower, THEN the grid fills the available width, and the keypad appears below it.
- WHEN the viewport is resized, THEN the scale factor is recalculated and applied within one animation frame.
- The 40 × 24 character-cell structure is never broken by scaling; only `transform: scale()` and `font-size` adjustments are used.

**REQ-054** — Hash-change navigation  
As a user, I want browser back and forward buttons, and direct URL-hash edits, to navigate to the correct page.

- WHEN the URL hash changes without a full page reload (e.g. browser back/forward or programmatic `location.hash` change), THEN the engine navigates to the page indicated by the new hash.
- WHEN the new hash matches the page already displayed, THEN no reload occurs.

**REQ-055** — Fastext bar: coloured text on black  
As a user, I want the bottom Fastext row to look like real teletext — coloured words on a black background — not coloured blocks.

- WHEN row 23 is rendered, THEN the colour-key labels (RED/GREEN/YELLOW/CYAN) are drawn in their respective foreground colour on a black background.
- WHERE the previous behaviour drew dark text on a coloured block, THEN it is replaced.

**REQ-056** — Weather page immediate render  
As a user, I want page 200 to show something useful immediately, not "PLEASE WAIT" for several seconds.

- WHEN cached weather data exists and page 200 is loaded, THEN the cached data is rendered before the network request completes.
- WHEN the network request completes, THEN the page is updated with fresh data.

**REQ-057** — ISS world map quality  
As a user, I want the ISS world map to show recognisable continents.

- WHEN page 500 renders the world map, THEN the continents (North America, South America, Europe, Africa, Asia, Australia, Antarctica) are distinguishable at 40 columns × 10 rows.
- WHEN the ISS position is plotted, THEN the marker is a flashing white block character (U+2588) on a black background.

**REQ-058** — Repository URL  
As a user browsing page 100, I want the footer to show the correct GitHub repository URL.

- WHEN page 100 is rendered, THEN row 22 displays `github.com/SongT-50/teletext-live`.

---

## Bug fixes — round 2 (2026-12)

**REQ-059** — Right-column clipping / grid content-box  
As a user, I want all 40 columns visible at every viewport size, including the last character (column 40) which showed the clock seconds and rule endpoints clipped.

- WHEN `#tt-grid` is rendered, THEN its `box-sizing` is `content-box` so that the CSS `width: 40ch` refers to the content area, not content plus border.
- WHEN a border or decoration is needed around `#tt-grid`, THEN it is applied as `outline` (which draws outside the box) rather than `border`.
- WHEN scaler.js computes the natural grid size, THEN it reads `getBoundingClientRect()` on the grid element (after resetting the transform) rather than a hard-coded constant, so any CSS dimension change is automatically reflected.
- WHEN scaler.js reads the keypad panel width, THEN it reads `controlsEl.getBoundingClientRect().width` from the DOM rather than a hard-coded constant.
- WHEN the on-screen keypad (`#tt-controls`) is rendered on a wide screen, THEN its width is at least 240 px.
- WHEN digit buttons (`.tt-digit`, `.tt-btn`) are rendered, THEN their minimum height is at least 48 px and font-size at least 1.1 rem.
- WHEN Fastext colour keys (`.tt-fastext-key`) are rendered, THEN their minimum height is at least 44 px.
- WHEN the viewport is 680 px or narrower, THEN `#tt-controls` stacks below the grid with a `max-width` of 360 px.

**REQ-060** — Currency API endpoint redirect  
As a user, I want page 400 to load currency data without a CORS-breaking redirect.

- WHEN `sources/currency.js` fetches exchange rates, THEN it calls `https://api.frankfurter.dev/v1/latest?base=USD` and `?base=EUR` directly (the `api.frankfurter.app` domain redirects with a 301 that breaks CORS).
- WHEN the response is received, THEN it is processed identically to the previous API shape (`{ amount, base, date, rates }`).

**REQ-061** — Stale async response race condition  
As a user, I want rapid page navigation (e.g. 400 → 500 before the currency fetch completes) to never show stale data from the previous page.

- WHEN `navigateTo()` is called, THEN it stamps a monotonically-increasing navigation token.
- WHEN any async continuation (after `await`) is about to render, THEN it first checks whether its captured token still matches the current token; if not, it discards the result and returns without rendering.
- WHEN the check detects a stale result, THEN no DOM changes are made and no error is shown.

**REQ-062** — Earthquakes sub-pages show all events  
As a user, I want to see all M 4.5+ events across multiple sub-pages, not just one row.

- WHEN page 300 renders with 32 events, THEN the events fill multiple sub-pages of up to 16 rows each (body rows 5–20), rotating on a timer.
- WHEN the sub-page template is expanded, THEN blank filler rows between `__rows__` and the bottom static rows (source URL, fetchTime, Fastext bar) are excluded from `staticAfter` so the data area occupies the full body.
- WHEN a sub-page is active, THEN the header shows a `N/M` counter (e.g. "1/3") at cols 20–23 in yellow.
- WHEN an event has magnitude ≥ 6.0, THEN its row is rendered in red.
- WHEN an event has magnitude ≥ 5.0 and < 6.0, THEN its row is rendered in yellow.
- OTHERWISE the row is rendered in cyan.

**REQ-063** — On-screen keypad size  
As a mobile or touch user, I want the on-screen remote to be large enough to tap accurately.

- WHEN the viewport is wider than 680 px, THEN `#tt-controls` is at least 240 px wide.
- WHEN digit or action buttons (`.tt-digit`, `.tt-btn`) are rendered, THEN each is at least 48 px tall and uses at least 1.1 rem text.
- WHEN Fastext colour keys are rendered, THEN each is at least 44 px tall.
- WHEN the viewport is 680 px or narrower, THEN the keypad `max-width` is 360 px and stacks below the grid.

**REQ-064** — ISS world map marker correctness  
As a user, I want the ISS marker to appear at the correct position on the world map and be visible.

- WHEN latitude = 0 and longitude = 0 are mapped to the grid, THEN the result is row 5, col 20 (map centre).
- WHEN longitude = −180, THEN the result is col 0; when longitude = +180, THEN col 39 (not 40).
- WHEN the ISS position is plotted, THEN the marker cell is U+2588 (█), fg white, bg red, flash true, and always overwrites any map character at that cell.
- WHEN the world map is drawn, THEN continents are shown in green on black and the map is at least 10 rows × 40 cols.

**REQ-065** — Weather single-request batch  
As a user, I want page 200 to load quickly because all 10 cities are fetched in a single API call.

- WHEN `sources/weather.js` fetches weather data, THEN it makes exactly one HTTP request to Open-Meteo using comma-separated latitude and longitude lists.
- WHEN the single response is received, THEN bindings are populated for all 10 cities.

---

## Bug fixes — round 3 (2026-12)

**REQ-066** — Sub-page timer cancelled on navigation  
As a user, I want navigating away from a sub-paged page to immediately stop that page's rotation timer so a previous page never overwrites the current one.

- WHEN `navigateTo()` is called, THEN all page-scoped timers (sub-page rotation, auto-refresh, not-found revert) are cancelled before any new page load begins.
- WHEN a sub-page rotation callback fires, THEN it checks the navigation token before rendering; if the token does not match, it discards the render and does not reschedule.
- WHEN `resolveAndRender` calls `renderWithSubPages` for cached data and then again for fresh data, THEN the timer started for the cached render is superseded by the fresh-data timer, so at most one rotation timer is live at any time.
- A pure `engine/timers.js` module exports `registerTimer(id)`, `cancelAll()`, and `timerCount()`; all page-scoped `setTimeout` calls go through `registerTimer` and are cancelled by `cancelAll()` on navigation.

**REQ-067** — Page 500 legend and page 400 source URL  
As a user, I want the on-screen text to accurately describe what I see.

- WHEN page 500 renders, THEN the legend row reads "World Map (flashing block = ISS)" (40 chars), not "* = ISS position".
- WHEN page 400 renders, THEN the source row reads "Source: api.frankfurter.dev", not "api.frankfurter.app".
- WHEN either row is rendered, THEN it is exactly 40 characters wide.

**REQ-068** — Magnitude colours preserved on cached sub-pages  
As a user, I want earthquake rows to keep their magnitude-based colours (red/yellow/cyan) even when rotating to a sub-page that was rendered from cache.

- WHEN a sub-paged source renders from cache and then refreshes, THEN every sub-page retains the magnitude colour encoded in `__rows__` row objects.
- WHEN the rotation timer advances from sub-page 1/2 to 2/2, THEN rows on sub-page 2 are still coloured by magnitude, not all cyan.
- The fix requires that the timer closure captures the `subPages` array built from the full (coloured) `__rows__` payload, not a stale fallback.
