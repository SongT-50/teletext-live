---
name: add-teletext-page
description: Add a page to Teletext Live by hand, either a static page or a live page from one to three keyless public JSON APIs. Use when asked to add, change or fix a page in pages/, a data adapter in sources/, or the index and kiosk list on page 100. Covers the 40 x 24 rule, the page JSON skeleton, the source adapter contract, snapshots and the validation commands.
---

# Add a Teletext Live page

The same rules `page-maker` follows, for any session in this repo. Steering files in `.kiro/steering/` and the spec `.kiro/specs/page-from-api/` are the full source; this file is the short form. Do not commit unless asked.

## Hard rules

- Every page is exactly **24 rows of exactly 40 columns**. The renderer pads short rows and cuts long ones, so a wrong width shows up as cut-off text, not an error. The validator and the property tests catch the rest.
- Eight colours only: `black red green yellow blue magenta cyan white`.
- Plain HTML, CSS and vanilla ES modules. No build step, no package, no backend, no proxy, no API key. Every API call is made in the browser to a keyless endpoint with CORS.
- Never touch the Lost Broadcast: `engine/lost.js`, `engine/lost-view.js`, `pages/777.json`, `pages/778.json`, the `lostLine` row of page 100, and the `fragment` objects of pages 200, 300, 400 and 500.
- Never renumber an existing page.

## A source that needs a key

Never put a key in the browser: not in `index.html`, `engine/`, `sources/`, `pages/`, a fixture, a test or a log. A source that needs a key is pre-fetched: a dev tool in `tools/` reads the key from an environment variable, aggregates the answer to data that is safe to publish, and a scheduled workflow commits it as a static file under `data/<name>/`; the adapter reads only that file (model: `tools/fetch-auction.mjs`, `.github/workflows/auction.yml`, `sources/auction.js`, pages 620 and 621; spec: "Rules round 3" in `.kiro/specs/page-from-api/`). Setting that route up is a person's decision. Without it, stop and say so.

## Page number

Free number from 600 to 799, except 777 and 778, grouped by topic in steps of 10 (a second air-quality page next to 600 is 610). Page 910 is the kiosk log; 900 is the source viewer. Check what exists with `ls pages/` or the `list_pages` tool of the `teletext-screen` MCP server.

## Page JSON skeleton: `pages/NNN.json`

```json
{
  "page": 620,
  "title": "SHORT TITLE",
  "source": "name",
  "credit": [{ "name": "Provider", "url": "https://provider.example.org/" }],
  "refreshSeconds": 300,
  "fastext": { "red": 100, "green": null, "yellow": null, "cyan": null },
  "rows": [
    { "fg": "white", "bg": "black", "cells": "P620  TELETEXT LIVE  620  01Dec 00:00:00" },
    { "fg": "cyan",  "bg": "black", "doubleHeight": true, "cells": "   TITLE                                " },
    { "fg": "white", "bg": "black", "cells": "                                        " },
    { "fg": "green", "bg": "black", "cells": " Value      {{value}}                   " },
    { "fg": "green", "bg": "black", "cells": " Source: host.example/path              " },
    { "fg": "white", "bg": "black", "cells": " Fetched: {{fetchTime}}                 " },
    { "fg": "black", "bg": "black", "cells": "                                        " }
  ]
}
```

The skeleton shows the shape only. A real file has all 24 rows (pad with blank rows of 40 spaces; row 23 is the Fastext bar and is replaced by the engine when `fastext` exists).

- `page` equals the file name. `title` is at most 20 characters. `refreshSeconds` is at least 60 for a generated page.
- A `cells` string without `{{bindings}}` is exactly 40 characters (code points, so a sextant mosaic character counts as one). A row with `{{key}}` is resolved at runtime and cut or padded to 40.
- A double-height row covers the row below it: leave the next row blank.
- `credit` is required for a page with a live source (the validator fails without it): one to four `{ "name", "url", "licence", "licenceUrl" }`, `https` URLs. Add `licence` (and `licenceUrl`) only if you read the provider's terms; otherwise leave them out and write "not verified" in the README table. The engine shows it as a link line under the picture.
- Show the source host and path and `Fetched: {{fetchTime}}` near the bottom (REQ: every data page shows its source and fetch time).
- No `fragment`, no concealed text on a new page.
- Many rows: bind one row to `__rows__` and return `bindings.__rows__` from the adapter; sub-pages are automatic (see `pages/300.json`). A map or chart: `bindings.__mapRows__` or `{{chart1}}`-style bindings built with `engine/mosaic.js` (see `pages/500.json`, `pages/610.json`).

## Source adapter: `sources/<name>.js`

- Lowercase name equal to the page's `source` field. Exports exactly one `async function fetch()`.
- Calls `globalThis.fetch(url, { signal: AbortSignal.timeout(8000) })` or a shorter timeout, for every endpoint. Never throws.
- Success: `{ bindings, fetchTime, sourceUrl }`. `fetchTime` is `YYYY-MM-DDTHH:MM:SSZ`; `sourceUrl` is the endpoint. Every binding value is already padded or cut to the column it fills.
- Failure: `{ bindings: {}, fetchTime: null, sourceUrl, error: "<one line>" }`.
- Imports nothing, except `../engine/mosaic.js` (pure helpers). A test scans `sources/*.js`; any other import (engine file, tool, adapter, package, URL) fails it.
- One endpoint: no cache code. The engine already falls back to the page cache (`engine/cache.js`) and then to the bundled snapshot.
- Two or three endpoints, still one module: `Promise.allSettled`, each with its own timeout. Per endpoint: live data, then its last good copy in `localStorage` key `ttl.ep.<source>.<endpoint>` (value `{ t, data }`, in try/catch), then per-field fallback text such as `--`. Add status bindings with the words LIVE, CACHED or NO DATA. When every endpoint failed, return the error form above. Model: `sources/daejeon.js`.
- Models: `sources/currency.js` with `pages/400.json` (flat values), `sources/earthquakes.js` with `pages/300.json` (rows).

## What the engine does with a source

Live result, then the page cache (`tt_cache_<source>`), then `data/snapshots/<source>.json` shown with a yellow row `SNAPSHOT <DDMon> - LIVE SOURCE UNAVAILABLE` on row 23, then the DATA ERROR page. A snapshot is never passed off as live.

## Steps

1. Probe the API from Node: status 200, JSON, `access-control-allow-origin` present, no key. If it needs a key (see "A source that needs a key" above) or lacks CORS, stop and say so.
2. Write `sources/<name>.js`, then `pages/NNN.json`.
3. Save a trimmed real response (a few kB) as `test/fixtures/<name>.json`. For several endpoints: `{ "__responses": [ { "match": "<url substring>", "body": { } } ] }`. Register the page in `API_PAGES` in `test/pages-from-api.test.js`, and add tests for the binding values, widths, and the error path (failing fetch and HTTP 500). Mock `globalThis.fetch`; tests never use the internet.
4. Add the page to `pages/100.json`: the index is a two-column list in `listRows` (rows 8 to 15, 16 slots). An entry is exactly 20 characters: a space, the number, a space, a title of at most 15 characters, padded. Write it into the first empty slot; never leave an empty slot before a filled one. Only if asked, append the number to the `kiosk` array (never 777, 778 or 910).
5. Add a slot for the new source in `SOURCE_ORDER` in `engine/kiosk-log-view.js` (a test requires one per adapter), and record its snapshot: `node tools/refresh-snapshots.mjs <name>` (live) or `node tools/refresh-snapshots.mjs --fixtures <name>` (from the fixture; the date is taken from the data inside it).
6. Add a row to the page table in `README.md`, and, if you added requirements, update the count lines in every `requirements.md`, `tasks.md` and the README (a test checks them).
7. Look at the result as text: render the page with `engine/renderer.js` or the `render_page` MCP tool and check that nothing is cut off and nothing passes column 39.

## Validation commands

Run both before you stop, from the repo root:

```bash
node tools/validate-pages.mjs
node --test "test/*.test.js" test/grid-invariant.js
```

The glob needs Node 21 or newer. Fix every failure in the code; never weaken, skip or delete a test. Hooks in this repo also run the validator and the tests after writes.
