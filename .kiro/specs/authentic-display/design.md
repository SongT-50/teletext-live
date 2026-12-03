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
