# Design - The Lost Broadcast

---

## Architecture overview

```
engine/lost.js        pure game state (no DOM, no imports)
engine/lost-view.js   page builders + controller for pages 777 / 778 and the page-100 line
engine/renderer.js    + applyFragment(), setRenderHook(), data-reveal-active on revealed cells
engine/navigator.js   + setDigitCapture()
engine/timers.js      + releaseTimer()
engine/main.js        wires game, view, render hook, aria-live announcements
pages/777.json        view: "lost"  (static fallback skeleton)
pages/778.json        view: "lost"  (reset page)
pages/200|300|400|500.json   + "fragment" object
pages/100.json        + "lostLine" row index
tools/validate-pages.mjs     + cross-check against engine/lost.js
```

Layering follows `structure.md`: `lost.js` has no imports; `lost-view.js` imports `lost.js`, `clock.js` (header only); `main.js` imports both and passes the browser pieces (render, announce, timers, source loader) into the view. Source adapters are only imported dynamically by `main.js`.

## State machine

```
            4th fragment collected         correct code            finishRestore()
 LOCKED ───────────────────────► TUNING ───────────────► RESTORING ───────────────► RESTORED
   ▲                                                                                    │
   └────────────────────────────────── reset() (page 778) ◄────────────────────────────┘
```

- LOCKED/TUNING are derived from the number of collected fragments, so they need no extra storage.
- RESTORING is a memory-only flag. If the visitor reloads mid-sequence they are back in TUNING and must retype the code; leaving page 777 mid-sequence calls `finishRestore()`, so a navigation never loses a solved game.
- RESTORED is `restoredAt` (ISO string). It is persisted only if all four fragments are present.

### Module API (`engine/lost.js`)

| Export | Purpose |
|--------|---------|
| `FRAGMENTS`, `CODE`, `fragmentText()`, `fragmentForPage()` | The only definition of the code (REQ-070) |
| `createLostGame({storage, now})` | `getState`, `collect(page, revealActive)`, `progress`, `submitCode`, `finishRestore`, `getRestoredAt`, `reset` |
| `createSafeStorage(provider)` | localStorage wrapper with in-memory fallback (REQ-077) |
| `serialise`, `deserialise`, `STORAGE_KEY` | Storage format `ttl.lost.v1` (REQ-076) |
| `staticRowText`, `staticRowCells`, `restoreFrameRows`, `NOISE_BLOCKS` | Static generator (REQ-078) |
| `loadBulletinSources`, `composeBulletin` | Bulletin data (REQ-079, REQ-080) |

### Storage format

```json
{ "v": 1, "collected": [200, 400], "restoredAt": null }
```

`deserialise()` drops unknown pages, duplicates and a `restoredAt` that is not backed by four fragments, and returns empty progress for anything unparseable.

## Fragments

Each fragment is a page-level field, not a row, so the live data rows stay untouched:

```jsonc
"fragment": { "index": 2, "row": 3, "col": 25, "text": "FRAGMENT 2/4: n" }
```

`resolveBindings()` calls `applyFragment(rows, page.fragment)` after the rows are resolved. The affected cells become `{ ch, fg: 'magenta', bg: 'black', conceal: true }`. The renderer already blanks concealed cells unless REVEAL is on. Because every path (cache pre-render, fresh data, sub-pages, ISS map refresh) goes through `resolveBindings`, the fragment appears on all of them.

Placement rules, enforced by the validator: row 1..22, fits within 40 columns, the target row is a static string with no `{{binding}}`, and the covered columns are blank. Page 300 uses its table-header row (static, above the injected data rows) so sub-page rotation never moves it.

Existing defect fixed on the way: revealed cells carried no `data-reveal-active` attribute, so the stylesheet kept them transparent. `renderPage` now sets it when REVEAL is on.

### Collection

`renderer.setRenderHook(fn)` is called at the end of every `renderPage()` with the page object and the REVEAL state. `main.js` installs a hook that calls `game.collect(pageObj.page, revealActive)` when the object has a fragment and belongs to the current page. This covers both orders: REVEAL already on when a page opens, and REVEAL switched on afterwards (the existing reveal-change handler re-renders).

## Page 777 views

`lost-view.js` builds page objects (24 rows, Fastext map) and hands them to `render()`. Modes:

| Mode | Content | Timers |
|------|---------|--------|
| `locked` | Static, red "N O   S I G N A L" bar, `FRAGMENTS n/4`, FOUND/HIDDEN per page, REVEAL hint | static loop, 340 ms |
| `tuning` | Static, "SIGNAL FOUND - TUNING", `CODE [ 5 7 _ _ ]`, hint or flashing NO CARRIER | static loop; NO CARRIER revert 1.5 s |
| `restoring` | 22 rows, sweep line moving down, density falling; "SIGNAL LOCK nn%" | 15 frames × 200 ms = 3 s |
| `restored` | Bulletin page | refresh 300 s |
| `reset` (778) | RESET SIGNAL page | none |

The static panel is drawn by overlaying a 36-column text panel (columns 2–37, black background) on each noise row. Noise colours are blue and cyan only, so the screen stays low contrast.

### Digit capture

`navigator.setDigitCapture(fn)` installs a handler that sees each digit first; returning `true` consumes it. The view installs it in TUNING and clears it on `leave()`. Fastext and HOLD/REVEAL keys are unaffected. Installing or clearing the handler discards partial three-digit page input.

### Timers and navigation

`main.navigateTo()` already calls `cancelAll()`. It now also calls `lostView.leave()`, which bumps a generation counter (stale callbacks return immediately), clears input and capture, and completes a pending restoration. Every timer is registered with `registerTimer`; the callback calls `releaseTimer(id)` first, so the static loop keeps at most one id registered.

### Reduced motion

`reducedMotion()` is `matchMedia('(prefers-reduced-motion: reduce)').matches`. LOCKED/TUNING draw one still frame (digit entry redraws the same noise), and a correct code jumps directly to RESTORED.

### Last bulletin

`loadBulletinSources({fetchSource, readCache, writeCache})` runs the four adapters in parallel. For each: success → `writeCache`; failure → `readCache` (marked `_cached`); otherwise `null`. `composeBulletin()` parses the adapters' existing bindings:

| Line | Source bindings |
|------|-----------------|
| Warmest/coldest | `<City>_temp` (parse integer; ignore unparsable) |
| Strongest quake | `__rows__` JSON; largest `M<mag>`; depth stripped |
| USD→EUR, USD→KRW | `EUR_USD`, `KRW_USD` (both are "1 USD = x") |
| ISS | `lat`, `lon` |

A line that cannot be built becomes `<Source>: no signal`. `fetchTime` is the newest adapter fetch time.

### Restored page layout

```
row 0   header (P777, clock)
row 1   SIGNAL RESTORED (double-height)
row 2   blank
row 3   Restored by you: YYYY-MM-DD HH:MM (local)
row 4-5 LAST BULLETIN, rule
row 6-17 WEATHER / STRONGEST QUAKE / CURRENCY / ISS POSITION (label + value + blank)
row 18  rule
row 19-20 source URLs
row 21  Fetched: <timestamp>
row 22  GREEN 778 = reset signal
row 23  Fastext bar (RED 100, GRE 778, CYA 200)
```

### Page 100 and meta page

`pages/100.json` has `"lostLine": 12`. After loading the page, `main.js` replaces that row with `indexLostRow(state)`. Page 900 shows `window._ttLastPageDef`, so for 777/778 it shows the JSON skeleton; this keeps page 900 working with no special case.

## Accessibility

- `#tt-live` (`role="status"`, `aria-live="polite"`, visually hidden via `.tt-sr-only`) receives announcements for: entering 777 in each state, fragment collected, digits entered, wrong code, restoration start, bulletin text, reset.
- FOUND/HIDDEN, NO SIGNAL and NO CARRIER are text, not colour.
- Flash is only the existing cell flash (1 s step animation). Static changes about 3 times per second at low contrast, and stops entirely under reduced motion.

## Test strategy (`test/lost.test.js`)

| Area | Cases |
|------|-------|
| Single source of truth | CODE derives from FRAGMENTS; page JSON agrees; validator passes; validator checks all fields |
| State machine | LOCKED→TUNING→RESTORING→RESTORED; reset; no collection after solve |
| Collection | Only with REVEAL; duplicates; non-fragment pages |
| Persistence | Round-trip with fake storage; RESTORING not stored; garbage and tampering rejected |
| Storage fallback | Throwing provider, undefined provider, throwing writes |
| Code | wrong / invalid / not-tuning / right |
| Static | 40-char rows for many rngs and densities; dim palette; restore frames; 24 × 40 page objects |
| Bulletin | Composition; one failing source; cache fallback in loader; restored page content |
| View | Locked content; NO CARRIER; leave resets input; reduced-motion restore; 3 s sequence; 778 reset |
| Timers | Registered, released, cancelled on navigation; stale token stops |
| Wiring | Live region present, no inline script, `lost.js` has no DOM or imports |
