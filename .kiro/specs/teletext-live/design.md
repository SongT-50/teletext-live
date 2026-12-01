# Design — Teletext Live

---

## Architecture overview

```
index.html
  └── engine/main.js          (ES module entry point)
        ├── engine/clock.js         ticks the header every second
        ├── engine/navigator.js     owns navigation FSM + HOLD/REVEAL state
        ├── engine/renderer.js      page JSON → DOM grid
        │     └── engine/cache.js       localStorage helpers
        └── sources/<name>.js       fetched lazily via dynamic import()
              (called by renderer when page declares a source)

pages/<NNN>.json              declarative page definitions (data only)
```

All modules are plain ES modules. No build step. Dynamic `import()` loads source adapters on demand so unused adapters never execute.

---

## Page file schema

A page file is a JSON object. Every field except `page`, `title`, and `rows` is optional.

```jsonc
{
  // ── Identity ────────────────────────────────────────────────────
  "page": 300,                  // integer 100–999 (required)
  "title": "EARTHQUAKES",       // ≤ 20 chars; used in index page (required)

  // ── Data binding ────────────────────────────────────────────────
  "source": "earthquakes",      // matches sources/<name>.js (omit for static pages)
  "refreshSeconds": 300,        // auto-refresh interval; 0 = no auto-refresh (default: 0)

  // ── Sub-pages ────────────────────────────────────────────────────
  "subPageRotateSeconds": 10,   // seconds between sub-page advances (default: 10)

  // ── Fastext links ────────────────────────────────────────────────
  "fastext": {
    "red":    100,              // page number or null
    "green":  200,
    "yellow": 400,
    "cyan":   500
  },

  // ── Rows ─────────────────────────────────────────────────────────
  // Exactly 24 entries. Each entry is one row object (see below).
  "rows": [ /* 24 row objects */ ]
}
```

### Row object

```jsonc
{
  "fg": "white",          // foreground colour name (default: "white")
  "bg": "black",          // background colour name (default: "black")
  "doubleHeight": false,  // boolean; row renders at 2× vertical scale (default: false)
  "cells": "TEXT HERE"    // string OR cell array OR data-binding template (see below)
}
```

`cells` accepts three forms:

1. **Plain string** — rendered verbatim; padded/truncated to 40 columns. All cells share row-level `fg`/`bg`.

2. **Cell array** — array of cell objects for per-character styling:
   ```jsonc
   [
     { "ch": "W", "fg": "cyan",  "bg": "black" },
     { "ch": "X", "fg": "white", "bg": "blue",  "flash": true },
     { "ch": " ", "conceal": true }
   ]
   ```
   Array length must be exactly 40 (schema validator enforces this). Missing `fg`/`bg` inherit from the row.

3. **Data-binding template** — string containing `{{binding}}` placeholders, resolved by the source adapter after fetch. Placeholders may also carry format hints: `{{value|°C}}`.

### Sub-pages

When `source` data produces more rows than fit in 22 usable rows (rows 1–22; row 0 is the header, row 23 is the Fastext bar), the engine splits content into sub-pages automatically. Sub-pages share the same `page` number. The page JSON may also declare static sub-pages explicitly as an array under `"subPages"`.

### Full example — page 400 (currency, static skeleton)

```json
{
  "page": 400,
  "title": "CURRENCY RATES",
  "source": "currency",
  "refreshSeconds": 600,
  "fastext": {
    "red":    100,
    "green":  200,
    "yellow": 300,
    "cyan":   500
  },
  "rows": [
    { "fg": "white",  "bg": "black",  "cells": "P400  TELETEXT LIVE  400 {{header}}" },
    { "fg": "cyan",   "bg": "black",  "doubleHeight": true, "cells": "   CURRENCY RATES             " },
    { "fg": "white",  "bg": "black",  "cells": "                                        " },
    { "fg": "yellow", "bg": "black",  "cells": "   Rates vs USD          vs EUR          " },
    { "fg": "white",  "bg": "black",  "cells": "   ──────────────────────────────────── " },
    { "fg": "cyan",   "bg": "black",  "cells": "   GBP  {{GBP_USD|.4f}}       {{GBP_EUR|.4f}}    " },
    { "fg": "cyan",   "bg": "black",  "cells": "   EUR  {{EUR_USD|.4f}}       ──────            " },
    { "fg": "cyan",   "bg": "black",  "cells": "   JPY  {{JPY_USD|.4f}}       {{JPY_EUR|.4f}}    " },
    { "fg": "cyan",   "bg": "black",  "cells": "   KRW  {{KRW_USD|.4f}}       {{KRW_EUR|.4f}}    " },
    { "fg": "cyan",   "bg": "black",  "cells": "   CNY  {{CNY_USD|.4f}}       {{CNY_EUR|.4f}}    " },
    { "fg": "cyan",   "bg": "black",  "cells": "   CAD  {{CAD_USD|.4f}}       {{CAD_EUR|.4f}}    " },
    { "fg": "cyan",   "bg": "black",  "cells": "   AUD  {{AUD_USD|.4f}}       {{AUD_EUR|.4f}}    " },
    { "fg": "cyan",   "bg": "black",  "cells": "   CHF  {{CHF_USD|.4f}}       {{CHF_EUR|.4f}}    " },
    { "fg": "cyan",   "bg": "black",  "cells": "   INR  {{INR_USD|.4f}}       {{INR_EUR|.4f}}    " },
    { "fg": "cyan",   "bg": "black",  "cells": "   BRL  {{BRL_USD|.4f}}       {{BRL_EUR|.4f}}    " },
    { "fg": "white",  "bg": "black",  "cells": "                                        " },
    { "fg": "white",  "bg": "black",  "cells": "                                        " },
    { "fg": "white",  "bg": "black",  "cells": "                                        " },
    { "fg": "white",  "bg": "black",  "cells": "                                        " },
    { "fg": "white",  "bg": "black",  "cells": "                                        " },
    { "fg": "green",  "bg": "black",  "cells": "   Source: api.frankfurter.app          " },
    { "fg": "white",  "bg": "black",  "cells": "   Fetched: {{fetchTime}}               " },
    { "fg": "white",  "bg": "black",  "cells": "                                        " },
    { "fg": "black",  "bg": "red",    "cells": " 100 INDEX  ", "fastext": true }
  ]
}
```

Row 23 is the Fastext bar; `"fastext": true` flags it as engine-managed (renderer fills it from the `fastext` object).

---

## Data-source adapter interface

Every file in `/sources/` is an ES module that exports exactly one async function:

```js
/**
 * Fetch live data for this source.
 *
 * @returns {Promise<SourceResult>}
 */
export async function fetch() { … }

/**
 * @typedef {Object} SourceResult
 * @property {Record<string, string>} bindings
 *   Flat map of placeholder name → resolved string value.
 *   Every value must already be formatted for display (padded, truncated, units appended).
 *   Dynamic pages that produce variable-length content return a special key:
 *   "__rows__" → JSON-stringified array of row objects to splice into the page.
 * @property {string} fetchTime   ISO 8601 timestamp (seconds precision), e.g. "2026-10-31T21:00:00Z"
 * @property {string} sourceUrl   The URL that was fetched (for display on the page).
 */
```

The adapter must never throw. On network or parse errors it returns:

```js
{ bindings: {}, fetchTime: null, sourceUrl: "…", error: "Human-readable message" }
```

The engine checks for `result.error`, falls back to cache (via `cache.js`), or renders the error state.

---

## Rendering pipeline

```
1. navigator.js resolves the target page number
2. main.js fetches /pages/<NNN>.json
3. If page has "source":
     a. cache.js checks localStorage for a fresh entry
     b. dynamic import("../sources/<name>.js") → adapter.fetch()
     c. On success: cache.js writes result; bindings applied to row templates
     d. On error: cache.js reads last entry; if none, engine synthesises error rows
4. renderer.js receives a fully-resolved page object (24 row objects, all strings)
5. renderer.js enforces 40-column invariant: pad spaces / truncate
6. renderer.js writes <span class="tt-cell"> elements into the 24-row grid
7. clock.js patches row 0 time fields in place every second
8. navigator.js patches row 0 page counter during digit entry animation
```

Rows are never re-created from scratch on a clock tick or sub-page hold — only the specific cells that changed are updated. This keeps repaint cost low.

---

## Error and caching strategy

| Scenario | Behaviour |
|---|---|
| Fetch succeeds | Write to `localStorage` under `tt_cache_<source>`, render live data |
| Fetch fails, cache exists (any age) | Render cache, show amber "CACHED DD MON HH:MM" indicator on a dedicated row |
| Fetch fails, no cache | Render 3-row white-on-red error block; remaining rows show service name and last-known fetch time as "──" |
| `localStorage` unavailable | Continue without caching; treat every load as cache-miss |
| Page JSON 404 | Trigger "Page not found" header animation (REQ-010); stay on current page |
| Page JSON schema invalid | Render "PAGE FORMAT ERROR" state in place of the page |
| Source module 404 | Render data-error state without uncaught exception |

Cache entries have no expiry. The engine always attempts a live fetch first; cache is the fallback, not the primary. The only timestamp shown to the user is the cache write time, never the current clock time, so staleness is always visible.

---

## Test strategy

### Property-based: 40 × 24 invariant (`test/grid-invariant.js`)

Generate arbitrary page objects with:
- Rows with string `cells` of random length (0–80 chars)
- Rows with cell arrays of random length (0–60 elements)
- Rows with data-binding templates containing placeholders

After calling `renderer.resolveBindings()` and `renderer.enforceGrid()` on each generated page, assert:
- `page.rows.length === 24`
- `page.rows.every(row => row.cells.length === 40)` (after resolution, cells is always a 40-element array)

Run with Node's built-in test runner:
```
node --test test/grid-invariant.js
```
No external dependencies. The generator is a small hand-rolled property-based harness (~50 lines) that produces 1 000 random inputs per run.

### Unit tests: renderer (`test/renderer.test.js`)

| Test | Input | Expected |
|---|---|---|
| Short string padding | `"HI"`, row fg=cyan | 40 cells; cells 2–39 are `{ ch: " ", fg: "cyan" }` |
| Long string truncation | 45-char string | 40 cells; no cell beyond index 39 |
| Unknown colour fallback | `fg: "purple"` | cell rendered white on black; console.warn called |
| Cell array exact length | 40-element array | renders as-is |
| Cell array short | 38-element array | padded to 40 |
| Cell array long | 42-element array | truncated to 40 |
| `conceal: true`, reveal off | concealed cell | rendered as space |
| `conceal: true`, reveal on | concealed cell | rendered with actual `ch` |
| `doubleHeight: true` | row object | row element has `data-double-height="true"` |
| `flash: true` on a cell | cell object | cell span has `data-flash="true"` |

### Unit tests: sources (`test/sources.test.js`)

Each adapter is tested with a mock `fetch` global:

| Adapter | Happy path | Error path |
|---|---|---|
| weather.js | Returns bindings for all city keys | Returns `{ error: "…" }` on network failure |
| earthquakes.js | Returns `__rows__` array; each row ≤ 40 chars | Empty feature list → "No events" binding |
| currency.js | Returns bindings for all 10 currency pairs | Returns `{ error: "…" }` on HTTP 5xx |
| iss.js | Returns lat/lon/altitude/velocity bindings + map row | Returns `{ error: "…" }` on timeout |

### Integration smoke test

A shell script (`test/smoke.sh`) starts a local static server, opens each page URL via `curl`, and checks that the response is a valid HTML document. This catches missing files and 404s before deployment.

### Manual checklist (pre-release)

- Load all 7 pages on Chrome, Firefox, Safari mobile
- Disconnect network; verify cached data shown with CACHED indicator
- Navigate to a non-existent page (e.g. 999); verify "not found" behaviour
- Press HOLD on page 300; verify sub-page freezes
- Press REVEAL on a page with concealed text; verify reveal works
- Resize viewport to 320 px wide; verify no horizontal scroll
