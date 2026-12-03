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
