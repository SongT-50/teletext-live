# Tech constraints

## Stack

- **Plain HTML + CSS + vanilla JS ES modules.** No build step, no framework, no bundler, no transpiler.
- **Static site only.** Runs from GitHub Pages and from any local static-file server (`npx serve`, Python `http.server`, etc.).
- **No backend, no proxy, no API keys.** Every API call is made browser-side to a keyless, CORS-enabled public endpoint.
- **The site is dependency-free.** `index.html`, `engine/`, `sources/` and `pages/` use no packages. Dev-only tooling under `tools/` (validator, hook scripts, MCP server) may use Node built-ins and nothing else: no npm install, no SDK. The site never loads anything from `tools/`.

## Rendering

- The grid is a CSS Grid or a `<pre>`-backed layout — exactly 40 columns × 24 rows of monospace characters.
- Font: a pixel/teletext-like monospace stack via CSS `font-family`, system fallback only. No licensed font files shipped.
- Colour palette: the eight classic teletext colours — black, red, green, yellow, blue, magenta, cyan, white — applied via CSS custom properties.
- Double-height text rows: implemented with CSS `transform: scaleY(2)` or equivalent; the row still occupies its grid slot.
- Flashing text: CSS `animation` keyframe toggling visibility.
- Block (mosaic) graphics: Unicode block elements (`▀▄█` etc.) or a thin canvas layer; characters stay in the 40-column grid.

## Data layer

- Each named data source lives in `/sources/<name>.js` — an ES module exporting a single async `fetch()` function.
- Pages are declared in `/pages/<number>.json`. The engine reads the JSON, resolves data bindings, and renders.
- `localStorage` caches the last successful API payload per source key with a timestamp.
- Fetch errors surface as an in-grid error row; cached data is used if available.

## APIs used (all keyless, CORS-enabled)

| Source | Endpoint |
|--------|----------|
| Weather | `https://api.open-meteo.com/v1/forecast` |
| Earthquakes | `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson` |
| Currency | `https://api.frankfurter.dev/v1/latest` (note: `api.frankfurter.app` 301-redirects and breaks CORS) |
| ISS position | `https://api.wheretheiss.at/v1/satellites/25544` |

## Browser targets

Modern evergreen browsers and reasonably recent mobile Safari. No IE. Graceful degradation on older engines is preferred but not required.

## Testing

- Property-based tests (fast-check or manual generators) enforce the 40 × 24 invariant on every rendered page.
- Unit tests cover each data-source adapter and the page-renderer's row-padding / truncation logic.
- Tests run with the zero-config Node harness. The one test command, used everywhere, is `node --test "test/*.test.js" test/grid-invariant.js` (Node 21 or newer expands the glob, so new test files need no edit). Run `node tools/validate-pages.mjs` with it.
- MCP servers in this repo (`tools/mcp/`) speak JSON-RPC 2.0 over stdio with no dependencies, are read-only, and are registered in `.kiro/settings/mcp.json`. They are tested over a real stdio connection (`test/mcp.test.js`); network probes in tests use a local HTTP server, never the internet.
- No test framework install required beyond what ships with the runtime.
