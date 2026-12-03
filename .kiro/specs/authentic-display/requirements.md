# Requirements - Authentic Display

Requirement IDs continue from `.kiro/specs/page-from-api/requirements.md` (last used: REQ-129). Each user story uses EARS acceptance criteria format.

**Count: this file defines 95 requirements** (REQ-130 to REQ-152, REQ-166 to REQ-228 and REQ-249 to REQ-257; REQ-153 to REQ-165 belong to `page-from-api`). The other three specs define 138 (44 in `teletext-live`, 33 in `lost-broadcast`, 61 in `page-from-api`), so 233 requirements are defined across all specs. A REQ number is an identifier, not a count: `teletext-live` has gaps in its numbering.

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

---

# Round 2 (2026-12-03): the first real screen

The board now runs in kiosk mode on one office monitor in Daejeon. The first hour produced two findings, and the owner added two more requests for the judging period and for test depth. IDs continue after the highest id in all specs (REQ-165, in `page-from-api`): this section defines REQ-166 to REQ-181 (16 requirements, no gaps).

Findings, each checked in the code before this section was written:

- `engine/navigator.js` maps `F5` to HOLD and calls `preventDefault()`, so a person at the screen who pressed F5 to reload got HOLD instead. `F6` is mapped to REVEAL the same way. Keys with Ctrl, Alt or Meta already return early, so Ctrl+R already reaches the browser; a test now pins it.
- There is no record of how a kiosk run behaves over days. `engine/main.js` keeps no counters, and nothing measures visible time, fetch failures or bytes.
- When a live source fails and `localStorage` holds no copy (a first visit, a cleared profile, a judge's browser), `resolveAndRender()` shows the DATA ERROR page. A judge who opens the site while an API is down sees no data at all.
- The 40 x 24 invariant is tested with a generator in `test/grid-invariant.js`. There is no seeded generator that varies the page definition itself (cell arrays against strings, bindings, concealed cells) and prints a seed to reproduce a failure.

All steering rules still apply: no backend, no build step, no runtime dependency, every page exactly 40 x 24, eight-colour palette. This section does not change any Lost Broadcast digit, fragment or code (`engine/lost.js` is not edited).

## Keys

**REQ-166** - Browser keys belong to the browser  
As a person at a kiosk screen, I want F5 and Ctrl+R to reload the page so that I can recover the board the way I do any web page.

- `engine/navigator.js` does not handle `F5` or `F6` and never calls `preventDefault()` for them. Both reach the browser.
- HOLD toggles on `h` or `H` and on the on-screen HOLD button only. REVEAL toggles on `r` or `R` and on the on-screen REVEAL button only.
- A key event with Ctrl, Alt or Meta set is ignored by the navigator, so Ctrl+R, Ctrl+Shift+R and Cmd+R reach the browser.
- `F1` to `F4` (Fastext) and the digits are unchanged.

**REQ-167** - Help text names the keys that work  
As a visitor, I want every help line to match the keys.

- Page 101 reads "HOLD (key: h)" and "REVEAL (key: r)". The hint on page 777 (`engine/lost-view.js`, a text line, no code or fragment) reads "press REVEAL (r)". The header comment of `engine/navigator.js` and the README key table list only `h` and `r`.
- No page, README text or engine file names `F5` or `F6` as a key of this product. A test scans for it. The spec and task records of earlier rounds are history and are not edited.
- Page 100 keeps "h=HOLD  r=REVEAL  F1-F4=Fastext".

## Kiosk run log

**REQ-168** - Log core  
As the owner of an unattended display, I want counters I can quote, so that a trial is reported with measured numbers.

- `engine/kiosk-log.js` is pure: no imports, no DOM, no global timer. The clock (`now`) and the storage (`getItem`, `setItem`, `removeItem`) are injected.
- The whole log is one JSON object under the one `localStorage` key `ttl.kiosklog.v1`. It holds: `startedAt` (ISO time of the first start of this run), `visibleMs`, `turns`, `fetches` (per source: `attempts`, `failures`), `lastFailure` (`at`, `source`, `reason`), `bytes` (`page`, `script`, `font`, `api`), `unmeasured`, `reloads`, `pauses`, `gapsIgnored`.
- IF storage is missing, throws, holds invalid JSON or holds an object of another shape, THEN the log starts empty and the engine keeps running. A storage write that throws is ignored.
- WHEN `start()` finds no stored log, THEN it creates one with `startedAt` set to now. WHEN it finds a stored log, THEN the run continues, `startedAt` is kept and `reloads` goes up by 1.
- Every counter only goes up, except through `reset()`.

**REQ-169** - Visible running time  
As the owner, I want the time the board was really on screen, not the time since it was started.

- A heartbeat calls `beat(visible)` about every 5 s, and the Page Visibility API calls it at once on `visibilitychange`.
- `beat(visible)` adds the time since the previous beat to `visibleMs` only when the previous beat saw the tab visible and the gap is at most 15 s (three heartbeats). A longer gap means the machine slept, the lid was closed or the tab was frozen, so the gap is not counted and `gapsIgnored` goes up by 1.
- A hidden tab adds nothing. The first beat after `start()` adds nothing.

**REQ-170** - Counters  
As the owner, I want the counts a trial report needs.

- `turn(page)` counts a page turn when `page` differs from the previous page seen in this document. The first page of a document is not a turn.
- `fetchResult(source, ok, reason)` adds 1 to `attempts` of that source, and, when `ok` is false, 1 to `failures`, and sets `lastFailure` to the time, the source and the reason cut to 60 characters. One attempt is one call of the adapter's `fetch()`; an adapter that has several endpoints is one attempt.
- `paused()` counts every call. The kiosk calls it through `onPause`, which `createKiosk()` invokes only when a key or tap starts a pause, so a further key or tap during a pause does not count again.

**REQ-171** - Bytes transferred, and the requests that cannot be measured  
As the owner, I want the data volume counted honestly.

- `addResource(entry, ownOrigin)` takes a `PerformanceResourceTiming`-shaped object (`name`, `initiatorType`, `transferSize`, `encodedBodySize`, `decodedBodySize`) and a navigation entry (`entryType: 'navigation'`) the same way.
- Class `font` for `.woff2`, `.woff`, `.otf` and `.ttf`; class `script` for `.js` and `.mjs`; class `api` for any request to another origin; class `page` for everything else (the document, the CSS, `pages/NNN.json`, the snapshot files).
- WHEN the entry is from another origin and `transferSize`, `encodedBodySize` and `decodedBodySize` are all 0, THEN the browser withheld the sizes (no `Timing-Allow-Origin` header). The entry adds nothing to the bytes and `unmeasured` goes up by 1. A same-origin entry with `transferSize` 0 is a cache hit and adds 0 bytes.
- The log never shows an unmeasured request as 0 bytes.

**REQ-172** - Runtime wiring  
As a maintainer, I want the browser glue kept apart from the logic.

- `engine/kiosk-log-view.js` holds the runtime and the page 910 bindings. It reads no global: the document, the performance observer and the timer functions are injected.
- The log runs only when the URL has `kiosk=1`. Outside kiosk mode `main.js` creates the log only to read or reset it.
- The heartbeat timer is registered through `engine/timers.js`. `navigateTo()` calls `cancelAll()`, so the runtime re-arms the heartbeat next to the kiosk re-arm.
- A `PerformanceObserver` for `resource` entries with `buffered: true` feeds `addResource()`, so the 250-entry resource timing buffer filling up on a long run loses nothing. The document's own navigation entry is added once per load.
- `main.js` makes one `fetchSource(name)` function that calls the adapter and records the result with `fetchResult()`. The page loader, the ISS quick refresh and the Lost Broadcast bulletin loader all use it. The result, and any exception, reach the caller unchanged.
- `createKiosk()` takes an optional `onPause` callback, called when a key or tap starts a pause (not when it extends one).

## Page 910

**REQ-173** - Kiosk log page  
As a person in the room, I want to read the numbers from a few metres away.

- `pages/910.json` has title `KIOSK LOG`, `"view": "kiosklog"`, red Fastext to 100, exactly 24 rows of 40 cells, and no `source`. The engine draws it with `{{bindings}}` from `engine/kiosk-log-view.js`, the way it draws 900.
- The figures use double-height rows (run length shown, turns, fetches and failures, data transferred); every double-height row is followed by a blank row. Colours are green, yellow and white on black.
- The page shows: first start, visible running time, page turns, fetch attempts and failures in total and per source, last failure time and reason, bytes by class, unmeasured requests, reloads, rotation pauses.
- One static line states what is measured and what is not: measured are the time the tab was visible and running (a 5 s heartbeat; sleep is not counted), page turns, adapter fetches, bytes the browser reports and rotation pauses; not measured are requests with withheld sizes (counted separately), traffic the browser does not report to the page, power use and anything while the page was not loaded.
- The page re-reads the log every 5 s through a timer from `engine/timers.js`.
- IF no log exists, THEN the page says so in words and shows no zeros as data.
- Page 910 is listed on page 100 (first empty slot of `listRows`). It is not in the `kiosk` array: `normaliseKioskPages()` drops it and the validator fails if `kiosk` lists it.

**REQ-174** - Reset  
As the owner, I want to start a new trial from zero.

- The page prints the reset key: `x`, pressed twice within 5 s. The first press shows "PRESS x AGAIN TO RESET LOG" on the page; the second clears the log and starts a new run with `startedAt` set to now.
- The `x` key does nothing on any other page.
- The reset removes only the key `ttl.kiosklog.v1`. It never touches the page caches, the Lost Broadcast progress or the stored CRT choice.
- Page 101, the README and page 910 itself state the key.

## Judging-period resilience

**REQ-175** - Bundled snapshots  
As a judge opening the site weeks from now, I want to see data even when an API is down.

- `data/snapshots/<source>.json` exists for each of the six adapters: `weather`, `earthquakes`, `currency`, `iss`, `airquality`, `daejeon`.
- A file is `{ "source", "recordedAt", "basis", "result" }`. `result` is the adapter's return value (`bindings`, `fetchTime`, `sourceUrl`, and `sourceUrls` where the adapter has them) and has no `error`. `recordedAt` is an ISO UTC time with seconds and `Z`. `basis` is `live` (recorded with the real adapter) or `fixture` (the adapter ran on a recorded sample from `test/fixtures/`).
- `result.fetchTime` equals `recordedAt`. For a `fixture` snapshot `recordedAt` is the observation time stored inside the sample (`current.time` with the sample's UTC offset), never the day the file was made.
- The files contain no key, token or personal data and are small: under 30 kB each (the ISS file carries the 12 map rows as cell objects and is the largest).

**REQ-176** - Order of fallbacks  
As a visitor, I want the freshest honest data first.

- The engine takes, in this order: the live result, the page cache (`tt_cache_<source>`), the bundled snapshot, then the DATA ERROR page.
- A snapshot is never written to the page cache and never shown when a live result or a cached copy exists.
- IF the snapshot file is missing or invalid, THEN the DATA ERROR page appears as before.
- The Lost Broadcast fragment stays collectable on a snapshot page, as it is on the DATA ERROR page.
- `engine/snapshot.js` holds the rule as one function with injected `fetchLive`, `readCache`, `writeCache` and `loadSnapshot`, so Node tests cover all three orders. It has no DOM access.

**REQ-177** - A snapshot is never passed off as live  
As a visitor, I want to know at a glance that the data is old.

- A snapshot page shows `SNAPSHOT <DDMon> - LIVE SOURCE UNAVAILABLE` (for example `SNAPSHOT 03Dec - LIVE SOURCE UNAVAILABLE`, exactly 40 characters), black on yellow, on row 23, where the Fastext bar normally is. The on-screen colour keys and F1 to F4 still work.
- The page's `Fetched:` line shows the snapshot's `recordedAt`, not the time of the visit.
- Any later live or cached render of the page removes the row. The ISS page retries its live source every 5 s and drops the row on its first success. Pages with `refreshSeconds` retry at that interval.
- The row is part of the 24 x 40 grid and uses two palette colours.

**REQ-178** - Re-recording tool  
As a maintainer, I want one command that refreshes the snapshots.

- `tools/refresh-snapshots.mjs` (Node built-ins and `sources/*.js` only) runs each real adapter, or the named ones, and writes `data/snapshots/<source>.json` only when the adapter returns no `error`. An adapter that fails leaves its old file in place and the tool exits with 1.
- `--fixtures` runs the adapters on `test/fixtures/<source>.json` through a stubbed `fetch` and sets `recordedAt` from the observation time inside the sample. IF the sample has none, THEN the tool refuses to write it.
- Files are written with a two-space indent and a final newline, so a re-recording shows only the data that changed.
- Run as `node tools/refresh-snapshots.mjs [--fixtures] [source ...]`. Snapshots for `airquality` and `daejeon` were recorded with `--fixtures`; the other four live on 2026-12-03.

## Property-style tests

**REQ-179** - Seeded generative tests without packages  
As a maintainer, I want broad randomised checks that I can repeat.

- `test/properties.test.js` contains a small seeded pseudo-random generator (mulberry32). The seed comes from the environment variable `PROPS_SEED`, or from the clock when it is not set, and every failure message begins with `seed=<n>`. No package is imported.
- 500 random page definitions (random row counts from 0 to 40, colours from the palette and also invalid names, `cells` as strings of random length with bindings and non-BMP characters, as arrays of random length with partial cell objects, concealed and flashing cells, missing `cells`) pass through `resolveBindings()` and `renderPage()` on a fake DOM. Every result has exactly 24 rows of exactly 40 cells, and every `data-fg` and `data-bg` is one of the eight colours.
- Random bitmaps (random width and height, with ragged rows) pass through `bitmapToSextants()`: the number of rows and the length of each row are as the bitmap size requires, and every character is U+0020, U+258C, U+2590, U+2588 or in U+1FB00 to U+1FB3B. `sextantsToBitmap()` returns the same pixels.
- 500 random latitudes and longitudes, including values outside the valid range, give `latLonToCell()` a row in 0 to 11 and a column in 0 to 39.

## Agent Skill

**REQ-180** - Skill for adding a page by hand  
As a developer in any Kiro session in this repo, I want the knowledge `page-maker` uses without starting that agent.

- `.kiro/skills/add-teletext-page/SKILL.md` has YAML frontmatter with `name` (equal to the folder name) and `description`, as the Agent Skills format requires, and a Markdown body.
- The body states the 40 x 24 rule, the page JSON skeleton, the adapter contract (the one exported async `fetch()`, its return shape, the per-endpoint timeout and fallback, the allowed import), the index and kiosk steps, the page number rules and the validation commands.
- It points to the repo's own files for detail and does not copy the specs.
- A test checks the frontmatter, the folder name and that the validation commands are the ones in `tech.md`.

## Records

**REQ-181** - Steering, README, counts  
As a maintainer, I want the records to match the repo.

- `structure.md` lists `engine/kiosk-log.js`, `engine/kiosk-log-view.js`, `engine/snapshot.js`, `pages/910.json`, `data/snapshots/`, `tools/refresh-snapshots.mjs`, `test/properties.test.js` and `.kiro/skills/`. It records `data/snapshots/` as a second recorded-data exception to "no generated artefacts", next to `fonts/bedstead.woff2`.
- `tech.md` states the fallback order live, cache, snapshot, error, and that snapshot data is shown only with its marker.
- The README has the page 910 row, the key table without F5 and F6, the snapshot behaviour, and the new requirement total. The count lines of all four `requirements.md` files, of the two `tasks.md` files that state counts, and the README agree: 16 new requirements, 12 new tasks, 157 requirements defined in total at the end of round 2 (167 after the consistency round, REQ-184).

## Consistency round (2026-12-03)

An outside reviewer cloned the repo fresh and found that the records lagged the code. This section fixes the records and two screen defects. It sits in this spec because it extends REQ-181 (records) and REQ-138 and REQ-173 (remote and page 910). REQ-183 concerns the tasks of `page-from-api`. New ids continue after REQ-181 and T-137.

**REQ-182** - Line endings are LF everywhere  
As a developer on Windows, I want a fresh clone to pass the tests.

- A root `.gitattributes` sets `* text=auto eol=lf` and marks fonts and images (`*.woff2`, `*.woff`, `*.otf`, `*.ttf`, `*.png`, `*.jpg`, `*.jpeg`, `*.gif`, `*.webp`, `*.ico`) binary.
- The index and the working tree agree: `git ls-files --eol` shows no `i/crlf` and no `w/crlf` or `w/mixed` for a text file.
- A fresh `git clone . <temp folder>` passes the full test command with `core.autocrlf=true` in force. The result line is reported separately from the working-tree result.
- Amendment (resolves the conflict with REQ-198): the LF rule applies to text files that Git normalises. A file that `.gitattributes` marks `-text` or `binary` is a record kept byte for byte and is exempt. The tests find these files with `git check-attr text` (attribute `unset`), not by file name, so a new `-text` rule needs no test change. Every other tracked file must still be LF.

**REQ-183** - Task lists state what is done  
As a reviewer, I want every task box to match the repo.

- The spec-sync check (the `spec-sync-on-task-change` prompt) is run by hand over `page-from-api/tasks.md`. A task whose work exists, with evidence (file, test, date), is ticked; work that is missing is finished first.
- T-121 to T-125 (page 610) are ticked with a dated `Result` line each. The count line of `page-from-api/tasks.md` is unchanged (28 tasks).

**REQ-184** - One source for counts  
As an author of the write-up and the video, I want every number to come from one place.

- `tools/count-facts.mjs` (Node built-ins only, writes nothing) prints JSON with: specs, requirements defined (total and per spec), tasks (total and ticked), tests from a real `node --test` run (`--no-tests` skips it), pages, index slots (used and total), IDE hooks, CLI agent hooks, agents, MCP tools, skills, `FIRINGS.log` lines and how many of them are failures, commits.
- The README has a "Facts" table. `test/consistency.test.js` fails when a number in the table differs from the script output. The suite runs once inside that test; the child run sets `TTL_COUNT_FACTS=1` and the test skips itself there.
- The count lines of the four `requirements.md` files, the two `tasks.md` files that state counts, the README text and the docs state the same totals: 167 requirements defined (44 + 33 + 41 + 49), after this round.
- The README makes no claim that a page "has not been added" with `page-maker`: pages 600 and 610 were (see `docs/kiro-sessions/LOG.md`). The kiosk list, the slot counts and the page counts are the ones in the files.

**REQ-185** - Page 910 byte breakdown fits  
As a viewer of the kiosk log, I want no line cut off at column 40.

- The byte breakdown is two rows: `page` and `js` on the first, `font` and `api` on the second. No value is cut for sizes up to hundreds of GB. The DATA row says the sizes are as reported.
- To make room, the "MEASURED" text is three rows instead of four. The page stays 24 rows by 40 columns, and every double-height row is followed by a blank row.

**REQ-186** - Page 910 shows local time  
As a viewer in any time zone, I want the "since" time in my own clock.

- The title row reads `KIOSK LOG  since 03Dec 18:14 +09:00`: local date and time of the first start, then the zone offset in force on that date. The "Last fail" row uses the same local clock. `engine/kiosk-log-view.js` takes `tzOffsetMin` (minutes east of UTC) so tests do not depend on the machine's zone; without it the browser's own offset for that date is used.

**REQ-187** - The on-screen remote is comfortable on wide screens  
As a visitor on a large monitor, I want keys that are easy to hit.

- On screens wider than 1200 px the digit, HOLD, REVEAL, CRT and fastext keys are at least 56 px high. On narrower screens they stay at 48 px (fastext keys 44 px at least); no key is ever below 44 px.
- The remote keeps its 240 px column, so `--tt-pw` and the picture's fill of the window height do not change.

**REQ-188** - The hook claim is exact  
As a judge reading the README, I want to know what the hooks do and do not see.

- `README.md` and `docs/kiro-sessions/README.md` state that the `PostToolUse` hook (matcher `write`) sees only files written with the agent's write tools. A file created through a shell command, such as `pages/600.json`, is not seen and has no line in `.kiro/hooks/FIRINGS.log`.
- They state that the `Stop` hook runs the validator and the full tests at the end of every turn and is the safety net. It reports a failure and cannot block. `tools/hooks/stop.mjs`, `tools/hooks/post-write.mjs`, the two agent files, `structure.md` and `tech.md` say the same.

**REQ-189** - Steering and IDE hook prompts are current  
As an agent working in this repo, I want rules that match the code.

- `product.md`, `structure.md` and `tech.md` cover pages 600, 610 and 910, multi-endpoint pages, numbering 600-799, the kiosk run log, snapshots, the skill, the MCP server, LF line endings, `tools/count-facts.mjs` and what the hooks see.
- The three IDE hook prompts run the real validator (`validate-pages`), state the real adapter import rule (`run-tests-on-engine-save`), and check count lines and ticked tasks (`spec-sync-on-task-change`). They remain unfired; the README says so.

**REQ-190** - A refusal is logged as the agent's rule says  
As a reader of the log, I want every entry to follow the same rule.

- The refused entry in `docs/kiro-sessions/LOG.md` has `Files: none` and `Tests: not run`, as the `page-maker` prompt requires. The changes that followed the refusal are recorded in the spec (T-114 to T-120).

**REQ-191** - Data sources and licences  
As a visitor and a re-user, I want to know where each number comes from and on what terms.

- The README has "Data sources and licences": for each provider its API URL, its licence or attribution term, the page that states it, and the date it was checked. A term that could not be checked is written "not verified".
- Open-Meteo is covered by CC BY 4.0 with a link to Open-Meteo next to displayed data, and by its non-commercial free tier. The README does not claim more than the provider's page says.

### Addition: continuous integration and credit line (REQ-192 to REQ-196)

Two items added to the same round. New ids continue after REQ-191 and T-148. They extend REQ-191 (the README records the Open-Meteo link gap) and REQ-182 (tests need LF and no network).

**REQ-192** - The tests run on every push  
As a maintainer, I want a failing change to be visible without running anything locally.

- `.github/workflows/test.yml` runs on `push` and on `pull_request`, with a matrix of `ubuntu-latest` and `windows-latest`, Node 22.
- The steps are `actions/checkout@v4`, `actions/setup-node@v4` (`node-version: 22`), then `node tools/validate-pages.mjs`, then `node --test "test/*.test.js" test/grid-invariant.js`. No other action is used, and each action is pinned to a major version.
- The workflow has `permissions: contents: read` and installs nothing (no `npm install`). On Windows the steps run under `bash` so the quoted glob reaches Node unchanged.

**REQ-193** - The tests need no network  
As a maintainer on a CI runner, I want the same result as on my machine.

- No test calls a real external API. The audit ran the full suite with `globalThis.fetch` wrapped to log every URL that is not loopback; it logged none. The MCP probe tests use a local HTTP server.
- A test fails when a test file or the workflow would need a secret, a token or an `npm` install.

**REQ-194** - The README shows the build status and one test command  
As a visitor, I want to see at once whether the repository passes.

- The first lines of `README.md` hold the status badge of the workflow for `SongT-50/teletext-live` (badge image `https://github.com/SongT-50/teletext-live/actions/workflows/test.yml/badge.svg`, linked to the workflow's page).
- A test reads the test command from the workflow and from the README and fails if they differ. The README's own copy of the command is the one in its "Running locally" block.

**REQ-195** - A credit line sits under the picture  
As a viewer, I want to follow a link to the provider of the data on screen, as Open-Meteo's CC BY 4.0 terms ask.

- `index.html` has a `<footer id="tt-credit">` after the frame, outside the 40 x 24 grid. `engine/credit.js` (pure, no imports) builds its content from a list of credits; `engine/main.js` sets it when a page loads.
- It reads `Data: <name> (<licence>)` for each credit. The name is a real link (`https`, `target="_blank"`, `rel="noopener noreferrer"`); the licence is a link when a licence URL is given, else plain text. A page without a credit leaves the footer empty and invisible but keeps its height, so a page change moves nothing (REQ-138).
- The footer follows the keypad and the fastext keys in the focus order, so the keys are reached first. The footer is named "Data source credit"; each link ends in visually hidden text "(opens in a new tab)" and the licence link starts with hidden text "licence". Link focus uses the same visible outline as the remote's keys.
- The picture height budget in `style.css` reserves the footer height (`--tt-credit-h`), so the footer never overlaps the picture, in kiosk mode too. It is therefore never hidden. A refresh of the same page does not rebuild the footer, so a focused link keeps focus.
- Page 777 shows its credits only after the signal is restored; 778 and the static pages show none.

**REQ-196** - Every live page declares its credit  
As a maintainer, I want a missing credit to fail the validator.

- A page JSON has an optional `credit`: an array of one to four objects `{ "name", "url", "licence", "licenceUrl" }`. `name` is 1 to 40 characters and `url` is an `https://` URL. `licence` is at most 24 characters and is given only where the provider's terms were read (REQ-191); `licenceUrl` is an `https://` URL and needs `licence`. Any other key, a duplicate URL and an unknown shape are errors.
- `tools/validate-pages.mjs` (`validatePage`, also used by the `validate_page` MCP tool) fails a page that has a `source` other than `meta`, and page 777, when `credit` is missing. A cross-check fails if the credits of page 777 do not cover the URLs of pages 200, 300, 400 and 500.
- Pages 200, 300, 400, 500, 600, 610 and 777 carry a credit. Open-Meteo has `CC BY 4.0` with `https://open-meteo.com/en/licence`. USGS, Frankfurter and Where The ISS At have no licence label because the README says "not verified".
- The `page-maker` agent prompt and the `add-teletext-page` skill name the `credit` field. The README "Known gap" paragraph is replaced by the footer.

## Records round (2026-12-03)

A third outside review compared the public repository with the demo video and the write-up. It found records that were wrong or too generous, and a few rough edges visible in a recording. New ids continue after REQ-196 and T-154. Nothing here changes the Lost Broadcast.

**REQ-197** - Session transcripts are in the repository, unchanged  
As a judge, I want to read what was asked of Kiro and what it printed.

- `docs/kiro-sessions/transcripts/` holds the prompts (`.md`) and the raw `kiro-cli` output (`.log`, and two `.timed.jsonl` files whose lines carry elapsed seconds and wall-clock time) of sessions 01 to 11, byte for byte as received. Before copying, every file was read for personal names, e-mail addresses, home-directory paths and tokens; none was found, so nothing was removed or masked. The public GitHub handle in the repository URL (`SongT-50`) appears in some output; it is already in the README badge.
- The two `.timed.jsonl` files were captured with CRLF line endings. `.gitattributes` marks `docs/kiro-sessions/transcripts/*.jsonl` as `-text`, so Git keeps their bytes and the LF rule of REQ-182 still holds for every other text file.

**REQ-198** - The transcript index is honest  
As a judge, I want to know what the transcripts are and what they are not.

- `docs/kiro-sessions/transcripts/README.md` has a table with, per session: number, date, agent (`default`, `teletext-dev` or `page-maker`, "unknown" when it cannot be told, "inferred" when read from `.kiro/hooks/FIRINGS.log`), a one-line purpose and the outcome.
- It says: the sessions before these, the first seven (2026-12-01), were not recorded; sessions 06 and 09 were resumed (06b after a dropped connection, 09b after an early stop); the prompts were drafted with the help of another AI assistant; and the terminal scene of the demo video is a replay of `08b_page610.timed.jsonl`.

**REQ-199** - The refusal record matches the transcript  
As a reader of `LOG.md`, I want the refused Daejeon request described as it happened.

- The transcript `08_page610.timed.jsonl` shows `page-maker` calling `probe_api` on both URLs (both passed), then `list_pages`, then one repo check, and refusing because of five conflicts with its procedure. It wrote no file and no log entry. The `LOG.md` entry therefore says the two URLs were probed and passed, and that the entry itself was written afterwards, by hand, in session 08a. It no longer says "none probed" or "refused before step 1".
- The rule changes of "Rules round 2" were made by the `teletext-dev` agent in session 08a, from a prompt written by a person. `LOG.md` says exactly that, not "made by a person".
- REQ-153 and the `page-maker` prompt allow a refusal after probing: it comes before the first file is written, not before the first tool call. The `API:` line of a refusal names the URLs probed and their verdicts, and says `none probed` only when no probe ran.

**REQ-200** - The README says that CI ran  
As a visitor, I want the status line to be true.

- `README.md` says the workflow ran for the first time on commit `1837e66` and passed on `ubuntu-latest` and `windows-latest`. The badge stays. `.kiro/steering/tech.md` and the spec text that said "not yet seen running" are updated to match.

**REQ-201** - Hook numbers are honest  
As a judge, I want to know how many hook lines ran a check.

- `tools/count-facts.mjs` reports `firings` as an object: `total` (all lines), `sessionStarts`, `writeChecks` (write-hook lines that ran the validator or the tests), `writeSkipped` (write-hook lines skipped because the path is outside `pages/`, `engine/`, `sources/` and `test/`), `failingChecks` (lines with a non-zero exit) and `stopRuns` (end-of-turn lines). `firingsLines` and `firingsFailures` are removed. Lines that none of these classes cover are counted in `other`, so the parts add up to `total`.
- `README.md` states in words that skipped lines are not checks, and quotes `writeChecks` and `writeSkipped` separately. The README "Facts" table does not carry these numbers (they change with every session); the script prints them.

**REQ-202** - Page 910 says what the kB figure covers  
As the owner of a kiosk, I want to read the byte figure correctly.

- The byte figure on page 910 is labelled "SITE FILES" and is the sum of the page, scripts, font and page JSON that the site itself serves. API response sizes are not included, because the public APIs send no `Timing-Allow-Origin` and the browser reports such transfers as 0 bytes (shown as "size hidden", never as 0). Page 910 and the README say so in these words.

**REQ-203** - API bodies are measured in script  
As the owner of a kiosk, I want an honest figure for what the APIs sent.

- Each adapter reads its response as text, records the byte length of that text (UTF-8, before parsing and uncompressed) and returns the sum over its live responses as `bodyBytes` in its result. A response from the adapter's own `localStorage` copy is not counted. A mock `Response` without `text()` still works and reports no `bodyBytes`.
- `engine/main.js` passes `bodyBytes` to `engine/kiosk-log.js`, which adds it to a separate counter `apiBodies`. Page 910 shows it as "API BODIES", with the note "uncompressed, measured in script". It is never added to the site-files figure. A test fixes the counts for recorded fixtures and the sum.

**REQ-204** - A calm placeholder while data loads  
As a viewer of a recording, I want a loading page to look unfinished, not broken.

- An unresolved `{{binding}}` is drawn as four dim dots (`····`, U+00B7), in blue on the row's background (cyan on a blue row), instead of `????`. The width stays 4 cells and every row stays 40 cells. The rolling header number remains the loading signal. The renderer exports `PLACEHOLDER`; tests and the MCP `render_page` view use it, so a missing binding is still found.

**REQ-205** - The credit line is legible on a 1080p recording  
As a viewer of a recording, I want to read the data credit.

- The credit text is at least 15 px, in a colour with at least 7:1 contrast against its background. The footer reserves its height in the picture budget (`--tt-credit-h`), so it overlaps neither the picture nor the remote, in normal and kiosk mode. The credit wraps inside the footer; it is never cut off.

**REQ-206** - Wording on pages and in the README is exact  
As a reader, I want sentences that match the product.

- Page 300 and the README say that it lists earthquakes of magnitude 4.5 and above from the last 24 hours, not "every earthquake".
- A live page is a page JSON plus a small adapter module; a static page is one JSON file. No sentence in the README, steering, the skill or the docs says "one file" for a live page.

# Round 3 (2026-12-03): the screen must explain itself

The first real screen was shown to people with nobody standing next to it. Feedback: "Looking at the screen alone, people cannot tell what it is. I have to explain it before anyone can say what they think." A noticeboard that needs a person beside it has failed. This round adds a caption under the picture, a "what is this?" page in the rotation and a visible countdown to the next page. New ids continue after REQ-206 and T-165. Nothing here changes the Lost Broadcast, the 40 x 24 rule or the data layer. The round adds no network request to any outside host: page 110 is static, and the countdown reads titles from page JSON files the site already serves.

**REQ-207** - A caption strip explains the screen in kiosk mode  
As a passer-by, I want one plain sentence under the picture that says what I am looking at.

- `index.html` has `<div id="tt-caption">` after `#tt-frame` and before `<footer id="tt-credit">`, outside the 40 x 24 grid. It holds a text element `#tt-caption-text` and a status element `#tt-next` (REQ-210). It is hidden unless `body` has the class `tt-kiosk`; normal mode is unchanged.
- The default text is `Live public data, 1980s teletext style - pages turn by themselves - no login, no ads, no tracking`. It is plain ASCII, so it is the same on every machine.
- The strip uses the system UI font (`system-ui` first, then Korean-capable fallbacks), not the teletext typeface, because Bedstead cannot draw Korean or most other scripts.
- The caption text is 28 px, white on black (21:1), centred, wraps to at most two lines (a third line is cut with an ellipsis), so about 3 m reading distance on a 27-inch 1080p monitor works.
- The strip reserves its height in the picture budget through `--tt-caption-h`, set only in kiosk mode and used by the same `calc()` as `--tt-credit-h`. The picture scales to the height that remains. The strip never overlaps the picture, the credit line or the remote. The class names that carry this layout are `tt-kiosk`, `tt-caption`, `tt-caption-text` and `tt-caption-next`, and tests check them.

**REQ-208** - The operator can replace the caption with `?caption=<text>`  
As an operator, I want to say it in my own language.

- `engine/caption.js` (pure, no DOM, no imports) exports `DEFAULT_CAPTION`, `CAPTION_MAX` (120) and `parseCaption(search)`. `parseCaption` reads `caption` from the query string with `URLSearchParams` (so it is URL-decoded), removes control characters (U+0000 to U+001F, U+007F to U+009F), removes the bidirectional override and isolate characters (U+202A to U+202E, U+2066 to U+2069, U+200E, U+200F) that can reorder text visually, replaces runs of whitespace with one space, trims, and cuts the result to 120 code points (never inside a surrogate pair). If nothing is left, or the parameter is absent, it returns `DEFAULT_CAPTION`.
- The caption is written with `textContent` only. It is never given to `innerHTML`, `insertAdjacentHTML` or a template. The text `<img src=x onerror=alert(1)>` is therefore shown as those characters. A test scans `engine/` for such calls on the caption.
- Korean text works: it is drawn by the system font, and the 120-code-point cap counts Korean characters as one each.
- The parameter is read once at boot, and only when `?kiosk=1` is also set. Without `?kiosk=1` it has no effect.

**REQ-209** - Page 110 "WHAT IS THIS SCREEN?" is in the index and first after 100 in the rotation  
As a passer-by who waits one page turn, I want the screen to tell me what it is.

- `pages/110.json` is a static page (no `source`, no `credit`): header row, a double-height title `WHAT IS THIS SCREEN?`, three short lines (it shows live public data; the data comes from public sources named on each page; no login, no ads, no tracking), a "try it yourself" block with the site address `songt-50.github.io/teletext-live` in a double-height row and the line `Type three digits to change page.`, a small mosaic motif built with `engine/mosaic.js`, and the dead-channel line `One channel is off the air. Can you bring it back? See page 777`. Lines are short (at most 38 characters), groups are separated by a blank row, and the title and the address are double height, so it reads across a room.
- It is exactly 24 rows of 40 cells, uses the eight colours only, and passes `tools/validate-pages.mjs`. It does not reveal the restore code or any fragment.
- `pages/100.json` lists it as `110 What is this?` in the next empty slot of the two-column list (the existing slots do not move), and the `kiosk` array becomes `[100, 110, 200, 300, 400, 500, 600, 610]`. `DEFAULT_KIOSK_PAGES` in `engine/kiosk.js` gets 110 in the same place. Page 110 is not hidden: it is not in the `HIDDEN` set of the kiosk.
- The site address was checked: `https://songt-50.github.io/teletext-live/` answered 200 on 2026-12-03.

**REQ-210** - The screen says what comes next and when  
As a passer-by, I want to know that the screen turns by itself and that waiting pays off.

- In kiosk mode `#tt-next` shows `next: <NNN> <TITLE> in <S> s`, for example `next: 300 EARTHQUAKES in 12 s`. The title is the `title` field of that page's JSON, fetched once per page from the site (`pages/<NNN>.json`, cached in memory); until it arrives, or if the fetch fails, the text is `next: <NNN> in <S> s`.
- The deadline and the next page come from the kiosk object (`dueAt()` and `next()` in `engine/kiosk.js`), the same values the rotation uses, so the text cannot disagree with what happens. During a pause (a key or tap) the deadline is the end of the pause and the text keeps counting down to it.
- The text updates once per second from one self-rescheduling timer (`setTimeout`, no `setInterval`: page 910 tests forbid it in `main.js`) started at kiosk boot. There is no animation, fade or transition on it, so `prefers-reduced-motion` needs no special case; a test confirms the strip declares no `animation` or `transition`. The status element has `aria-live="off"` so a screen reader is not interrupted every second.
- `engine/caption.js` exports `nextLabel({ page, title, seconds })`, which builds the text (seconds are rounded up and never below 0). The title is upper-cased and cut so the text stays one line.
- The timer is not a page timer: it survives `cancelAll()`. It does not fetch anything except the title files above.

**REQ-211** - The README documents the caption and page 110  
As an operator, I want to set this up from the README alone.

- The README "Kiosk mode" section documents `?caption=`, the 120-code-point cap, the stripping rules, that it is plain text, the default text, page 110, the countdown, and an example URL with a Korean caption, once percent-encoded and once decoded. The README page table has a row for 110.
- `.kiro/steering/product.md` and `structure.md` list page 110 and `engine/caption.js` and the new test file; `tech.md` mentions the caption strip. The page-from-api and authentic-display count lines, the README intro and the README Facts table equal the output of `node tools/count-facts.mjs`.

**REQ-212** - Counts and records stay equal  
As a judge, I want the numbers to agree.

- After this round there are 188 requirements in total (70 in `authentic-display`, REQ-130 to REQ-152 and REQ-166 to REQ-212) and 173 tasks (67 in `authentic-display`, T-95 to T-113 and T-126 to T-173). Every task of the round is ticked, states a result, and cites requirements that exist; every new requirement is cited by a task. The README Facts table (requirements, tasks, pages, index slots) equals `tools/count-facts.mjs`.

# Reveal regression (2026-12-03): REVEAL must not blank live data

Seen while recording: on page 200, after the data had loaded, pressing REVEAL redrew the page with placeholders and an empty `Fetched:` line. Since REQ-204 an unresolved binding is a visible dim placeholder, so the empty-binding redraw in `renderCurrentPage` became visible. Pages 300, 400, 500, 600 and 610 shared the code path.

**REQ-213** - A reveal toggle never loses data that is already on screen  
As a viewer, I want REVEAL to uncover the concealed text without blanking the live values.

- The re-render that REVEAL (on or off) triggers uses the bindings last drawn for the current page: the live or cached values, the `Fetched:` time, the cache indicator, the map rows of page 500 and the sub-page rows of page 300 with the sub-page that is showing. It never resolves the page template against an empty binding set, so no live cell returns to the REQ-204 placeholder and the `Fetched:` line stays filled. This holds for pages 200, 300, 400, 500, 600 and 610, for fresh and for cached data, in both directions, and on every sub-page.
- The last drawn bindings belong to one page load. A new page load discards them; a reveal toggle during a load re-renders nothing (REQ-092). A cached pre-render and the fresh render use the same drawing path, so cached data on page 500 draws its map rows too. When the source failed and the error page is showing, REVEAL redraws the error page.
- A test in Node builds each live page from recorded fixtures through the engine's drawing seam, redraws it for reveal on and off, and requires cell-for-cell equality with the first draw outside the fragment cells.

# Round 4 (2026-12-03): the board shows the agent's own work

The three CLI agent hooks already run the validator and the tests and append a line to `.kiro/hooks/FIRINGS.log`. A judge cannot read a log while the agent works, and a judge without Kiro installed cannot see what the agent reads. This round puts the checks on the board (page 920), lets anyone run the agent's screen tool from a terminal (`tools/mcp/try.mjs`), and removes wording that claims more than the repository shows. New ids continue after REQ-213 and T-175. Nothing here changes the Lost Broadcast, the 40 x 24 rule, the data layer or the kiosk rotation. The site adds one same-origin request, to `data/build-status.json`, and only while page 920 is on screen.

**REQ-214** - A pure writer turns one hook run into the build-status record  
As a judge, I want one small file that says what the agent's checks did and when.

- `tools/hooks/status.mjs` exports `nextStatus(prev, run, { at, sessionId, newSession })` (pure: no clock, no file system, no environment) and `writeBuildStatus({ run, sessionId, newSession, file, fs, now, warn })`. The second reads the previous file through the injected `fs`, calls the first, and writes the result with the injected `fs` and `now`. Both default to the real ones; tests inject fakes.
- A run is `{ hook, event, tool, file, skipped, skipReason, validator, tests }`. `validator` is `null` (not run) or `{ ok, summary }`. `tests` is `null` or `{ ok, total, pass, fail }`. `tool` and `file` are `null` when the event has none (Stop, SessionStart).
- The record is `{ v: 1, updatedAt, last, standing, session, recent, strip }`. `last` is the run just recorded plus `at` (ISO UTC time) and `ok` (`true`, `false`, or `null` for a skipped run). `standing` holds the latest result of each check, `validator` and `tests`, with the time it was recorded; a run that did not run a check keeps the earlier standing for it. `session` is `{ id, since, checks, failing }`: the number of checks run (validator and tests each count one) and how many of them failed since the session began. `recent` is the last 6 runs that ran at least one check, newest first, each `{ at, hook, event, tool, file, what, ok }` with `what` one of `validator`, `tests`, `validator+tests`. `strip` is a string of at most 24 characters, newest first, one `G` (every check of the run passed) or `R` per run that ran at least one check.
- A skipped run (a write outside `pages/`, `engine/`, `sources/`, `test/`, and `SessionStart`) updates `last`, `updatedAt` and the session, but adds nothing to `recent`, `strip` or the check counts. A skipped run is not a check (REQ-201 uses the same rule for `FIRINGS.log`).
- A new session starts when `newSession` is true (the SessionStart hook), when there is no previous record, or when the event carries a `session_id` that differs from the stored one. Counters then restart at 0 and `since` is the time of that run.
- Strings are cut to 120 characters and have newlines removed. Non-finite test numbers become `null`. A previous record that is not an object of version 1 is ignored.
- `writeBuildStatus` never throws. It writes a temporary file next to the target and renames it, so a reader never sees half a file; if the rename fails it writes the target directly. Any failure is reported once through `warn` (stderr: `build-status write failed: <message>`) and returned as `{ ok: false }`. The output has two-space indentation and a final newline.

**REQ-215** - The three hook scripts write the record, and the record can never fail a hook  
As an operator, I want the board to follow the real hooks, not a copy of their logic.

- `session-start.mjs`, `post-write.mjs` and `stop.mjs` each call `writeBuildStatus` once per run, after `logFiring` and before exit, with the same validator and test results they print and log. SessionStart passes `newSession: true`. Every hook passes `event.session_id` when present.
- Exit codes and printed output of the three hooks do not change. A thrown or failed write leaves the exit code as it was.
- The file is `data/build-status.json`. `TTL_BUILD_STATUS` redirects it (like `TTL_HOOK_LOG` for the log), so tests never touch the committed file. No test writes the real file.
- `data/build-status.json` is committed. It is the second exception, with `data/snapshots/*.json`, to "no generated artefacts": the hooks re-record it, and on the public site it is the state at the last commit. `structure.md` says so. The committed file is valid for the page model (a test parses it).
- The file is small (under 4 kB) and holds no path outside the repository, no user name and no environment value: `file` is repository-relative with forward slashes.

**REQ-216** - Page 920 BUILD STATUS shows the record in 40 x 24  
As a judge, I want the agent's checks on the board in one glance.

- `pages/920.json` has `view: "buildstatus"`, no `source` and no `credit`, and is drawn by the engine like 900 and 910. `engine/build-status-view.js` (pure, no DOM, imports only `renderer.js` and `kiosk-log-view.js`) exports `parseBuildStatus(text)`, `buildStatusBindings(status, nowMs, opts)` and `buildStatusPage(pageDef, input, nowMs, opts)`.
- Rows of the page: a double-height state line; the last hook and the file (or the event when there is no file); the time of the last run in local time with the zone offset (`localStamp` and `zoneOffset` of `kiosk-log-view.js`) and its age; the validator and the tests, each with `PASS` or `FAIL` and its numbers; the session counters `checks run` and `failing`; the last 6 results as rows, `PASS` in green and `FAIL` in red; a strip of 24 block characters (U+2588), green or red, oldest at the left and newest at the right.
- State line (amended 2026-12-03, test counts instead of check counts): `ALL GREEN <pass>/<total>` in green when every standing check passes, for example `ALL GREEN 564/564`, with the numbers of the standing tests result; `<n> FAILING <pass>/<total>` in red when the tests fail, n being the number of failing tests, for example `3 FAILING 561/564`; `VALIDATOR FAIL <pass>/<total>` in red when only the validator fails. The validator keeps its own row. When the tests result has no usable numbers the numbers are left out (`ALL GREEN`), never replaced by a check count. The failing line flashes at the normal flash rate (REQ-142); the green line does not. No standing check yet: `NO CHECKS YET` in yellow. The words `PASS` and `FAIL` are always printed, so colour is never the only signal.
- A missing file (fetch failed or answered an error) draws `NO STATUS FILE` in yellow, one explanatory line and the honesty note, and nothing else is invented. A file that is not valid JSON or has the wrong shape draws `STATUS FILE UNREADABLE` in red (not flashing) the same way. Both are in-grid states; a blank page never appears.
- Every state (green, failing, no checks yet, missing, unreadable) renders exactly 24 rows of 40 cells with the eight colours only. Tests build each through `buildStatusPage` and `resolveBindings` and assert it, including a file with 120-character strings and 24-character-long hook names.

**REQ-217** - Page 920 re-reads the file every 3 s, says what it is, and stays out of the rotation  
As a judge, I want the screen to change while the agent works, and to be told when it cannot.

- While page 920 is displayed, `engine/main.js` fetches `data/build-status.json` (same origin, `cache: 'no-store'`) and redraws, then does so again every 3 s (`STATUS_REFRESH_MS`) through one page-scoped timer registered with `engine/timers.js`. Leaving the page cancels it (`cancelAll()` on navigation); a response that arrives after navigation is discarded by the navigation token. A redraw that would paint identical cells is skipped, so the flashing state line does not restart its phase every 3 s. A REVEAL toggle redraws the last drawn picture.
- The page carries one note, three rows wide, that says what the file is: `Public site: state at the last commit. Live updates only when served from a working tree where hooks run.` Nothing on the page claims the data is live on the public site.
- Page 920 is listed on page 100 in the next empty slot (`920 Build status`; slot 12 of 16; existing slots do not move). It is not in the `kiosk` array. `engine/kiosk.js` (`HIDDEN`) and `tools/validate-pages.mjs` refuse it there, as for 910.
- The page adds no request to any other origin, no `setInterval`, and does not write `localStorage`. The kiosk log is untouched.

**REQ-218** - `node tools/mcp/try.mjs <page>` shows what the agent's screen tool returns  
As a judge without Kiro installed, I want to run the same tool call the agent runs.

- `tools/mcp/try.mjs` (Node built-ins only, dev-only) starts `tools/mcp/teletext-screen.mjs` as a child process over stdio and performs the real MCP exchange: `initialize`, the `notifications/initialized` notification, then `tools/call` with `render_page` and `{ page: <n> }`. It prints the text of the first content block of the result to standard output exactly as the tool returned it: 24 lines of 40 characters, a newline after each. Amended 2026-12-03: by default the call carries `bindings`, the `result.bindings` of the bundled snapshot of the page's source (`data/snapshots/<source>.json`) plus `fetchTime` = its `recordedAt`, so the picture is complete without the network, and one line is printed above the picture: `bindings: bundled snapshot of <YYYY-MM-DD>; add --fetch for live data`. A page without a source sends no bindings and prints no such line; a source without a snapshot prints `bindings: none, no bundled snapshot for source "<name>"; add --fetch for live data`. `--raw` sends no bindings and prints no line (today's placeholder picture); `--raw` with `--fetch` is a usage error.
- The tool itself (`render_page`) never prints the raw text `__rows__` (amended 2026-12-03): a page with a `__rows__` slot that gets no usable rows (no bindings, other bindings only, an empty or invalid `__rows__`) shows one placeholder row (`····`) there and adds a note. A test renders every page with several such binding sets.
- `--verbose` prints, to standard error and before the picture, the JSON-RPC `tools/call` request that was sent. `--fetch` adds `fetch: true` to the arguments so the tool uses the live adapter; without it nothing leaves the machine.
- A page that is missing, a non-numeric argument or no argument prints one usage or error line to standard error and exits 1. A server error (`isError`) prints its message to standard error and exits 1. A server that does not answer within 20 s is killed and the exit code is 1. The child is always stopped.
- `test/try.test.js` runs the script as a real subprocess for a static page and for a page with recorded bindings, asserts 24 lines of 40 characters, compares the output with the tool's own answer, checks the `--verbose` request, the `--fetch` argument (against a local HTTP server or by the request sent, never the internet) and the error exits.

**REQ-219** - The README starts with a "Try it in 60 seconds" box  
As a judge, I want three commands and one sentence before anything else.

- Near the top of `README.md` (after the introduction and the count paragraph) a box lists three commands: `git clone`, `node tools/mcp/try.mjs 610`, and the one-line `kiro-cli chat --v3 --agent page-maker ...` command. One sentence follows: the whole screen is 960 characters (40 x 24), so the agent reads the same picture a person sees, character for character, and a test pins every cell.
- The claim is true and tested: 40 x 24 = 960, and a test compares every cell of a rendered page with the MCP tool's output (`test/mcp.test.js` pins the characters; `test/try.test.js` pins `try.mjs` to the tool). The README states what `try.mjs` needs: Node 21 or newer, no install, no network without `--fetch`.
- The README "Project layout", the tools table, the hooks section (the new file the hooks write, and what page 920 shows), the pages table and `docs/kiro-sessions/README.md` mention `try.mjs`, `data/build-status.json` and page 920.

**REQ-220** - Wording claims no more than the repository shows  
As a judge, I want every sentence to survive checking.

- No README, `docs/` (except `docs/kiro-sessions/transcripts/`, which stays byte for byte), steering, agent or spec text calls this the only such screen or the first of its kind. The sweep found none in README, `docs/` and steering; a test now scans for the pattern so a later edit cannot add one.
- "The agent sees the screen" becomes "the agent reads the rendered 40 x 24 grid as text" in `page-maker.json`, the header of `tools/mcp/teletext-screen.mjs`, the page-from-api spec and the README. What the agent cannot read is said once, in the README where the MCP server is described: browser-only effects (the CRT overlay, the bezel, font rendering, and anything clipped outside the grid). Other files point to that sentence and do not repeat it.
- No timing in README, `docs/` or steering lacks its conditions. A timing that has no recorded measurement is removed. Intervals that are design values (the 3 s refresh, the 20 s rotation) are not measurements and stay.
- No text claims token, cost or energy savings. The page-from-api design sentence on the size of the colour map no longer says what "24 rows cost".
- A test scans these files for the patterns: `only such`, `the first ... of its kind`, `agent sees the screen` / `SEE the screen`, an unqualified `<n> ms` outside the spec and design records of REQ values, and the words `token savings`, `cost saving`, `energy`, `cheaper`.

**REQ-221** - Counts and records stay equal  
As a judge, I want the numbers to agree.

- After this round there are 197 requirements in total (79 in `authentic-display`, REQ-130 to REQ-152 and REQ-166 to REQ-221) and 185 tasks (79 in `authentic-display`, T-95 to T-113 and T-126 to T-185). Every task of the round is ticked, states a result and cites requirements that exist; every new requirement is cited by a task. There are 14 pages and 12 of 16 index slots are used.
- The README intro, the README Facts table, the pinned totals in the tests, `product.md` and `structure.md` equal the output of `node tools/count-facts.mjs`.
- The result recorded in T-185 is the real run, not an estimate. If the validator or any test fails, T-185 says so.

## Header clock and transcripts 12 to 17 (2026-12-03)

A short amendment before the final freeze. One new requirement (REQ-222). REQ-197 and REQ-198 are amended in place for the transcripts of sessions 12 to 17; they need no new id. New ids continue after REQ-221 and T-185.

**REQ-222** - The header shows the current date and time from the first frame of every render  
As a viewer, I want the header clock to be right the moment a page appears, not about a second later.

- Cause, found in the code: every `pages/*.json` file carries the fixed text `01Dec 00:00:00` in row 0, as the source text of the header. `renderPage` rebuilds the whole grid from that text on every page change. `startClock` patches columns 26 to 39 of row 0 only when the second of the clock changes (`lastSecond`), so the placeholder stays on screen from the render until the next second boundary, about a second at most and longer when an animation frame is late.
- Fix: `renderPage` (the one function every page goes through) writes the current local date and time into columns 26 to 39 of row 0 (`DDMon HH:MM:SS`, white on black, the same text and colours the clock tick writes) before it builds the cells, so the first frame is already right. It does so only when those 14 columns have the shape of a clock segment (`DDMon HH:MM:SS`), so a row 0 that is not a header is left alone. The page files keep the placeholder as their source text.
- It holds for every route to the grid: the loading page, the error and not-found pages, every page and every sub-page of a page with sub-pages, pages 110, 900, 910 and 920, pages 777 and 778 (static and bulletin), the kiosk rotation, a REVEAL redraw, a HOLD redraw and the snapshot marker redraw. No call site has to remember to do it.
- `renderPage` takes an optional third argument, the time to show, so tests do not depend on the wall clock. The default is the time of the call.
- The clock tick (`startClock`) is unchanged and keeps the seconds running. The grid is always 40 x 24; the stamp replaces 14 cells and adds none.
- The `teletext-screen` MCP tool `render_page` keeps the fixed placeholder clock `01Dec 00:00:00` in row 0, on purpose: its output must be the same on every call so that a test can pin every cell. The tool description and the README say so.
- Tests (`test/header-clock.test.js`), written first and seen failing: every page file, drawn through `renderPage` with a fake DOM and an injected time, shows that time in row 0 and no `00:00:00`; the loading, error and not-found pages do too; a page with sub-pages shows it on each sub-page; the stamp keeps 40 cells and changes nothing outside columns 26 to 39 of row 0; a row 0 that is not a header is not touched; the MCP description and the README state the fixed placeholder.

**Amendment to REQ-197** (2026-12-03) - Transcripts of sessions 12 to 17 are added  

- `docs/kiro-sessions/transcripts/` now also holds the prompts and raw output of sessions 12 to 17 (the same naming: `NN_name.md`, `NN_name.log`, and `17_tryit-default.timed.jsonl`, which carries elapsed seconds and wall-clock time per line and keeps its CRLF line endings under the existing `*.jsonl -text` rule).
- "Byte for byte" now has one stated exception. The prompt of session 12 names the temporary folder the earlier transcripts were read from, with a path that contains the user name of the machine. That path is shortened to `<temp>/transcripts` in the copy, and the index says so. The same read found no other personal name, e-mail address or token in sessions 12 to 17. The public GitHub handle that is already in the repository URL and the README badge appears in the output of sessions 12 and 13 and was left.

**Amendment to REQ-198** (2026-12-03) - The index says exactly which sessions are not recorded  

- The index table has a row for each of the sessions 12 to 17 (agent, purpose, outcome).
- The index states which sessions are not in the folder: the first seven sessions of 2026-12-01, and session 18 (the session that added sessions 12 to 17 and fixed the header clock), which is not recorded until a later commit adds it. No sentence in the repository says that every prompt and every output is recorded.


---

# Round 5 (2026-12-03): package and audit

Two Kiro features this repo had not used. Both were checked against the Kiro documentation first (kiro.dev/docs/powers, /docs/powers/create, /docs/custom-agents/subagents, read on 2026-12-03) and against `kiro-cli --help` on this machine (kiro-cli 3.8.1). New ids continue after REQ-222 and T-188.

What the documentation says, and what this machine offers:

- **Powers** follow the Agent Plugins format: a directory with a required `plugin.json` (`$schema`, `name` in kebab-case, `version`, `description`, `author.name`, `keywords`), optional `skills/<name>/SKILL.md`, an optional `mcp.json` (`mcpServers`, `type: "stdio"`) and the Kiro-only `dev.kiro/INSTRUCTIONS.md` and `dev.kiro/steering/*.md`. `kiro-cli powers install <NAME_OR_PATH>` installs from a catalogue name or a local path; `kiro-cli powers uninstall <name>` removes it. `kiro-cli powers` has no `list` command.
- **Sub-agents** run in parallel with their own context. An agent can start them only when it has the `subagent` tool (CLI V3: `invoke_sub_agent`). The session that did this round was given read, write, shell and resource-loading tools and no sub-agent tool, so the audit could not be run in parallel and was run one spec after another (REQ-226).

**REQ-223** - The Teletext Live Power has the documented layout  
As someone with my own Kiro, I want to install one Power that teaches my agent how to add a Teletext Live page.

- `powers/teletext-page-author/plugin.json` has `$schema` `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`, `name` `teletext-page-author` (kebab-case), a semantic `version`, a `description`, `author.name`, a non-empty `keywords` array, `license` `MIT` and `repository` equal to the `origin` of this repo.
- The Power has `skills/add-teletext-page/SKILL.md`, `mcp.json`, `dev.kiro/INSTRUCTIONS.md` and `dev.kiro/steering/` with the three steering files.
- `dev.kiro/INSTRUCTIONS.md` is short, says that the Power works inside a clone of Teletext Live (the MCP server is `tools/mcp/teletext-screen.mjs` of that clone), and points to the skill.
- `powers/` is listed in `structure.md` as a source directory, so the "repo root contains only" rule stays true.

**REQ-224** - The Power does not fork the source of truth  
As the maintainer, I want one place to change a rule.

- `powers/teletext-page-author/skills/add-teletext-page/SKILL.md` and the three files in `dev.kiro/steering/` are byte-for-byte copies of `.kiro/skills/add-teletext-page/SKILL.md` and `.kiro/steering/product.md`, `structure.md` and `tech.md` (a link would not survive `git clone` on Windows). A test compares them and names the file that differs.
- The `teletext-screen` entry of `powers/teletext-page-author/mcp.json` has the same `command` and `args` as the entry in `.kiro/settings/mcp.json`, `type` `stdio`, and no secrets and no API key.
- No other file of the Power carries rules: `INSTRUCTIONS.md` only points to the skill and the steering.

**REQ-225** - Installing the Power is documented and its result is recorded as it happened  
As a reader, I want the real command and the real output, not a described one.

- The README has a short section "Use it in your own Kiro" with `kiro-cli powers install <path to powers/teletext-page-author>` and the uninstall command, and says that the MCP server runs from a clone of this repo.
- The output of the install command that was run on this machine is in `docs/kiro-sessions/LOG.md`. A step that needs the marketplace or the IDE (Powers panel, Add Custom Power) and that could not be run is named there as a manual step, not claimed.

**REQ-226** - Four spec audits, one report  
As a judge, I want to see what was checked in each spec and what was changed.

- Each spec is audited for three things: every ticked task has evidence in code or tests, every REQ id is cited by a task, no task cites an undefined REQ id.
- `docs/kiro-sessions/AUDIT-2026-12-03.md` has one section per spec (what was checked, findings, what was fixed), a summary, and a line that says whether the four audits ran as parallel sub-agents or one after another, and why.
- The fixes are records only (spec text). No behaviour changes.

**REQ-227** - Task citations stay honest  
As a reader, I want every requirement to lead to a task.

- A test over all four specs fails when a requirement is cited by no task, when a task cites no REQ id on its first line, or when a task cites an id that no `requirements.md` defines. Ranges (`REQ-214 to REQ-221`) are expanded.
- T-18 cites REQ-032, T-29 cites REQ-040 to REQ-046 and T-30 cites the ids that existed when it was written; the words they cited before are gone.

**REQ-228** - What really ran is recorded  
As a judge, I want an honest statement per feature.

- `docs/kiro-sessions/LOG.md` has one entry for this round in the five-line form: date, prompt, API (`none`), files, tests. It says which part ran for real (the install command, the audit) and which did not (sub-agents), and why.
- The README does not claim parallel sub-agents.


---

# Trial round (2026-12-03): notes from the screen and housekeeping

Small fixes from the real screen (an office at the Daejeon Noeun market, South Korea) and the records that go with them. Three new requirements (REQ-249 to REQ-251). REQ-197 and REQ-198 are amended in place for the transcripts of sessions 18 to 23; they need no new id. New ids continue after REQ-248 and T-216.

Findings, each read in the repository before this section was written:

- `pages/300.json` is titled `EARTHQUAKES` and its double-height row reads `EARTHQUAKES M4.5+ LAST 24H`. The data is the USGS world feed `4.5_day.geojson`. On a noticeboard in Korea, with Korean place names around it, a person read the page as local news and asked why an earthquake of that size had not been on the television. Nothing on the page, in the index or in the kiosk countdown (`next: 300 EARTHQUAKES in 12 s`, which reads the page title) says "world".
- `engine/main.js` turns fullscreen on with the `f` key (`requestFullscreen()`, kiosk mode only). Browsers allow that call only inside a user gesture, so after a reload (F5, or the page reloading itself) the page is no longer fullscreen. That is a browser rule and cannot be changed from the page. The browser's own fullscreen (F11 on Windows and Linux, Ctrl+Cmd+F on macOS) is a window state, not a page request, and survives reloads. No page and no README text said so.
- There is no help text for the operator in kiosk mode: the caption strip is written for passers-by (`engine/caption.js`) and says what the screen shows, not how to run it. This round therefore does not change the caption or `?caption=`.
- The README section "What a person at the screen found" in `docs/kiro-sessions/README.md` has two entries. The issues the person at the screen raised during the trial are not all in one place, and the request that produced pages 620 and 621 is not in it.

**REQ-249** - Page 300 and the index say plainly that the earthquakes are the world's  
As a person reading the board far from the quake, I want the page to say that it lists the whole world, so that I do not take it for local news.

- `pages/300.json` has `"title": "WORLD EARTHQUAKES"`, so the kiosk countdown reads `next: 300 WORLD EARTHQUAKES in <S> s`. The double-height row 1 reads `WORLD EARTHQUAKES M4.5+ 24H`. Row 2 says `{{count}} events worldwide, M4.5+` (the placeholder is replaced by the count when the page is drawn; the template row is 40 cells). Every row stays 40 cells and the page stays 24 rows. Nothing else on the page changes (the fragment, the credit, the sub-pages and the data are as before).
- `pages/100.json` lists the page as `300 World quakes` (the same 15 cells as before, so slot 4 does not move and no other slot changes). The fallback index text in `engine/main.js` says the same.
- The README page table says "World earthquakes M4.5+, last 24 h". The README introduction and the page-300 wording rule of REQ-206 keep "M4.5 and above" and still do not claim that every earthquake is listed.
- Tests: `test/trial-round.test.js`, written first and seen failing. The old pin in `test/records-round.test.js` (REQ-206) is changed to the new title.

**REQ-250** - A long-running display is told to use the browser's own fullscreen  
As the owner of a screen that runs for days, I want to know how to keep it fullscreen across reloads.

- The reason is stated as a browser rule: `requestFullscreen()` needs a user gesture, so the `f` key works once per page load and is lost on reload. The better way: the browser's own fullscreen, F11 on Windows and Linux, Ctrl+Cmd+F on macOS, which survives reloads. The `f` key stays as it is.
- Page 101 says so in its own block (heading and two lines, 40 cells per row, 24 rows). To make room, the older blocks lose their blank continuation lines and keep their facts: the keys `h` and `r`, F1-F4, `#NNN`, `?kiosk=1`, the log reset hint and the REVEAL hint of REQ-083 stay. Page 101 names no `F5` and no `F6` (REQ-167).
- Page 110 has room for one line and carries one: `Fullscreen: F11, Mac Ctrl+Cmd+F` (text rows of at most 38 characters, REQ-209). Its other lines, the address, the mosaic motif and the dead-channel text are unchanged.
- The README kiosk section says it, with the reason, next to the sentence about the `f` key. The caption strip is not changed: it is for passers-by, and the kiosk has no operator help text (see the findings).
- Tests: `test/trial-round.test.js`.

**REQ-251** - The trial notes are in one file and say what they are  
As a judge, I want the issues that people at the real screen found, what changed because of each, and how much weight the record can carry.

- `docs/TRIAL.md` states first, in plain words, that this is one screen in one office in Daejeon over 3 to 4 December 2026, as told by the author, and not a deployment, a user study or a measurement.
- It lists, each with what was found, what was changed and the requirement ids: F5 mapped to HOLD (REQ-166 to REQ-167, Round 2); the machine timestamp `2026-12-03T08:26:38Z` read as "date to time" (REQ-247); the world earthquakes read as local (REQ-249); fullscreen lost on reload (REQ-250); and the request "put my market's auction prices on it" that produced pages 620 and 621 (REQ-229 to REQ-242, with REQ-243 to REQ-248 for what the first real run showed).
- It carries one reaction, quoted as the author reported it: a friend who saw the screen in the office said it felt warm and old-fashioned, "not like something an AI made, more like a game from childhood". The file says it is one remark, second-hand, from one person, and not a survey.
- It has no measured figure (hours run, page turns, fetches). Those are on page 910 of the screen itself, and the file says they are not in it. No placeholder line stands in for them.
- Every requirement id it cites is defined in a `requirements.md`. `docs/kiro-sessions/README.md` (the section "What a person at the screen found") points to it. The claim of the file is not repeated as a promise elsewhere.

**Amendment to REQ-197** (2026-12-03) - Transcripts of sessions 18 to 23 are added  

- `docs/kiro-sessions/transcripts/` now also holds the prompts and output of sessions 18 to 23: `18_clock-transcripts`, `19_hook-matcher`, `20_ide-record` (each `.md` and `.log`), and `21_power-subagents`, `22_auction`, `23_auction-fix` (each `.md` and `.timed.jsonl`; the three `.timed.jsonl` files keep their CRLF line endings under the existing `*.jsonl -text` rule).
- The author shortened the machine's home and temporary paths to `<home>` and `<temp>` before the files were handed over. The copies are the files as handed over (SHA-256 compared with the source files). Every file was read for personal names, e-mail addresses, home-directory paths and tokens before copying: none was found. The public GitHub handle that is already in the README badge appears in the output of session 18 and was left. Some files received show `?` or the replacement character where a non-ASCII character (Korean item names, an arrow, a dot) was damaged on its way through a Windows console; they were not repaired.

**Amendment to REQ-198** (2026-12-03) - The index states exactly what is not recorded  

- The index table has a row for each of the sessions 18 to 23 (agent, purpose, outcome).
- It states which sessions are not in the folder: the first seven sessions of 2026-12-01, and session 24 (the session that added sessions 18 to 23 and made the changes of this round), which is not recorded until a later commit adds it. The folder holds sessions 01 to 23 and no others. No sentence in the repository says that every prompt and every output is recorded.

**Count lines.** After this round there are 227 requirements in total (89 in `authentic-display`) and 222 tasks (96 in `authentic-display`: T-95 to T-113, T-126 to T-196 and T-217 to T-222). There are 16 pages and 14 of 16 index slots are used (no page is added). Every task of the round is ticked, states a result and cites requirements that exist; every new requirement is cited by a task. The README intro, the README Facts table, the pinned totals in the tests, `product.md` and `structure.md` equal the output of `node tools/count-facts.mjs`.

# Consistency round 2 (2026-12-03): record and wording problems from a fifth outside review

Six findings from a person who cloned the repository. Every requirement below is checked by `test/consistency-round2.test.js` (plus the amended tests named in the tasks). Tests were written first and seen failing where a test can fail (REQ-257 only pins numbers that were already right).

**REQ-252** - The session log says who built what, and on which day

- No `- Date:` line of `docs/kiro-sessions/LOG.md` is later than the date of the newest commit (`git log -1`) or later than the newest date in the transcripts index. The last entry said 2026-12-04 and was written on 2026-12-03; it is corrected, and so are the "2026-12-04" marks of the Rules round 3 amendment in the specs, the task results and the README, which were written the same day. The only "2026-12-04" left in README, docs and specs is the submission deadline (2026-12-04 14:00 PT).
- The entry for pages 620 and 621 no longer says "Built by hand". It says that the `teletext-dev` agent built them in session 22 from a prompt written by a person, and that the `page-maker` agent was not used because its rules did not yet cover a keyed source. The entry for the first amendment (session 23) says the same about the agent; `docs/kiro-sessions/README.md` no longer says "built by hand" about these pages.

**REQ-253** - Page 920 cannot be read as contradicting itself

- The state line is the latest result of each check. The session line is the number of checks of this session and how many of them failed at some point: ` Session: <n> checks, <m> failed earlier` (a failure that was fixed afterwards still counts). The word "failing" is not used on the session line.
- The strip legend reads `Last 24 checks`. It now needs 16 columns, so the 24 blocks start at column 16 and end at column 39; the `now` label is dropped (the newest block is the rightmost one).

**REQ-254** - The 60-second box compares like with like

- `render_page` formats the fetch time of its picture with `formatLocalTime()` of `engine/local-time.js`, the formatter the site uses (one function, imported, not copied). An ISO time becomes `03Dec 17:26 +09:00`. The tool has no browser zone, so it uses the offset `+00:00` unless the call passes the option `tz` (`+hh:mm` or `-hh:mm`, or `Z`); `tools/mcp/try.mjs` passes it with `--tz <offset>`. The browser default (the viewer's zone) is unchanged: `formatLocalTime(value)` without an offset behaves as before.
- The README box runs `node tools/mcp/try.mjs 610 --fetch` and says: rows 1 to 23 are the grid the browser draws from the same live source; row 0 is a fixed placeholder clock in the tool; values move when the source updates and the two fetches are seconds apart; the Fetched row is in UTC unless `--tz` is given; the default run (no `--fetch`) draws the bundled snapshot and is not meant for comparing with the live page.

**REQ-255** - The licence table quotes what could be read

- The three entries that said "Not verified" (USGS, Where The ISS At, the Korea Public Data Portal) were checked on the providers' own pages on 2026-12-03. Where a rule could be read it is quoted with its URL; where it could not, "Not verified" stays and says which pages were tried. Nothing is inferred.

**REQ-256** - After the submission deadline only the data file may change

- The README has a section "After the submission deadline": the code is frozen at the tag `kiroween-2026-submission` (not created by this round); the only later commits are the bot's refresh of `data/auction/latest.json`, no code and no pages, each with the message `Auction prices: settled day update (bot)`.
- `.github/workflows/auction.yml` has a step before the commit step that runs `git status --porcelain` and fails (exit 1, nothing committed) when anything other than `data/auction/latest.json` changed. The commit step adds that one file only, with that one message.

**REQ-257** - Property-test counts in the docs equal the test files

- A sentence that gives a number of generated cases matches the loop in the test it describes: 500 in `test/properties.test.js` (page definitions, bitmaps, positions) and 1 000 in `test/grid-invariant.js`. At the time of this round every such sentence already matched; the test keeps it so.

**Count lines.** After this round there are 233 requirements in total (95 in `authentic-display`) and 230 tasks (104 in `authentic-display`: T-95 to T-113, T-126 to T-196 and T-217 to T-230).
