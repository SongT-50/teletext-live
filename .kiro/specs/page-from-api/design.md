# Design - Page from API

---

## Architecture overview

```
 person: "add a page from https://api.example.org/v1/thing"
        |
        v
 kiro-cli chat --agent page-maker            .kiro/agents/page-maker.json
        |  hooks: session-context, check-after-write, turn-summary  (tools/hooks/*.mjs, reused)
        |  tools: read, write, shell, @teletext-screen
        v
 MCP (stdio, JSON-RPC 2.0)                   .kiro/settings/mcp.json
        |
        v
 tools/mcp/teletext-screen.mjs  ---- imports ---->  engine/renderer.js       (resolveBindings, enforceRowCells)
   list_pages                    ---- imports ---->  tools/validate-pages.mjs  (validatePage, validateLost)
   render_page                   ---- imports ---->  sources/<name>.js         (only when fetch: true)
   validate_page                 ---- reads   ---->  pages/*.json
   probe_api                     ---- fetches ---->  the URL under test
```

The agent writes files with its own `write` tool. The MCP server never writes. Its only job is to let the agent read the rendered grid, validate and probe.

Layering follows `structure.md`. `tools/` is dev-only and may import from `engine/`, `sources/` and `pages/`. Nothing in the site imports from `tools/`.

## MCP server

### Protocol

Checked against the MCP specification on 2026-12 (revisions 2025-11-25 and 2025-06-18, lifecycle, transports and tools pages).

| Message | Handling |
|---------|----------|
| `initialize` request | Reply `{ protocolVersion, capabilities: { tools: {} }, serverInfo: { name, version }, instructions }`. `protocolVersion` is the client's if supported, else the newest supported (`2025-11-25`). |
| `notifications/initialized`, other notifications (no `id`) | No reply. |
| `ping` | `{}` |
| `tools/list` | `{ tools: [...] }`. One page only, so no `nextCursor`. |
| `tools/call` | `{ content: [ {type:"text", text} ... ], isError: bool }` |
| anything else with an `id` | error -32601 |
| bad JSON / bad request object / bad params | -32700 / -32600 / -32602 |

Framing: one JSON object per line on stdin and stdout (spec: "delimited by newlines, MUST NOT contain embedded newlines"). `JSON.stringify` without indentation never emits a raw newline. stdout is touched by one function, `send()`. A JSON-RPC batch (an array) is accepted for older clients and answered with an array.

The server does not enforce "initialize first". It is stateless, and being lenient costs nothing here.

No SDK. The full server is one file of Node built-ins (`node:fs/promises`, `node:path`, `node:url`).

### Tool results

Errors split in two, following the spec's distinction:

- Protocol problems (unknown tool, `arguments` not an object): JSON-RPC error -32602.
- Execution problems (page not found, bad value, adapter threw): `{ isError: true, content: [text] }`, so the model sees the message and can correct itself.
- `probe_api` network failures are findings about the API, not tool faults, so they return a normal result.

### `render_page`

```
load pages/NNN.json
 -> choose bindings: caller's bindings > adapter bindings (fetch: true) > {}
 -> compose(pageDef, bindings, fetchTime, subpage)
      __rows__ present?  -> split rows into sub-pages (same algorithm as engine/main.js renderWithSubPages)
      __mapRows__ present? -> replace {{mapRowN}} rows (same as renderWithMapRows)
      else               -> resolveBindings(pageDef, bindings + fetchTime)
 -> flatten 24 x 40 cells to text lines + fg/bg letter maps
```

The picture comes from `resolveBindings()`. That function pads, truncates, applies the fastext bar and draws fragments, so those rules are not repeated. `compose()` repeats only the two injection steps that live inside `engine/main.js`, which cannot be imported because it touches the DOM at load. The drift risk is listed under "Risks" and covered by a test that renders a synthetic sub-page page both ways.

Output block 1 is the picture and nothing else, so the agent reads exactly 24 lines:

```
P100  TELETEXT LIVE  100  01Dec 00:00:00
   TELETEXT LIVE  INDEX
...
```

Output block 2 is JSON:

```json
{ "page":100, "title":"INDEX", "source":null, "view":null,
  "subpage":1, "subpages":1,
  "fg":["wwww...", ...24], "bg":["kkkk...", ...24],
  "doubleHeight":[1], "concealed":[], "bindingsUsed":[], "notes":[] }
```

Colour letters: k black, r red, g green, y yellow, b blue, m magenta, c cyan, w white. Letters are used instead of names, so the colour map has 40 letters per row (about 1.9 kB for 24 rows).

Row 0 holds the static clock placeholder from the page file. The real clock is patched by `engine/clock.js` in the browser. `notes` says so.

### `validate_page`

`tools/validate-pages.mjs` gets two `export` keywords and a guard `if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()`. The CLI behaves as before. The tool loads all pages (the Lost Broadcast checks need pages 100, 200..500, 777, 778), runs `validatePage()` on the target, runs `validateLost()` and keeps findings that start with `NNN.json` for the target or that do not start with any page file name (definition errors in `lost.js`). It adds one finding if the file name and `page` field disagree.

### `probe_api`

```
GET url  (Accept: application/json, Origin: https://example.org, User-Agent: teletext-live-probe)
  AbortSignal.timeout(8000)
  read body stream up to 200_000 bytes, then cancel
  JSON.parse if not truncated -> shape(value)
  verdict = rules in REQ-112
```

`Origin` is sent so that servers which echo the origin (rather than `*`) reveal themselves, like a browser request would. A simple GET with an `Accept` header needs no CORS preflight in a browser, so the probe does not model preflight.

`shape()` prints `{ key: "string" | "number" | "boolean" | "null" | {...} }`, arrays as `{ "$array": length, "$first": shape }`. Depth is capped at 4, keys at 40 per object, and the whole JSON is cut at 6000 characters.

The probe can reach any `http(s)` host the developer's machine can reach, including `localhost` (the tests rely on that). It is a developer tool run by the developer's own agent, so there is no allow-list. The threat model is the model choosing a URL: the worst result is that a GET is sent and a shape of a JSON response comes back, which is what the tool is for. The README for the tool says so.

## Registration and agent wiring

From the Kiro docs (MCP configuration and custom agent configuration reference, checked 2026-12):

- Workspace MCP config is `.kiro/settings/mcp.json` with `{ "mcpServers": { "<name>": { "command", "args", "env"?, "disabled"?, "autoApprove"?, "disabledTools"? } } }`.
- A custom agent sees MCP tools only when `tools` names them (`@server`, `@server/tool`) and the server is defined, either in the agent's own `mcpServers` or in the `mcp.json` files with `includeMcpJson: true`.
- `permissions.rules` is separate from `tools` and decides prompts; in a non-interactive run `--trust-tools` or `--trust-all-tools` is needed (docs: headless mode).

`page-maker.json` therefore has `"includeMcpJson": true` and `"@teletext-screen"` in `tools`. The server is defined once, in `mcp.json`, so the IDE and the CLI share it. `autoApprove` lists the four tools in `mcp.json`: they are read-only and approving them silently avoids a prompt on every call.

Alternatives considered:

| Option | Why not |
|--------|---------|
| Define the server in the agent's `mcpServers` | Works only for that agent; the IDE and `teletext-dev` could not use it. |
| `tools: ["*"]` | Gives the agent every tool of every future server. Least privilege says name them. |
| Python or SDK-based server | The repo has no install step and one runtime (Node). |

## The `page-maker` prompt

The prompt holds the ten steps of REQ-114 as a numbered list, plus the adapter contract (REQ-117), the page contract (REQ-118), the spec-append format and the log format. It points to existing pages as models (`sources/currency.js` + `pages/400.json` for a flat object, `sources/earthquakes.js` + `pages/300.json` for `__rows__`). The prompt is the product. Its wording is tested in a static test: the ten step keywords, the test command, the refusal rule and the Lost Broadcast prohibition must be present.

Per-page spec entries follow this template, appended to this folder:

```
## Page NNN - <title>  (added YYYY-MM-DD from <url>)
**REQ-xxx** - ...
- WHEN ... THEN ...
```

and in `tasks.md`:

```
## Page NNN - <title>
- [x] **T-xx** ... _(REQ-xxx)_
```

## Test strategy

| Test file | Covers |
|-----------|--------|
| `test/mcp.test.js` | The server over real stdio, in a child process: lifecycle, framing, every tool, error paths. `probe_api` against a local HTTP server. Registration and agent wiring checks. Prompt content check. |
| `test/pages-from-api.test.js` | The per-page contract checker and registry (`API_PAGES`). Self-tests of the checker with an in-memory adapter and page. Real API pages are added here by the agent. |
| `test/fixtures/` | Recorded API samples. |

The full command is `node --test "test/*.test.js" test/grid-invariant.js`. The glob needs Node 21 or newer. This repo's tests already require `node:test`.

## Risks

- `compose()` copies two steps from `engine/main.js`. If main.js changes, the picture can drift. Mitigation: a test that compares the tool's sub-page split with the rules above. `engine/main.js` is out of scope here, so it gets no change. A later refactor can move the injection into `engine/renderer.js`.
- `render_page` with `reveal: true` shows the Lost Broadcast fragments of pages 200 to 500. The agent has no need for it and its prompt forbids it, but the server cannot enforce that without hiding a feature. Accepted: the code is in the public repo.
- An agent run still depends on a logged-in `kiro-cli`. The machinery tests do not run the agent. That part is proven only by the firing log and `LOG.md` of a real run, and this session did not make one (see tasks T-90).

---

## Rules round 2 (2026-12-03)

Why: the first real request (a Daejeon page with two endpoints, a mosaic chart, a kiosk entry and a neighbour number) was refused by five rules. Requirements: REQ-153 to REQ-160.

### Multi-endpoint adapter

One module, one `fetch()`. Shape of the reference adapter (also in `test/pages-from-api.test.js`, `makeMulti()`):

```
const [a, b] = await Promise.allSettled([get(URL_A), get(URL_B)])   // each get(): AbortSignal.timeout(8000)
for each endpoint:  live -> keep copy in localStorage "ttl.ep.<source>.<endpoint>"
                    else last copy -> status CACHED
                    else fallback text ("--") -> status NO DATA
no endpoint live -> { bindings: {}, fetchTime: null, sourceUrl, error }   // engine cache, then DATA ERROR page
else             -> { bindings, fetchTime, sourceUrl: URL_A, sourceUrls: [URL_A, URL_B] }
```

Alternatives for the per-endpoint copy: (1) let the engine cache each endpoint, which changes `engine/main.js` and the cache shape; (2) let the adapter import `engine/cache.js`, which breaks the helper list of REQ-156. Chosen: the adapter keeps its own small copy under its own key prefix. Cost: about ten lines per multi-endpoint adapter and a second place where data is stored; the engine and the single-endpoint adapters stay untouched. `engine/cache.js` uses the prefix `tt_cache_`, so the keys do not collide.

The contract checker fails each endpoint in turn (with and without a stored copy), then all of them, and checks the picture for `????`.

### Allowed adapter imports

`ALLOWED_SOURCE_IMPORTS = ['../engine/mosaic.js']` in `test/pages-from-api.test.js`. `importSpecifiers()` finds `import`, `export ... from`, `import()` and `require()` specifiers after stripping comments. A computed `import(x)` counts as a violation. `engine/mosaic.js` is the one module that is pure (no imports, no DOM). `sources/iss.js` still carries its own copy of the sextant table (its comment says it follows `engine/mosaic.js`); switching it to the helper is a later, separate change and is not part of this round.

### Page 100 layout

```
0      header                       (unchanged)
1-3    mosaic masthead              (unchanged)
4-5    INDEX, double height         (unchanged)
6      " No. Title           No. Title"      column heads
7      " --- -------------- ..."              rule
8-15   two entries per row, 16 slots          "listRows": [8, 15]
16     P777 line                              "lostLine": 16 (replaced from game state)
17-23  rule, help lines, blank, Fastext row   (unchanged)
```

Entry = space + 3-digit number + space + title (at most 15), padded to 20. Only rows 6 to 15 changed, so `lostLine` and everything below stay where the engine, `indexLostRow()` and the tests expect them. `validateIndex()` enforces the format, one listing per page, and in-order filling. Alternatives: a single column with row 17 dashes removed (frees 1 row, not 6); dropping the help lines (loses user-facing text); a second index page (breaks "100 lists everything"). The two-column list gives 8 free slots without moving the P777 row.

Entries are written in the order pages were added, not sorted: sorting would move existing entries, which the rule forbids.

## Rules round 3 (2026-12-03): a source that needs a key

### Data flow

```
GitHub Actions (3 x a day, secret DATA_GO_KR_API_KEY)
  tools/fetch-auction.mjs
     for date = today (Korea time) back 12 days:  GET apis.data.go.kr/.../katSale/trades  (one date per request)
        rows -> produce filter -> per-date aggregate (items + set of house codes, then the rows are dropped)
     settled date  = newest date with >= 2 houses
     compare date  = next older date with >= 2 houses
     -> data/auction/latest.json   (market totals per item, no houses, no origins)
  git commit + push when the content changed
browser: sources/auction.js  --GET data/auction/latest.json (same origin, no key)-->  pages 620, 621
```

### Why a static file

The API needs a secret key and a browser cannot hold a secret. Alternatives: (1) a proxy or serverless function that adds the key (a backend, forbidden by the product rules and a cost to run); (2) shipping the key in the page (a leak, and the portal ties the key to a person); (3) a scheduled job that writes a static file. Chosen: (3). Cost: the data is as old as the last run (up to about 6 hours behind the portal) and the repository gets a commit when the numbers change. The settlement itself is days late, so the job's delay does not matter to the reader. The key never enters a log: the tool never prints a URL, and the workflow echoes none.

### The tool

Pure functions, exported and tested: `findRows(body)` (depth-first search for the array of row objects, those with `totprc` or `corp_cd`), `classifyBody(body)` (`rows`, `empty` or `error`), `keepRow(row)`, `aggregateDay(rows)`, `pickDates(days)`, `buildOutput(...)`, `romanise(text)`, `redact(text, key)`. The command line sits behind a main guard like `tools/count-facts.mjs`. `fetch` and the clock are injected, so tests run without network.

- Body classes: a JSON object with a `resultCode` (or `returnReasonCode`) other than `00` and `0`, a `code` below zero, a non-JSON body (the portal answers a wrong key with XML even for `returnType=json`) and any shape without a row array and without a success marker are `error`. A row array of length 0, or a success marker with `totalCount` 0, is `empty`. The tool refuses to guess: an unknown shape stops the run with exit 3, so a silent API change shows up as a failed job and not as "no data".
- Row numbers arrive as numbers or strings (with or without commas); `toNumber()` handles both and returns `NaN` for junk, and a row with a `NaN` money or weight field is dropped.
- Per item the tool keeps sums, the maximum `hgprc / unit_qty` and the minimum `lwprc / unit_qty`. Percent changes use the unrounded sums; stored numbers are rounded after (KRW/kg, kg and KRW to integers, percent to one decimal).
- `prevKg` is stored next to `kg`. The alternative, deriving it from `kgChangePct`, would flip an item near the 1,000 kg line because the percent is rounded.
- Unchanged check: the new file text is compared with the old after removing `generatedAt`; equal means no write and exit 0. A write goes to `<file>.tmp` and is renamed.

### Names and romanisation

`names.json`: `{ "note", "reviewed": { "배추": "Napa cabbage", ... } }`. The reviewed list holds names that are standard English produce names. Everything else is romanised by syllable: a Hangul syllable splits into initial, vowel and final (arithmetic on the code point), each part maps through the Revised Romanization tables, a final consonant before a syllable that starts with ㅇ moves to that syllable (liaison, for example 먹을 into meogeul). No other sound change is applied (RR transcription would also change 합니다 to hamnida; this function does the plain transliteration of the written letters, so it is deterministic and small). The result is Title Case, and the page marks it `*`, so a reader knows it is a Korean name and not a translation. The alternative of guessing English names was rejected because a wrong translation would look like a fact.

### Pages

Page 620 (`__rows__` sub-pages, 16 per sub-page):

```
0      header, n/m indicator patched in cols 20-23
1-2    {{headline}}  SETTLED Fri 27 Nov  vs Thu 26 Nov   (double height, yellow on blue)
3      DAEJEON AUCTION  KRW/kg  chg  tonnes
4-19   16 item rows   " Napa cabbage      1,266 ▲ 3.2%   132.8"   (green / red / white by direction)
20     Settled prices/market totals/public data
21     Source: apis.data.go.kr  *=romanised
22     Fetched: {{fetchTime}}
23     Fastext
```

Item row: space, name (15), space, price (7), space, change (6), space, tonnes (7), 39 characters, padded to 40. Page 621 has two blocks of five rows (rises green, falls red), each `name(15) price(7) change(6) bar(6)`, a threshold row, and the same note, source and fetch rows. The bar is `bitmapToSextants()` of a 12 x 3 bitmap, one sextant row, so it is part of the 40 characters.

### Adapter

`sources/auction.js` fetches `data/auction/latest.json` (relative URL, so it works under a GitHub Pages sub-path), builds the bindings for both pages and nothing else; the engine's page cache keeps the last good result. HTTP 404, an empty body, or a file with no settled date and no items gives the NO SETTLED DATA YET result (a normal result, so the grid shows the state, not the DATA ERROR page). Any other failure gives the error form. The file is never deleted by the workflow (exit 2 keeps the previous file), so the no-data state is only seen before the first successful run.

### Workflow

`.github/workflows/auction.yml`: checkout, Node 22, a shell step that checks the secret (`[ -z "$DATA_GO_KR_API_KEY" ]` fails with an `::error::` message before anything runs), runs the tool, treats exit 2 as a notice, and commits `data/auction/latest.json` only when `git status --porcelain` lists it. Scheduled workflows run only from the default branch and are disabled by GitHub after 60 days without repository activity; the commits of the job itself count as activity only when the data changes. This is stated in the README.

### Licence wording

On 2026-12-03 the public pages `https://www.data.go.kr/ugs/selectPublicDataUseGuideView.do` and a dataset page were requested from this session. They answered HTTP 200 but the returned HTML held no readable licence text (the terms are filled in by script and are set per dataset), and the dataset page for the settlement API could not be identified without the key. So no licence is written in the credit, and the README says "not verified". A person who holds the key should read the "??????" (permitted use) field on the dataset page and add the wording.

## Rules round 3, amendment 1 (2026-12-04): house allow-list, one day table, local times

### Houses

The first real file showed that the class name does not separate produce from seafood: the fisheries house reports crab and squid under a class the filter did not know. The market's data team keeps two houses. The tool does the same with one constant, `PRODUCE_HOUSES = ['25000301', '25000302']` (the `corp_cd` values of market 250003 as the public API returns them). `keepRow()` returns `null` for any other `corp_cd` before it looks at anything else, and `aggregateDay()` counts `houses` as the number of allow-listed codes that have a kept row, so `pickDates()` (two houses) is unchanged and cannot be satisfied by a third house. Alternatives: a name list (rejected: names are not needed and the codes are stable), a price ceiling (rejected: it would also drop expensive produce), the class filter alone (the defect). The class filter stays behind the allow-list.

### One day, one path

```
loadDay(date)  = request + classifyBody + aggregateDay        (the only caller of aggregateDay)
normal run     : loadDay(today ... back) -> pickDates -> buildOutput -> latest.json
--date D       : loadDay(D)             -> table (15 largest by amount), no file
```

The table has the columns item, rows, kg, KRW and KRW/kg. It prints Korean item names (the job log is not the grid) and nothing that names a house or an origin. In the workflow the output goes to the log and, through a plain `tee` and a code fence, to `$GITHUB_STEP_SUMMARY`. The date reaches the shell as `AUCTION_DATE` from `github.event.inputs.date`; the tool validates it as a calendar date. The normal fetch step and the commit step carry `if: github.event_name != 'workflow_dispatch' || inputs.date == ''`, the verification step the opposite, so a verification run cannot write or commit.

### Local time on the grid

`engine/local-time.js` exports `formatLocalTime(value)`: it parses an ISO string, and writes `DDMon HH:MM +hh:mm` from the local getters of that moment (`getTimezoneOffset()` of the same date, so a zone with daylight saving shows the offset in force then). A value that does not parse is returned as a string unchanged, so the placeholder dots and `----` pass through. The stored value does not change: the page cache, `fetchTime` in `_drawn`, the adapters and the tests of the adapters keep the ISO form. The three places in `engine/main.js` that put `fetchTime` into the bindings (plain page, map page, sub-page) call it, `engine/lost-view.js` calls it for the restored bulletin, and `snapshotMarkerText()` takes the local date. The MCP server composes pages by itself and is not touched, so `render_page` prints what it is given.

Page 900 builds its row 3 from the ISO value that `drawData()` leaves in `window._ttLastFetch` (page number and ISO value); it is shown only when the number matches the page it describes. Row 3 was empty, so no row moves.

### Names

The reviewed list grows by the produce items of the committed file for which the English name is not in doubt. Names that are doubtful stay romanised. Seafood is not added: the allow-list removes it from the file on the next run.
