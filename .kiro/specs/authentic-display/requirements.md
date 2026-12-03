# Requirements - Authentic Display

Requirement IDs continue from `.kiro/specs/page-from-api/requirements.md` (last used: REQ-129). Each user story uses EARS acceptance criteria format.

**Count: this file defines 23 requirements** (REQ-130 to REQ-152, no gaps). The other three specs define 105 (44 in `teletext-live`, 33 in `lost-broadcast`, 28 in `page-from-api`), so 128 requirements are defined across all specs. A REQ number is an identifier, not a count: `teletext-live` has gaps in its numbering.

## Why

A reviewer said the site "uses a system monospace font, wastes half of a wide screen, looks like a hobby recreation". Checking the code confirmed three of the causes:

- `style.css` names the font `Bedstead` first, but the repo ships no font file and no `@font-face`, so every visitor sees a system font (Consolas on Windows). `font-weight: 600` then makes the browser synthesise a bold.
- Pictures are drawn with full blocks (`█`), not the 2 × 3 mosaic cells that real teletext uses.
- The grid is a square-ish block placed beside the keypad. On a wide screen the rest of the page is empty.

This spec fixes the look and adds an unattended kiosk mode. It changes no data source, no network call and no Lost Broadcast code or fragment text.

All rules from the product and tech steering files still apply: no backend, no build step, no runtime dependencies, every page exactly 40 × 24, eight-colour palette. One steering change is needed and recorded in `tech.md`: a self-hosted font file is allowed (REQ-152).

---

## Font

**REQ-130** - Self-hosted teletext font  
As a visitor, I want the page to use a real teletext typeface so that it looks like teletext on every machine.

- The repo ships `fonts/bedstead.otf` (Bedstead 3.261, CC0-1.0, from https://bjh21.me.uk/bedstead/) and `fonts/LICENSE-bedstead.txt`, which states CC0-1.0 and the source URL.
- WHERE Python `fontTools` with `brotli` is available, THEN `fonts/bedstead.woff2` is also shipped, made once from the otf with no change to glyphs, and the licence file says so.
- `style.css` declares one `@font-face` for family `Bedstead` with `font-weight: 400`, `font-style: normal` and `font-display: block`. The woff2 source comes first, then the otf.
- `#tt-grid` uses `font-weight: 400`, so the browser never synthesises a bold.
- `index.html` preloads the first font file with `rel="preload" as="font" crossorigin`.
- The font is loaded from the site's own origin. No request goes to another host.

**REQ-131** - Grid is 40 columns at every scale  
As a visitor, I want every row to show exactly 40 columns whatever the window size and font so that no column is clipped or wrapped.

- `#tt-grid` keeps its width of `40ch` and its content-box sizing.
- The scaler measures the grid's laid-out size and the picture box, then scales X and Y separately so the 40 × 24 grid fills the 4:3 picture exactly. The pure function `computeScale()` is exported and tested.
- WHEN fonts finish loading, THEN the scaler measures again.
- WHERE the font fails to load and a fallback font is used, THEN the grid still fills the picture and still shows 40 columns.

## Mosaic graphics

**REQ-132** - Sextant helper  
As a page author, I want a pure helper that turns a bitmap into 2 × 3 mosaic characters so that pictures look like teletext.

- `engine/mosaic.js` has no imports and no DOM access.
- Each cell covers 2 pixels wide and 3 pixels tall. Bit `k-1` of the 6-bit pattern is cell `k`, numbered row by row from the top left (1 top left, 2 top right, 3 middle left, 4 middle right, 5 bottom left, 6 bottom right).
- All 64 patterns map to 64 distinct code points: U+0020 for empty, U+258C for the left half, U+2590 for the right half, U+2588 for full, and U+1FB00 to U+1FB3B for the other 60.
- `bitmapToSextants(rows)` accepts rows of 0/1 numbers or strings and returns one string per 3 pixel rows. Missing pixels count as 0.
- `sextantPattern(ch)` is the inverse, so tests and tools can read a mosaic string back as a bitmap.
- The mapping agrees with the glyph outlines of Bedstead 3.261 (checked once with fontTools when the font was added).

**REQ-133** - Renderer handles characters outside the BMP  
As a visitor, I want mosaic cells to render as one cell each so that rows stay 40 columns.

- A row given as a string is split into code points, not UTF-16 units, before it is padded or truncated to 40 cells.
- Cells holding U+1FB00 to U+1FB3B, U+258C, U+2590 and U+2588 are marked `data-block="true"`.
- The property test for the 40 × 24 invariant includes rows made of sextant characters.

**REQ-134** - Page 100 masthead  
As a visitor, I want a block-graphics TELETEXT LIVE title on the index so that the first screen looks like a broadcast.

- Page 100 shows the words TELETEXT LIVE in mosaic characters over 3 rows, built from a 5 × 7 pixel letter shape per character, drawn with `engine/mosaic.js` conventions.
- All rows are exactly 40 cells. The masthead rows are static strings in `pages/100.json`.
- The index list, the dim `P777 ......... NO SIGNAL` line and its `lostLine` pointer still work.

**REQ-135** - Page 500 world map in sextants  
As a visitor, I want the ISS map drawn at 80 × 36 pixels so that continents are recognisable.

- The map is 80 pixels wide and 36 pixels tall, shown in 12 rows of 40 cells, land in green on a blue sea.
- The land bitmap comes from Natural Earth 110 m land (public domain), rasterised once and stored in `sources/iss.js` as 36 strings of 80 characters.
- `latLonToCell(lat, lon)` returns `{ row, col }` with `row` in 0 to 11 (15° per row) and `col` in 0 to 39 (9° per column), clamped.
- The ISS marker stays a flashing white-on-red full block in its cell. The bindings `lat`, `lon`, `alt`, `vel`, `__mapRows__` and `mapRow0` to `mapRow11` are returned. Every map row has exactly 40 cells.
- `pages/500.json` keeps its fragment on row 7, its source line and its fetch timestamp, and has 12 map slots.

**REQ-136** - Page 777 static in sextants  
As a visitor, I want the dead channel to look like real interference so that finding it is a moment.

- Noise rows on page 777 use random sextant patterns, in the same dim colours as before, and are marked decorative.
- The noise still changes about 3 times a second, stays still under `prefers-reduced-motion`, and every row is exactly 40 cells.
- The restore sweep uses the same noise.
- No Lost Broadcast code digit or fragment text changes.

## Picture frame and layout

**REQ-137** - 4:3 picture in a bezel  
As a visitor on a wide screen, I want the picture to fill the window height so that no half of the screen is empty.

- The grid sits in a 4:3 picture area inside a dark bezel with rounded corners and a subtle edge highlight.
- On a wide screen the picture width is the smaller of `(viewport height - margins) × 4/3` and the width left after the remote column, so the picture scales to the full height where the width allows it.
- On a wide screen the remote is a column beside the picture. WHEN the viewport is at most 680 px wide or taller than 5:4, THEN the remote goes below the picture.
- The picture area is sized by CSS alone, never by its content.

**REQ-138** - Stable layout, large keys  
As a visitor, I want nothing to jump when the page changes so that I can keep my eyes on the picture.

- WHEN a page changes, THEN the picture area, the bezel and the remote keep their size and position. Fastext key labels do not wrap.
- Every on-screen key (digits, HOLD, REVEAL, colour keys, CRT) has a height of at least 44 px.
- The existing key-size rules (digit and button keys 48 px, colour keys 44 px, remote column 240 px) still hold.

## Header

**REQ-139** - Page search roll  
As a visitor, I want the header number to run through page numbers while a page loads so that it feels like a set searching for the page.

- WHEN a navigation starts, THEN the page counter in the header (columns 21 to 23) steps through consecutive page numbers (100 to 999, wrapping) every 40 ms, starting at the number after the requested one.
- WHEN the first real render of the requested page arrives (cached or fresh), THEN the roll stops and the header shows the requested number.
- A new navigation, or `cancelAll()`, also stops the roll. A stopped roll never writes to the header again.
- The roll timer is registered in `engine/timers.js`.

**REQ-140** - Reduced motion for the roll  
As a visitor who prefers less motion, I want the header to show the target number at once.

- WHERE `prefers-reduced-motion: reduce` matches, THEN no roll starts and the header shows the requested number from the first frame.

**REQ-141** - Clock and sub-page indicator  
As a visitor, I want the header to keep its clock and sub-page counter.

- The header clock shows `HH:MM:SS` in columns 32 to 39.
- WHEN a page has sub-pages, THEN the `n/m` indicator is still written into the header after each sub-page render.

## Flash timing

**REQ-142** - Flash timing as on an SAA5050  
As a visitor, I want flashing text to blink at the pace of a real decoder.

- The flash period is 1.28 s (64 fields of 20 ms), visible for 75 % of it and hidden for 25 % (16 fields).
- The period is one custom property, `--tt-flash-period`, and the on/off split is one `@keyframes tt-flash` rule. Nothing else in the CSS sets a flash timing.
- WHERE `prefers-reduced-motion: reduce` matches, THEN flashing cells stay visible.

## CRT look

**REQ-143** - Restrained CRT overlay  
As a visitor, I want a faint tube look without losing legibility.

- The overlay is pure CSS on a pseudo-element of the picture area: fine horizontal scanlines, a soft vignette and a very slight text glow. It has no animation and `pointer-events: none`.
- The darkest overlay value anywhere (scanlines and vignette combined) leaves white, yellow, cyan and green text on black with a contrast ratio of at least 4.5:1. A test computes this from the CSS values.
- The overlay opacity values are custom properties in `:root`.

**REQ-144** - CRT switch  
As a visitor, I want to turn the effect off.

- The remote has a button labelled CRT with `aria-pressed`. It toggles the overlay and the glow and remembers the choice in `localStorage` key `ttl.crt.v1`.
- `?crt=0` turns the effect off and `?crt=1` turns it on. The URL value wins over the stored choice and is not stored.
- The default is on.

**REQ-145** - High-contrast preference  
As a visitor who asks for more contrast, I want no overlay.

- WHERE `prefers-contrast: more` matches, THEN the overlay and the glow are not drawn, whatever the switch says.

## Kiosk mode

**REQ-146** - Kiosk layout  
As the owner of an unattended display, I want `?kiosk=1` to show only the picture.

- WHEN the URL has `kiosk=1`, THEN the remote is hidden and the picture is the largest 4:3 box that fits the window, with a minimal bezel and the pointer hidden.
- Without `kiosk=1` nothing changes.

**REQ-147** - Kiosk rotation  
As the owner of an unattended display, I want the kiosk to cycle through the live pages.

- `pages/100.json` has a `kiosk` array of page numbers. The default list is 100, 200, 300, 400, 500 and 600. A page added later is added to the array.
- WHEN kiosk mode is on, THEN the engine goes to the next page in the list every 20 s. After the last page it returns to the first. WHEN the current page is not in the list, THEN the next page is the first in the list.
- IF the `kiosk` array is missing or has no valid entry, THEN the default list is used.
- `tools/validate-pages.mjs` fails if `kiosk` is not an array of existing page numbers, or if it contains 777 or 778.

**REQ-148** - Kiosk pause and fullscreen  
As a person at a public display, I want my input to stop the rotation.

- WHEN a key is pressed or the screen is tapped, THEN rotation pauses for 60 s from that moment. A further input restarts the 60 s.
- WHEN `f` is pressed in kiosk mode, THEN the page requests fullscreen. IF the browser refuses, THEN nothing else happens.

**REQ-149** - Kiosk timers  
As a maintainer, I want one place that owns timers.

- The kiosk timer is registered with `engine/timers.js`. Navigation clears all timers, so `navigateTo()` re-arms the kiosk right after `cancelAll()`.
- `engine/kiosk.js` has no DOM access. Its timer and clock functions are injected, so Node tests can drive it.

**REQ-150** - Kiosk documentation  
As a visitor and as a maintainer, I want to find the kiosk switch.

- Page 101 has a line about `?kiosk=1`. The README has a "Kiosk mode" section with the URL, the 20 s and 60 s timings and the `f` key.

## Wording

**REQ-151** - Neutral wording  
As the owner, I want no broadcaster brand names in the product.

- README, page text, `index.html` and the product steering file use "1980s broadcast teletext" and contain no broadcaster brand names.

## Housekeeping

**REQ-152** - Steering and layout records  
As a maintainer, I want the rules to match the repo.

- `tech.md` states that a self-hosted font file is allowed (the site loads no third-party font), and gives the font, version and licence.
- `structure.md` lists `fonts/`, `engine/mosaic.js`, `engine/display.js`, `engine/seek.js`, `engine/kiosk.js` and the new test file.
- The README requirement count and the page table are updated.
