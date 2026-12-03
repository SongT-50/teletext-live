# Design - Authentic Display

Covers REQ-130 to REQ-152 (`requirements.md` in this folder).

## Verified starting point

| Finding from the review | What the code showed |
|---|---|
| Font name without a file | `style.css` lists `"Bedstead"` first, no `@font-face`, no `fonts/` directory. `font-weight: 600` on `#tt-grid`. Confirmed. |
| Full blocks only | `sources/iss.js` draws a 10 × 40 map with `█`. Noise in `engine/lost.js` uses quadrant characters (U+2596 to U+259F). Page 100 title is plain text. Confirmed. |
| Half-empty wide screen | `scaler.js` fits a uniform square-ish grid beside a 240 px keypad. Confirmed. |
| Header roll | Header page number is only patched while typing digits. No roll. Clock already shows `HH:MM:SS`. |
| Flash | `@keyframes tt-flash` toggles at 50 % with a 1 s period. No existing test pins it, so a new test pins the new value. |
| Timers | `navigateTo()` calls `cancelAllTimers()` first, so any timer that must outlive a navigation has to be re-armed. |
| Non-BMP characters | `enforceRowCells()` splits strings with `split('')`. U+1FB00 and up are surrogate pairs, so a sextant row would break into 80 cells. Must be fixed first. The validator already counts code points. |

## Font

Bedstead 3.261 metrics (checked with fontTools): 1000 units per em, ascent 800, descent 200, advance of `0` is 600. One em is therefore the row height exactly, and `1ch` is 0.6 em. A 40 × 24 grid is 24 em × 24 em, a square. A real set shows this grid on a 4:3 tube, so each cell is 0.8 as wide as it is tall on screen. The scaler applies that with a non-uniform `scale(sx, sy)`.

All 60 contiguous sextants and U+258C, U+2590, U+2588 are in the font. Mapping from pattern to code point was checked against the glyph outlines: for every pattern 1 to 62 the cell centres inside the outline equal the pattern bits.

Files: `fonts/bedstead.otf` (218 kB), `fonts/bedstead.woff2` (52 kB, fontTools, no glyph change), `fonts/LICENSE-bedstead.txt`. The woff2 is a generated artefact. It is kept because the request asks for it, it is the file the browser loads, and the licence file records how it was made.

## Mosaic helper (`engine/mosaic.js`)

```
code(n) = 0x20      n = 0
          0x258C    n = 21   (cells 1,3,5)
          0x2590    n = 42   (cells 2,4,6)
          0x2588    n = 63
          0x1FB00 + (n-1) - (n>21) - (n>42)   otherwise
```

Exports: `sextantCodePoint(n)`, `sextantChar(n)`, `sextantPattern(ch)`, `bitmapToSextants(rows)`, `sextantsToBitmap(strings)`, `noiseSextantRow(rng, density, width)`. The noise row picks each of 6 sub-pixels with probability `density`.

## Renderer

`enforceRowCells()` string branch becomes `Array.from(padded)` after padding by code point count. `data-block` also covers U+1FB00 to U+1FB3B. `applyFragment()` is not changed (fragment text is ASCII, and Lost Broadcast code stays untouched).

## Page 100

Rows 1 to 3 hold the masthead: 80 × 9 pixels, a 5 × 7 letter shape per character with a 1 pixel gap, centred, rows built once with `bitmapToSextants` and stored as strings. A test reads the strings back with `sextantsToBitmap` and checks they spell TELETEXT LIVE using the same letter shapes. The list moves down by 2 rows (the blank row after the title is dropped) and `lostLine` and the `kiosk` array live in the same file.

## Page 500

Bitmap 80 × 36 → 12 cell rows. Pixel = 4.5° × 5°. Cell = 9° × 15°. The land bitmap is derived once from Natural Earth `ne_110m_land` (public domain) by sampling a 5 × 5 grid in each pixel and keeping the pixel when at least 30 % is land. The page drops its two rule lines to make room for 12 map rows (rows 9 to 20); the fragment row (7), source line and timestamp keep their meaning.

Each map row is an array of 40 cell objects `{ ch, fg: 'green', bg: 'blue' }`. The ISS cell is `{ ch: '█', fg: 'white', bg: 'red', flash: true }`. Plain string bindings `mapRowN` are kept for template fallbacks and for the MCP renderer; they use `*` as the marker.

## Page 777

`lost.js` must keep its "no imports" property (a test pins it), so it is not changed. `lost-view.js` builds noise and the restore sweep itself with `noiseSextantRow()`. `staticRowCells()` in `lost.js` is still used for the blank fallback row.

## Frame and scaler

```
#tt-frame (flex, centred, 100dvh)
 ├─ #tt-bezel          padding var(--tt-bezel), dark gradient, radius
 │   └─ #tt-grid-wrapper   width var(--tt-pw), aspect-ratio 4/3, overflow hidden, ::after = CRT overlay
 │        └─ #tt-grid      natural 40ch × 24em, transform scale(sx, sy), origin top left
 └─ #tt-controls       240 px column (wide) / below (narrow)
```

`--tt-pw` is `min((100dvh - 2·bezel - 2·gap) × 4/3, 100vw - 2·bezel - 2·gap - 240px - gap)` on wide screens and `100vw - 2·bezel - 2·gap` on narrow ones. `computeScale({ boxW, boxH, naturalW, naturalH })` returns `{ sx, sy }`. The scaler reads `wrapper.clientWidth/Height` and `grid.offsetWidth/Height` (layout sizes that ignore transforms), runs on resize, `ResizeObserver` and `document.fonts` events, and sets only `transform`. Nothing it does depends on page content, so a page change cannot move the layout.

## Header roll (`engine/seek.js`)

`createSeeker({ patch, registerTimer, releaseTimer, reducedMotion, intervalMs: 40 })` returns `{ start(target), stop(), running() }`. `rollNumber(target, step)` = `100 + ((target - 100 + 1 + step) % 900)`. `start` returns at once if reduced motion. Each step patches columns 21 to 23 and schedules the next one through the injected `registerTimer`. `stop` clears the timer and sets a flag, so a late callback does nothing. `main.js` calls `start()` after the loading page is drawn. A local `draw()` wrapper stops the seeker before any render that is not the loading page (`_loading` flag on the system page object).

Because the roll shares columns 21 to 23 with the sub-page counter, the counter is written after the roll has stopped, exactly as today.

## Flash

```css
:root { --tt-flash-period: 1.28s; }
@keyframes tt-flash { 0%, 74.99% { visibility: visible } 75%, 100% { visibility: hidden } }
.tt-cell[data-flash="true"] { animation: tt-flash var(--tt-flash-period) step-end infinite; }
```

## CRT

Custom properties `--tt-crt-scan: 0.16`, `--tt-crt-vignette: 0.35`. Overlay layers: a repeating 3 px scanline gradient and a radial vignette. Worst case, a pixel at a corner on a scanline is darkened by `1 - (1 - 0.16)(1 - 0.35)` = 45 %. Green (#00ff00) is the darkest of the four colours: relative luminance 0.7152 × (0.55)^2.2 = 0.193, contrast against black (0.05 offset) = 4.9:1. The test recomputes this from the CSS so that raising an alpha breaks the build.

Glow: `text-shadow: 0 0 0.06em color-mix(in srgb, currentColor 50%, transparent)` on `#tt-grid`, removed with the overlay.

State: `engine/display.js` is pure (`parseDisplayOptions(search)`, `resolveCrt({ param, stored })`). `main.js` applies `body.tt-crt-off` and `body.tt-kiosk`, wires the button and stores the choice. `@media (prefers-contrast: more)` hides overlay and glow in CSS.

## Kiosk (`engine/kiosk.js`)

`createKiosk({ pages, rotateMs: 20000, pauseMs: 60000, now, navigate, current, registerTimer, releaseTimer })` returns `{ arm(), interact(), stop(), pausedUntil() }`.

- `arm()` cancels its own timer and registers one for `rotateMs`, or for the rest of the pause if one is active. When it fires it calls `navigate(next)` where `next = nextKioskPage(pages, current())`.
- `interact()` sets `pausedUntil = now() + pauseMs` and calls `arm()`.
- `navigateTo()` calls `kiosk.arm()` right after `cancelAllTimers()`.
- `normaliseKioskPages(value)` filters to integers 100 to 999, removes 777 and 778 and duplicates, and falls back to the default list.

Listeners on `keydown`, `pointerdown` and `touchstart` call `interact()`. `f` calls `document.documentElement.requestFullscreen?.()` inside a try/catch.

## Wording

README line 3, `product.md` line 3 and a code comment in `clock.js` name two broadcasters. They are replaced with neutral wording. A test scans README, `pages/`, `index.html` and `engine/` for a list of brand names.

## Risks

- No browser is driven by the tests. CSS and scaler are checked by Node tests on text and pure functions, and once visually with a headless browser screenshot.
- The 4:3 scale stretches pixels by 1.33 horizontally. This is how a tube shows the grid, and the cell ratio of 0.8 is tested.
- `ResizeObserver` and `color-mix` need evergreen browsers. Older ones lose the glow, not the page.

---

# Round 2 (2026-12-03): the first real screen

Covers REQ-166 to REQ-181.

## Verified starting point

| Finding | What the code showed |
|---|---|
| F5 is HOLD | `navigator.js` `onKeyDown`: `case 'F5'` and `case 'F6'` call `e.preventDefault()`. Confirmed. Ctrl, Alt and Meta already return before the switch, so Ctrl+R was never captured. |
| No run log | `main.js` has no counters. `navigateTo()` is the only place that sees every page turn; `resolveAndRender()`, `issQuickRefresh()` and the Lost Broadcast `loadSources` closure are the three callers of an adapter `fetch()`. |
| Empty-handed judge | `resolveAndRender()` falls to `buildErrorPage()` when the result has an error and `readCache()` is null. No other fallback exists. |
| Timers | `cancelAll()` runs first in `navigateTo()`, so the heartbeat and the page 910 refresh must be re-armed, the way `kiosk.arm()` already is. |
| Generator | `test/grid-invariant.js` makes random pages from a fixed generator. It does not take a seed from outside and does not print one. |

## Keys

`onKeyDown` loses the two `case` labels `'F5'` and `'F6'`. Nothing else changes: the early `return` for Ctrl, Alt and Meta stays, so the rule "the browser's own shortcuts are never taken" is one line. The tests call `onKeyDown` through a fake `window` (it is not exported today, so the test drives `initNavigator()` with a stub `window` and `document` and dispatches the stored listener).

## Kiosk log core (`engine/kiosk-log.js`)

```
createKioskLog({ storage, now, key = 'ttl.kiosklog.v1', beatMs = 5000 })
  start()                  -> state   (new run, or continue + reloads++)
  beat(visible)            -> adds (now - lastBeat) to visibleMs if lastVisible and gap <= 3 * beatMs
  turn(page)               -> turns++ when page != lastPage (lastPage is in memory, per document)
  fetchResult(src, ok, why)
  paused()                 -> pauses++
  addResource(entry, ownOrigin)
  read()                   -> state or null (re-reads storage)
  reset()                  -> removes the key, starts a new run
```

Every mutator loads the state, changes it and saves it, so two tabs of the same origin add up instead of overwriting each other's counts (the last writer wins only inside one tick). `lastBeat`, `lastVisible` and `lastPage` are in memory only: a reload loses at most one beat, and nothing in storage can make the next run count a gap.

Formatters `formatDuration(ms)` (below a minute `45s`, below an hour `12m 05s`, below 48 hours `47h 12m`, then `2d 03h`) and `formatBytes(n)` (`812 B`, `18.4 kB`, `2.31 MB`) are pure and live in the same module.

Resource classes by file extension then origin, in the order font, script, api (other origin), page. The withheld-size rule is `foreign && transferSize === 0 && encodedBodySize === 0 && decodedBodySize === 0`. A cross-origin cache hit with `Timing-Allow-Origin` has a non-zero body size, so it is counted as 0 transferred bytes and not as unmeasured.

## Runtime and page 910 (`engine/kiosk-log-view.js`)

```
createKioskLogRuntime({ log, doc, registerTimer, releaseTimer, setTimer, clearTimer,
                        observe, perf, ownOrigin, beatMs })
  start()    log.start(); count the navigation entry; observe resource entries;
             listen to visibilitychange; arm()
  arm()      one heartbeat timer through registerTimer (replaces any pending one)
  stop()
kioskLogBindings(state, nowMs)  -> { key: string }   for pages/910.json
```

`observe(cb)` wraps `new PerformanceObserver(...).observe({ type: 'resource', buffered: true })`; the test passes a function that calls `cb` itself. `ownOrigin` is `location.origin`. The runtime holds no global, so Node tests cover it with a fake document and manual timers.

`pages/910.json` layout (rows 1 and the double-height rows each take two grid rows):

| Rows | Content |
|---|---|
| 0 | header |
| 1-2 | `KIOSK LOG` (double height, cyan) |
| 3 | `Run since 03Dec 09:14` (yellow) |
| 4-5, 6-7, 8-9, 10-11 | double height: `SHOWN 2d 03h`, `TURNS 8412`, `FETCH 1203 FAIL 7`, `DATA 18.4 MB` (green) |
| 12 | `Unmeasured requests 37` (yellow) |
| 13 | `Reloads 3   Pauses by key/tap 12` |
| 14-15 | last failure time and source; reason |
| 16-18 | per-source `attempts/failures`, two sources per row |
| 19-21 | what is measured and what is not (static text) |
| 22 | reset key line, replaced by the confirmation prompt after the first `x` |
| 23 | Fastext bar (red 100) |

Every dynamic value has a fixed width in the bindings, so a long number cannot push a row past 40 cells; the renderer truncates in any case.

`main.js` draws the page with `renderKioskLogPage()` (a sibling of `renderMetaPage()`): it reads the log, resolves bindings, paints, and registers a 5 s timer that draws again. A `keydown` listener handles `x` only when the current page is 910: the first press sets a 5 s `confirmUntil` and redraws the prompt, the second clears the log.

## Wiring in `main.js`

- `fetchSource(name)`: `import('../sources/<name>.js')`, call `fetch()`, call `log.fetchResult(name, !result.error, result.error)`; on an exception record the message and rethrow. Used by `resolveAndRender()`, `issQuickRefresh()` and the bulletin loader.
- `navigateTo()`: after `cancelAllTimers()` and `_kiosk.arm()` it calls `_logRuntime.arm()` and `log.turn(pageNum)`.
- `initKiosk()`: creates the runtime, calls `start()`, passes `onPause: () => log.paused()` to `createKiosk()`.
- `normaliseKioskPages()` also drops 910 (`NOT_ROTATED`), the validator rejects it, and the test pins both.

## Snapshots

```
resolveSource({ source, fetchLive, readCache, writeCache, loadSnapshot })
  live ok       -> writeCache; { origin: 'live',     result }
  live failed   -> cache hit: { origin: 'cache',    result: {...payload, fetchTime: timestamp, _cached: true} }
                -> snapshot:  { origin: 'snapshot', result: {...snap.result, fetchTime: snap.recordedAt, _snapshot: true} }
                -> none:      { origin: 'none',     error }
```

`parseSnapshot(json, source)` returns the snapshot object or null (wrong source, no `result.bindings`, an `error`, no ISO `recordedAt`). `snapshotMarkerCells(recordedAt)` returns the 40 cells of the marker row. `loadSnapshot(name)` in `main.js` is `fetch('data/snapshots/<name>.json')` with `parseSnapshot`; `name` must match `[a-z0-9]+`.

`resolveAndRender()` keeps its early cached draw (the page is not empty while the network answers). After the live attempt it calls `resolveSource()` with a `readCache` that is the one already used. `main.js` keeps `_snapshotMark` (the `recordedAt` string or null). `paint()` writes the marker row over row 23 of every painted page while it is set; `navigateTo()` clears it; a live or cached render clears it before painting. Order matters in one spot: the cached early draw happens before the live attempt, so a stale mark from the previous navigation is already cleared by `navigateTo()`.

Why row 23: rows 1 to 22 differ per page (double-height titles, sub-page data, map rows), so no single one of them is always free, and a page-specific row would need a new field in every page file. Row 23 is the Fastext bar, present on every page, and the on-screen colour keys and F1 to F4 do not read the bar, so navigation is unaffected. The cost is that the bar's labels are hidden while a snapshot shows.

Why the date is `DDMon`: `SNAPSHOT ` (9) + date + ` - LIVE SOURCE UNAVAILABLE` (26) is 40 with a five-character date. A full ISO date does not fit; the `Fetched:` line carries the full snapshot time.

Snapshot basis. `airquality` and `daejeon` have recorded fixtures, so they are produced by running the real adapter on the fixture (`--fixtures`), with `recordedAt` taken from `current.time` and `utc_offset_seconds` in the sample (`2026-12-03T00:00` GMT, and `2026-12-03T12:00` at +09:00, which is `03:00Z`). The other four have no fixture and are recorded live. The marker therefore never claims a date later than the data's own.

## Property tests

`test/properties.test.js` has `mulberry32(seed)` and helpers `int`, `pick`, `chance`. Pages are drawn with random content from a pool that includes non-BMP characters (sextants, an emoji), over-long strings (up to 120 characters) and `{{key}}` placeholders, some bound and some not. A fake DOM (a few lines: `document.createElement` returning objects with `dataset`, `children`, `appendChild`) captures the rendered tree; the test asserts 24 `tt-row` children of 40 `tt-cell` children each and palette membership of `dataset.fg` and `dataset.bg`. The seed is `PROPS_SEED` or `Date.now() % 2**31`; each failing assertion message starts with `seed=<n>`, and the seed is also printed once at the start so a pass run records it.

## Skill

Agent Skills are a folder with `SKILL.md`: YAML frontmatter with `name` and `description`, then Markdown instructions. This repo places it at `.kiro/skills/add-teletext-page/SKILL.md` (workspace scope). The facts it carries are copied from `tech.md`, `structure.md` and `.kiro/specs/page-from-api/`; the body links to those files for anything longer than a rule.

## Risks

- The log's byte counts depend on what the browser exposes. Cross-origin API entries without `Timing-Allow-Origin` show as unmeasured. The log says so on screen; the real share is learnt from the first run.
- `visibleMs` is a count of 5 s beats, accurate to about one beat per sleep or reload. A browser that throttles timers in a background tab does not matter, since background time is not counted.
- Two tabs on the same origin both run a heartbeat and would both add visible time. The kiosk is one tab; the page says "kiosk tab" and the README states one tab per profile.
- A snapshot is only as new as its last recording. The `Fetched:` line and the marker show its date, so an old one is visibly old.
- The Agent Skills frontmatter fields were written from the format's published rules. No Kiro build was available in this session to load the skill, so loading it is checked by the person who opens the next session.
