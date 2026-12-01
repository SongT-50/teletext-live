# Teletext Live

Teletext Live resurrects 1980s broadcast teletext (Ceefax/Oracle style) as a live public-data board for the web. A 40-column × 24-row character grid styled with the eight-colour teletext palette displays real-time weather, earthquakes, currency rates, and ISS position — all from keyless, CORS-enabled public APIs, with no backend, no build step, and no tracking.

## Running locally

```bash
# Option 1 — Node
npx serve .

# Option 2 — Python
python3 -m http.server 8080

# Option 3 — any static file server
```

Then open `http://localhost:8080` (or the port your server reports).

## Navigating

| Action | Keyboard | On-screen |
|--------|----------|-----------|
| Go to page | Type three digits (e.g. `2`, `0`, `0`) | Tap the keypad |
| Fastext links | `F1`–`F4` | Coloured buttons below the grid |
| Hold sub-pages | `h` or `F5` | HOLD button |
| Reveal concealed text | `r` or `F6` | REVEAL button |
| Bookmark / share | — | The URL hash (`#NNN`) reflects the current page |

## Pages

| Page | Content | Source |
|------|---------|--------|
| 100 | Index | Static |
| 101 | About / how to use | Static |
| 200 | World weather — 10 cities | [Open-Meteo](https://open-meteo.com/) |
| 300 | Earthquakes M4.5+, last 24 h | [USGS GeoJSON](https://earthquake.usgs.gov/) |
| 400 | Currency rates vs USD & EUR | [Frankfurter / ECB](https://www.frankfurter.dev/) |
| 500 | ISS current position on map | [Where The ISS At](https://wheretheiss.at/) |
| 900 | Meta — JSON source of last page | Engine |

## Adding a new page

1. Drop a JSON file in `pages/` following the schema in `.kiro/specs/teletext-live/design.md`.  
   The file name must be a three-digit number matching the `"page"` field (e.g. `pages/600.json`).

2. If the page needs live data, add a source adapter in `sources/` as an ES module that exports an async `fetch()` function returning `{ bindings, fetchTime, sourceUrl }`.  
   Name it to match the `"source"` field in your page JSON (e.g. `sources/mydata.js` for `"source": "mydata"`).

3. Add the page to the index in `pages/100.json`.

4. Run the validator and tests:
   ```bash
   node tools/validate-pages.mjs
   node --test test/renderer.test.js test/grid-invariant.js test/sources.test.js test/fixes-round2.test.js
   ```

## Project layout

```
index.html          Entry point
style.css           Teletext palette, grid, animations
engine/             Core engine (renderer, navigator, clock, cache, main)
pages/              One JSON file per page
sources/            One ES module per live data source
test/               Node --test tests (no install required)
tools/              validate-pages.mjs — schema + 40×24 checker
```

## Tests

```bash
node --test test/renderer.test.js test/grid-invariant.js test/sources.test.js test/fixes-round2.test.js
node tools/validate-pages.mjs
```

No external test framework is required — uses Node's built-in `node:test`.

## Hackathon

Built for **Kiroween 2026 — Resurrection**: bringing a dead technology back to life to solve a modern problem.
