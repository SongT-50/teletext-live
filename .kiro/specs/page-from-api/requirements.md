# Requirements - Page from API

Requirement IDs continue from `.kiro/specs/lost-broadcast/requirements.md` (last used: REQ-101). Each user story uses EARS acceptance criteria format.

**Count: this file defines 28 requirements** (REQ-102 to REQ-129, no gaps). The other two specs define 77 (44 in `teletext-live`, 33 in `lost-broadcast`), so 105 requirements are defined across all specs. A REQ number is an identifier, not a count: `teletext-live` has gaps in its numbering.

"Anyone can add a page" becomes a repeatable procedure. A person names a public, keyless, CORS-enabled JSON API. A Kiro agent (`page-maker`) turns it into a live teletext page with a source adapter, a page file, tests and docs. While it works, the agent can see the 40 × 24 screen through an MCP server (`teletext-screen`) instead of guessing from JSON.

This spec builds the machinery only. It adds no data pages. Later per-page requirements are appended to this file by the `page-maker` agent under a heading per page (REQ-114).

All rules from the product and tech steering files still apply to the site: no backend, no build step, no dependencies, every page exactly 40 × 24, eight-colour palette. The tooling in `tools/` is dev-only. It may use Node built-ins, and the site never loads it.

---

## MCP server `teletext-screen`

**REQ-102** - MCP lifecycle  
As an MCP client, I want the server to follow the MCP stdio lifecycle so that any compliant client can connect.

- WHEN the server receives `initialize`, THEN it replies with `protocolVersion`, `capabilities: { tools: {} }`, `serverInfo { name: "teletext-screen", version }` and `instructions`.
- WHEN the client's `protocolVersion` is one the server supports (2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05), THEN the reply echoes it. OTHERWISE the reply carries the newest supported version.
- WHEN the server receives `notifications/initialized` or any other notification, THEN it sends no reply.
- WHEN the server receives `ping`, THEN it replies with an empty result.
- WHEN the server receives an unknown method with an `id`, THEN it replies with JSON-RPC error -32601.

**REQ-103** - Transport hygiene  
As a client developer, I want stdout to carry only protocol messages so that the stream never corrupts.

- The server reads newline-delimited JSON-RPC 2.0 from stdin and writes one JSON object per line to stdout. No message contains a raw newline.
- Logs and diagnostics go to stderr only.
- WHEN a line is not valid JSON, THEN the server replies with error -32700 and `id: null`, and keeps running.
- WHEN a request is not a valid JSON-RPC request object, THEN the server replies with error -32600.
- WHEN stdin closes, THEN the server finishes pending replies and exits with code 0.
- The module imports only Node built-ins and repo files. It installs nothing.

**REQ-104** - Tool catalogue  
As an agent, I want `tools/list` to describe every tool precisely so that I call them correctly.

- `tools/list` returns exactly four tools: `list_pages`, `render_page`, `validate_page`, `probe_api`.
- Each tool has `name`, `description` and an `inputSchema` of type `object` with `properties` and `required`.
- Each tool carries `annotations.readOnlyHint: true`. `probe_api` and `render_page` also carry `openWorldHint: true`, because they can reach the network.

**REQ-105** - Read-only server  
As a maintainer, I want the server unable to change the repo so that giving it to an agent is safe.

- No tool writes a file or spawns a process. Tools read only `pages/` (or the directory named by the environment variable `TTL_PAGES_DIR`, which tests use for a scratch copy) and import adapters from the repo's `sources/` directory.
- Page numbers are validated as integers 100 to 999 and source names as `^[a-z][a-z0-9]*$` before any path is built.
- The server keeps no state between calls.

**REQ-106** - Tool errors  
As an agent, I want failures reported in a form I can act on.

- WHEN a tool name is unknown or `arguments` is not an object, THEN the reply is JSON-RPC error -32602.
- WHEN a tool runs but fails (page missing, bad argument value, network failure), THEN the reply is a normal result with `isError: true` and a one-sentence text explanation.
- A tool never throws out of the request handler. An unexpected exception becomes an `isError` result.

## Tools

**REQ-107** - `list_pages`  
As an agent, I want to see which pages exist so that I pick a free number and a model page.

- WHEN `list_pages` is called, THEN the result lists every `pages/*.json` with `page`, `title`, `source` (or null) and `view` (or null), sorted by page number.
- A page file that is not valid JSON appears with an `error` field. It does not abort the list.

**REQ-108** - `render_page` picture  
As an agent, I want the screen as the engine draws it so that I can judge layout without a browser.

- WHEN `render_page` is called with a valid `page`, THEN the first text content block holds exactly 24 lines of exactly 40 characters, joined by `\n`, with no frame, row numbers or trailing text.
- The lines come from `resolveBindings()` in `engine/renderer.js`. The tool re-implements no padding, truncation or binding logic.
- The second text content block is JSON with: `page`, `title`, `source`, `view`, `fg` and `bg` (24 strings of 40 letters each, one letter per cell: k r g y b m c w), `doubleHeight` (row numbers), `concealed` (list of `{row, col, length}`), `subpage`, `subpages`, `bindingsUsed` and `notes`.
- WHEN a cell is concealed and `reveal` is not true, THEN its character is a space in the picture and the cell is still listed in `concealed`. WHEN `reveal` is true, THEN the real character is shown.
- The tool is read-only: rendering with `reveal: true` never collects a Lost Broadcast fragment, because the server has no game state.

**REQ-109** - `render_page` data  
As an agent, I want to see a live-source page filled with data, so that I check real column widths.

- WHEN `bindings` is passed, THEN each value is converted to a string and used for `{{key}}` resolution. A key that is missing renders as `????`, as in the engine.
- WHEN `fetch` is true and the page has a `source`, THEN the tool calls `fetch()` of `sources/<source>.js` and renders its bindings, with `fetchTime` bound. WHEN the adapter returns `error`, THEN the page is rendered with no bindings and the error text is reported in `notes`.
- WHEN a page's bindings contain `__rows__`, THEN rows are injected and split into sub-pages the way `engine/main.js` does it, and `subpage` (1-based, default 1) selects which one to draw. `__mapRows__` rows replace `{{mapRowN}}` rows.
- WHEN `bindings` and `fetch` are both given, THEN `bindings` win for the keys they contain.
- A page with `"view": "lost"` is drawn from its static skeleton and `notes` says so.
- Row 0 shows the static text of the page file. `notes` says that the live clock is not simulated.

**REQ-110** - `validate_page`  
As an agent, I want the validator's verdict on one page so that I fix errors before running the whole suite.

- `tools/validate-pages.mjs` exports `validatePage()` and `validateLost()` and runs its command-line `main()` only when invoked directly. Its exit codes and output are unchanged.
- WHEN `validate_page` is called, THEN the tool runs `validatePage()` on that file, and the subset of `validateLost()` findings that name that page or the Lost Broadcast definition itself.
- The result lists `ok` (boolean) and `findings` (strings). A file name that does not match its `page` field is reported as a finding.
- WHEN the page file is missing, THEN the result is `isError`.

**REQ-111** - `probe_api` request  
As an agent, I want to test a URL from the viewpoint of a browser.

- WHEN `probe_api` is called with an `http:` or `https:` URL, THEN it sends one GET with `Accept: application/json` and an `Origin` header, and follows redirects.
- The request is aborted after 8 seconds. The body is read up to 200 kB and then cut off.
- A URL with another scheme, or one that is not a URL, returns `isError` without a network call.

**REQ-112** - `probe_api` report  
As an agent, I want a verdict I can act on.

- The result gives `status`, `finalUrl`, `redirected`, `accessControlAllowOrigin`, `contentType`, `bytes`, `truncated`, `shape` and `verdict`.
- `shape` is the JSON structure with keys and type names, limited to depth 4 and 40 keys per object, with only the first element of each array and its length. It is null if the body is not JSON or was truncated.
- `verdict.usableFromBrowser` is true only if the status is 2xx, `Access-Control-Allow-Origin` is `*` or equals the request origin, the body is JSON and it was not truncated. `verdict.reasons` lists every failed condition in plain words.
- WHEN the status is 401 or 403, or the URL's query contains a parameter named like `key`, `apikey`, `api_key`, `token`, `appid` or `access_token`, THEN `verdict.looksLikeKeyRequired` is true and `reasons` says so.
- WHEN the request was redirected, THEN `reasons` warns that a redirect can break CORS (the `api.frankfurter.app` case in `tech.md`).
- A network failure or timeout returns a normal result with `status: null` and `verdict.usableFromBrowser: false` and the error text. It is not `isError`, because it is a finding about the API.

## Registration and agent

**REQ-113** - Workspace MCP registration and agent wiring  
As a Kiro user, I want the server available without manual setup.

- `.kiro/settings/mcp.json` defines `mcpServers["teletext-screen"]` with `command: "node"` and `args: ["tools/mcp/teletext-screen.mjs"]`. The path is relative. The file contains no secrets and no `env` block.
- `.kiro/agents/page-maker.json` sets `includeMcpJson: true` and lists `@teletext-screen` in `tools`, so the agent can see and call all four tools.
- The agent file also lists `read`, `write` and `shell`, the three steering files as `resources`, and the same three hooks as `teletext-dev` (same scripts, same triggers and matchers).
- A test fails if the registration, the agent's tool list or the hook scripts drift apart.

**REQ-114** - `page-maker` procedure  
As a visitor with an API idea, I want the agent to follow one fixed procedure so that every page arrives with the same quality.

The agent prompt encodes these steps in this order:

1. `probe_api` the URL. Stop if it needs a key or lacks CORS (REQ-115).
2. Append requirements (EARS style, next free REQ ids) and tasks (next free T ids) for the page to `.kiro/specs/page-from-api/` under a heading for the page, and update the count line at the top of `requirements.md`.
3. Write `sources/<name>.js` that follows the adapter contract (REQ-117).
4. Write `pages/<NNN>.json`.
5. Call `render_page` and check that the 40 × 24 picture reads well. Fix overflow and misalignment.
6. Add tests in `test/pages-from-api.test.js` using a recorded sample response under `test/fixtures/`.
7. Add the page to `pages/100.json` and to the README page table.
8. Never touch the Lost Broadcast (REQ-116).
9. Run `node tools/validate-pages.mjs` and the full test command. Fix failures. Do not weaken a test.
10. Append a 5-line entry to `docs/kiro-sessions/LOG.md` (REQ-119).

**REQ-115** - Refusal  
As the maintainer, I want the agent to refuse an unusable API politely, before it writes any file.

- WHEN `probe_api` says the API needs a key, lacks `Access-Control-Allow-Origin`, is not JSON or is larger than 200 kB, THEN the agent writes no file, names the failed condition and suggests what the person could do (a keyless alternative, or a different endpoint).
- The agent never asks for, stores or writes an API key, and never adds a proxy or backend.

**REQ-116** - Lost Broadcast is protected  
As the maintainer, I want new pages to leave the hidden game alone.

- New pages carry no `fragment` and no concealed text. The agent never edits `engine/lost.js`, `engine/lost-view.js`, `pages/777.json`, `pages/778.json` or the `lostLine` row, and never edits `fragment` objects in pages 200, 300, 400 and 500.
- WHEN the agent edits `pages/100.json`, THEN it changes only the page-table rows and leaves the P777 row where `lostLine` points. It moves no row that carries a fragment.
- `node tools/validate-pages.mjs` still passes, which includes the Lost Broadcast cross-checks.

**REQ-117** - Generated source adapter contract  
As a maintainer, I want every generated adapter to behave like the existing four.

- `sources/<name>.js` is lowercase, matches the page's `source` field, and exports a single async `fetch()`. It does not import from `engine/`.
- `fetch()` never throws. On failure it resolves to `{ bindings: {}, fetchTime: null, sourceUrl, error }`.
- `fetch()` aborts the request after a timeout of 8 seconds or less.
- On success it resolves to `{ bindings, fetchTime, sourceUrl }`, where `sourceUrl` is the endpoint and `fetchTime` is `YYYY-MM-DDTHH:MM:SSZ`.
- Every binding value fits the column width it is bound into. The adapter truncates or pads it.
- The engine's existing cache fallback (`engine/main.js` with `engine/cache.js`) serves the last good payload when `fetch()` fails. A generated page needs no extra code for that and gets no special case in the engine.

**REQ-118** - Generated page contract  
As a visitor, I want a generated page to look and behave like a native one.

- `pages/<NNN>.json` has exactly 24 rows of 40 columns, uses only the eight palette colours, and `"page"` equals the file name.
- It shows the source URL (host and path, shortened to fit) and `{{fetchTime}}` in rows near the bottom, and has `fastext` links that include 100.
- WHEN the source fails and no cache exists, THEN the engine's in-grid DATA ERROR page appears. A generated page never renders blank.
- It uses a page number not yet used, preferring the next free hundred above 500 that is not 777, 778 or 900.
- It has `refreshSeconds` of at least 60.

## Tests

**REQ-119** - Run log  
As a judge, I want a human-readable record of every page-maker run.

- `docs/kiro-sessions/LOG.md` exists. Each run appends exactly five lines: date, prompt summary, API URL, files created or changed, test result line.
- `docs/kiro-sessions/README.md` states that `LOG.md` and `.kiro/hooks/FIRINGS.log` are the record of what happened, and that an agent's own summary is not.
- The log never receives secrets or full API responses.

**REQ-120** - MCP tests  
As a maintainer, I want the server proven over a real stdio connection.

- `test/mcp.test.js` spawns `tools/mcp/teletext-screen.mjs` and speaks JSON-RPC to it. It covers `initialize` (supported and unsupported version), `ping`, `tools/list`, unknown method, malformed JSON, and every tool: valid use and at least one error path each.
- `render_page` tests check that the picture is 24 lines of 40 characters for every page file and that it equals what `resolveBindings()` gives.
- `probe_api` tests run against an HTTP server that the test starts on `127.0.0.1`. They cover a CORS-open JSON endpoint, a missing CORS header, a 401, a redirect, a non-JSON body, an oversized body and a timeout. No test uses the internet.
- A static check confirms stdout never receives non-protocol output and the file imports only `node:` modules and repo files.

**REQ-121** - Pipeline machinery tests  
As a maintainer, I want the per-page test harness proven before a real page uses it.

- `test/pages-from-api.test.js` holds a registry (`API_PAGES`, empty after this spec) and a contract checker that runs for every entry: page file valid, adapter exports `fetch`, a recorded fixture produces bindings that fill every `{{key}}` of the page, rendering gives 24 × 40, a network failure and an HTTP error give `error` and no exception.
- The checker itself is exercised in the same file against a synthetic adapter and page held in memory, one good and several broken, so that a failing checker cannot pass silently.
- `test/fixtures/` holds recorded sample responses, one file per API, trimmed to a few kB.

## Documentation and housekeeping

**REQ-122** - Session documentation  
As a visitor, I want one place that says how to add a page.

- `docs/kiro-sessions/README.md` gives the exact non-interactive `kiro-cli` command for the `page-maker` agent, what each hook and the MCP server do during a run, how to read the record, and what the agent will refuse.
- The README statements about the command match the commands in this spec's final task.

**REQ-123** - README  
As a visitor, I want the main README to show the new path.

- `README.md` has a section "Add a page with Kiro" near the top-level usage, a table of MCP tools, and the hook tables list the `page-maker` agent next to `teletext-dev`.
- The project layout and the "Adding a new page" section mention `tools/mcp/`, `docs/kiro-sessions/` and the new tests.

**REQ-124** - Steering files  
As a future agent, I want the steering files to match the tree.

- `structure.md` lists `tools/mcp/`, `.kiro/settings/mcp.json`, `.kiro/agents/page-maker.json`, `docs/kiro-sessions/`, `test/mcp.test.js`, `test/pages-from-api.test.js`, `test/fixtures/` and `.kiro/specs/page-from-api/`.
- `tech.md` states that dev-only tooling under `tools/` may use Node built-ins, that the site itself (`index.html`, `engine/`, `sources/`, `pages/`) stays dependency-free, and that MCP servers here are stdio, dependency-free Node modules.

**REQ-125** - One test command  
As a maintainer, I want one test command, the same everywhere.

- The command is `node --test "test/*.test.js" test/grid-invariant.js` (Node 21 or newer expands the glob). It picks up new test files without edits.
- `README.md`, `.kiro/steering/tech.md`, the `run-tests-on-engine-save` hook prompt, `docs/kiro-sessions/README.md`, the `page-maker` prompt and this spec's tasks all use this command. No live instruction lists the test files one by one. Run records in the older `tasks.md` files are history and stay as written.
- The existing 127 tests still pass.

## Page 600 - AIR QUALITY
Added 2026-12-03 from https://air-quality-api.open-meteo.com/v1/air-quality?latitude=37.57,51.51,40.71,35.68,28.61,-33.87,6.52,-23.55,30.04,19.43&longitude=126.98,-0.13,-74.01,139.69,77.21,151.21,3.38,-46.63,31.24,-99.13&current=european_aqi,pm2_5,pm10

**REQ-126** - Air quality data  
As a visitor, I want the current air quality in ten world cities.

- WHEN page 600 is opened, THEN the system SHALL call sources/airquality.js, which requests the endpoint above once with an 8 second timeout, and show one row each for Seoul, London, New York, Tokyo, Delhi, Sydney, Lagos, Sao Paulo, Cairo and Mexico City with European AQI, PM2.5 and PM10.
- WHEN a value is missing in the response, THEN the row SHALL show `--` for that value and the band word `NO DATA`.

**REQ-127** - Band colour and word  
As a visitor, I want the AQI band shown by colour and by a word.

- WHEN the European AQI is 0-19, THEN the row SHALL be green with the word GOOD. WHEN it is 20-39 or 40-59, THEN the row SHALL be yellow with FAIR or MODERATE. WHEN it is 60-79, 80-99 or 100 and above, THEN the row SHALL be red with POOR, V.POOR or EXTREME.
- The band word SHALL always be present, so colour is never the only signal.

**REQ-128** - Layout and source display  
As a visitor, I want a page that fits the 40 x 24 grid and names its source.

- WHEN the adapter returns rows, THEN every row SHALL be exactly 40 characters and no text SHALL pass column 39.
- WHEN the page is shown, THEN it SHALL show the host and path of the source and `Fetched: {{fetchTime}}`. The page has no fragment and no concealed text.

**REQ-129** - Failure handling  
As a visitor, I want a failed request to leave the page usable.

- WHEN the network fails, the server answers HTTP 500, or the body has no current data, THEN `fetch()` SHALL NOT throw and SHALL resolve `{ bindings: {}, fetchTime: null, sourceUrl, error }` so the engine falls back to the last cached payload.
