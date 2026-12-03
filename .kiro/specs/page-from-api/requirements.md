# Requirements - Page from API

Requirement IDs continue from `.kiro/specs/lost-broadcast/requirements.md` (last used: REQ-101). Each user story uses EARS acceptance criteria format.

**Count: this file defines 61 requirements** (REQ-102 to REQ-129, REQ-153 to REQ-160, REQ-161 to REQ-165 and REQ-229 to REQ-248; REQ-130 to REQ-152 and REQ-166 to REQ-228 and REQ-249 to REQ-257 belong to `authentic-display`). The other three specs define 166 (44 in `teletext-live`, 33 in `lost-broadcast`, 95 in `authentic-display`), so 233 requirements are defined across all specs. A REQ number is an identifier, not a count: `teletext-live` has gaps in its numbering.

"Anyone can add a page" becomes a repeatable procedure. A person names a public, keyless, CORS-enabled JSON API. A Kiro agent (`page-maker`) turns it into a live teletext page with a source adapter, a page file, tests and docs. While it works, the agent reads the rendered 40 × 24 grid as text through an MCP server (`teletext-screen`) instead of guessing from JSON.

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
As an agent, I want to read a live-source page rendered with data, so that I check real column widths.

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
- `.kiro/agents/page-maker.json` sets `includeMcpJson: true` and lists `@teletext-screen` in `tools`, so the agent can call all four tools.
- The agent file also lists `read`, `write` and `shell`, the three steering files as `resources`, and the same three hooks as `teletext-dev` (same scripts, same triggers and matchers).
- A test fails if the registration, the agent's tool list or the hook scripts drift apart.

**REQ-114** - `page-maker` procedure  
As a visitor with an API idea, I want the agent to follow one fixed procedure so that every page arrives with the same quality.

The agent prompt encodes these steps in this order:

1. `probe_api` the URL (every endpoint, up to three, REQ-154). Stop if one needs a key or lacks CORS (REQ-115).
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

- WHEN `probe_api` says the API needs a key, lacks `Access-Control-Allow-Origin`, is not JSON or is larger than 200 kB, THEN the agent writes no page file (only the refusal log entry of REQ-153), names the failed condition and suggests what the person could do (a keyless alternative, or a different endpoint).
- The agent never asks for, stores or writes an API key, and never adds a proxy or backend.

**REQ-116** - Lost Broadcast is protected  
As the maintainer, I want new pages to leave the hidden game alone.

- New pages carry no `fragment` and no concealed text. The agent never edits `engine/lost.js`, `engine/lost-view.js`, `pages/777.json`, `pages/778.json` or the `lostLine` row, and never edits `fragment` objects in pages 200, 300, 400 and 500.
- WHEN the agent edits `pages/100.json`, THEN it changes only the page-table rows (and, from REQ-157, appends to `kiosk`) and leaves the P777 row where `lostLine` points. It moves no row that carries a fragment.
- `node tools/validate-pages.mjs` still passes, which includes the Lost Broadcast cross-checks.

**REQ-117** - Generated source adapter contract  
As a maintainer, I want every generated adapter to behave like the existing four.

- `sources/<name>.js` is lowercase, matches the page's `source` field, and exports a single async `fetch()`. It does not import from `engine/`. _(Amended by REQ-156: the one allowed import is `engine/mosaic.js`.)_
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
- It uses a page number not yet used, preferring the next free hundred above 500 that is not 777, 778 or 900. _(Superseded by REQ-155 from 2026-12-03: any free number 600-799 except 777 and 778.)_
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

## Rules round 2 (2026-12-03): what the first refusal taught us

**The refusal.** A real request reached `page-maker`: a "DAEJEON TODAY" page for one office screen, with the local forecast and the local air quality, a 24-hour temperature chart drawn as a mosaic, added to the kiosk rotation. The agent refused, and the refusal was correct, because its procedure forbade five things the request needed:

1. **One API.** The prompt says "ONE page from ONE public API". The request needs two endpoints (forecast and air quality).
2. **Page number.** The prompt says "the next free hundred above 500". Page 600 is taken and the page belongs next to it by topic (610), which the rule does not allow.
3. **Adapter imports.** The adapter contract says "No imports from `engine/`". The temperature chart needs `engine/mosaic.js`.
4. **Kiosk list.** Step 7 lets the agent edit only page-table rows of `pages/100.json`. The `kiosk` array is not a page-table row.
5. **Index capacity.** Step 7 says "use the first blank row among rows 16 to 20 ... do not move any other row". Page 100 has no blank row there. Row 16 is the P777 line.

Nothing was written, no page 610 exists, and the refusal is recorded in `docs/kiro-sessions/LOG.md`. This round changes the rules, the index and the checks so the same request can be accepted next time. It builds no page. The requirements below continue after the highest REQ id in all specs (REQ-152, `authentic-display`).

**REQ-153** - Refusals are recorded  
As a judge, I want a refusal to leave the same kind of record as a successful run.

- WHEN the agent stops at step 1 for any reason in REQ-115, REQ-154, REQ-155 or REQ-158, THEN it appends the five-line entry to `docs/kiro-sessions/LOG.md` and writes nothing else. The `Prompt:` line starts with `REFUSED:` and names the failed condition. A refusal may come after `probe_api` calls, `list_pages` and read-only repo checks (the Daejeon refusal came after two probes, both passed); it is always before the first file is written. The `API:` line names the URLs that were probed and their verdicts, and says `none probed` only if no probe ran. (Amended by REQ-199, 2026-12-03: the first entry said that no probe ran, which the transcript `08_page610.timed.jsonl` does not support.)
- This round's refusal is logged by hand, with the five conflicts and the files that changed. The agent wrote no entry itself in that run; the entry was written in session 08a, and the rule changes were made by the `teletext-dev` agent in that session from a prompt written by a person.
- `docs/kiro-sessions/README.md` lists the refusal conditions, including the ones of this round (a fourth endpoint, no free page number, a full index).

**REQ-154** - Multi-endpoint pages  
As a visitor, I want one page that combines up to three endpoints, so that a screen can show a forecast and air quality together.

- A page may use up to three endpoints, on one host or several. WHEN a request names more than three, THEN the agent refuses at step 1 and says so.
- WHEN a page uses several endpoints, THEN the agent calls `probe_api` on each one, and stops (REQ-115) if any of them fails the verdict.
- There is still one adapter module per page, `sources/<name>.js`, with one exported async `fetch()`. A page never lists two sources.
- Each endpoint request has its own `AbortSignal.timeout(8000)` or less. The requests run concurrently (`Promise.allSettled`), so the worst case is one timeout, not the sum.
- Each endpoint has its own fallback, tried in this order: (1) live data; (2) the last good copy of that endpoint, kept by the adapter in `localStorage` under the key `ttl.ep.<source>.<endpoint>` (value `{ "t": "<fetchTime>", "data": ... }`, every access in `try/catch`, skipped when `localStorage` is missing); (3) per-field fallback text such as `--` or `n/a`, sized to the column it fills.
- Each endpoint has a status binding with the word `LIVE`, `CACHED` or `NO DATA`, so the page never shows old or missing data in silence. Colour is never the only signal.
- WHEN at least one endpoint gave live data, THEN `fetch()` resolves `{ bindings, fetchTime, sourceUrl }`. `sourceUrl` is the first endpoint. The optional `sourceUrls` array lists all of them. The page shows host and path of every endpoint (at most three rows) and `Fetched: {{fetchTime}}`.
- WHEN every endpoint failed, THEN `fetch()` resolves `{ bindings: {}, fetchTime: null, sourceUrl, error }`, so the engine's cache for the whole page and then its DATA ERROR page apply (REQ-117, REQ-118). A dead endpoint therefore never blanks the page, and a page that is wholly dead never renders blank.
- The contract checker in `test/pages-from-api.test.js` proves this for every registered multi-endpoint page: with each endpoint failing in turn, `fetch()` does not throw, returns no `error`, fills every binding key of the page, and the picture shows no `????`.

**REQ-155** - Page numbering  
As a maintainer, I want new pages to get numbers by topic without disturbing existing ones.

- The agent may use any free number from 600 to 799 except 777 and 778. It never uses 100 to 599 or 800 to 999, and never renumbers or moves an existing page.
- Pages are grouped by topic in steps of 10. WHEN a page belongs to the topic of an existing page (for example a second air-quality page next to 600), THEN it takes the next free number in that group: 610, 620, and so on up to 690. WHEN the topic is new, or its group is full, THEN it takes the next free hundred (700, then 600 only if free, and so on), skipping 777 and 778.
- WHEN no number is free, THEN the agent refuses at step 1 (REQ-153).
- `list_pages` is the only source of "free".
- A test fails when a registered API page is outside the allowed set or collides with an existing page.

**REQ-156** - Shared pure helpers in adapters  
As an adapter author, I want to draw mosaic charts without copying the sextant table.

- A source adapter may import pure, DOM-free helpers from the modules on one explicit list. The list is: `engine/mosaic.js` (imported as `../engine/mosaic.js`). Nothing else is allowed: no other `engine/` file, no `tools/`, no other adapter, no bare package and no URL.
- The list is written in `.kiro/steering/structure.md` and `.kiro/steering/tech.md`. Adding a module to it needs a spec change, a steering change and a change to the test below, made by a person.
- `engine/mosaic.js` stays pure: it has no imports and no DOM or storage access.
- A test scans every `sources/*.js` for static imports, `export ... from`, dynamic `import()` and `require()`, and fails on any specifier not on the list. A second test proves the scan itself on in-memory sources, one good and several bad.
- The contract checker's old rule "adapter must not import from `engine/`" becomes "adapter may import only the allowed helpers".

**REQ-157** - Kiosk rotation  
As an operator of an office screen, I want a new page to join the rotation without a manual edit.

- WHEN the request asks for the page to be shown in the kiosk rotation, THEN the agent appends the new page number to the end of the `kiosk` array in `pages/100.json`. It never reorders, removes or changes other entries, and never adds a page the request did not ask for.
- The existing kiosk validator still applies: the page file exists, no duplicates, never 777 or 778.
- `docs/kiro-sessions/README.md` tells the operator that each page shows for 20 seconds, so a list of N pages takes 20 N seconds per cycle.

**REQ-158** - Index capacity  
As a visitor, I want the index to list every page, and as a maintainer I want room for more.

- Page 100 keeps rows 0 to 5 (header, mosaic masthead, double-height INDEX title) and rows 16 to 23 (P777 line, rule, help lines, blank, Fastext row). Rows 6 to 15 become the page list: row 6 the column heads, row 7 the rule, rows 8 to 15 the entries.
- The list has two columns. An entry is exactly 20 characters: a space, the three-digit page number, a space and a title of at most 15 characters, padded. A list row holds two entries (left, right). The eight list rows give 16 slots. Eight are used today, so at least six more pages fit.
- `pages/100.json` carries `"listRows": [8, 15]`. Row colour alternates green and cyan by row, as before. The agent fills the first empty slot (left to right, top to bottom) and moves no existing entry.
- `tools/validate-pages.mjs` exports `validateIndex()`. It fails when a list row is not exactly 40 characters of whole entries, when an entry names a page that has no file, when a page appears twice, when a page file other than 777 and 778 is not listed, or when an empty slot comes before a filled one.
- WHEN all 16 slots are used, THEN the agent refuses at step 1 and says the index is full (REQ-153). Growing the index is a person's decision.
- A test adds six synthetic entries to the real page 100 and checks the validator and the 40 × 24 picture.

**REQ-159** - Lost Broadcast line on the new index  
As a player, I want the hidden P777 line to behave as before.

- Row 16 stays the `lostLine` row. The engine still replaces that one row from game state with `indexLostRow()` (NO SIGNAL while locked, LAST BULLETIN ... ON AIR once restored). `engine/lost.js`, `engine/lost-view.js` and `engine/main.js` do not change.
- The validator rejects a `lostLine` that points inside `listRows`, so the list can never overwrite the game line.
- Tests that pinned the old row positions (the row above `lostLine` being blank or `900`) are rewritten to pin the new layout. No test is weakened or skipped.

**REQ-160** - Agent, docs and steering match  
As a future agent, I want one set of rules in every place that states them.

- `.kiro/agents/page-maker.json` keeps the ten step names. Its prompt states REQ-153 to REQ-159: up to three endpoints, the adapter fallbacks, the number rule, the helper list, the kiosk append, the two-column index and the refusals.
- `docs/kiro-sessions/README.md`, `README.md`, `.kiro/steering/structure.md` and `.kiro/steering/tech.md` state the same rules. `README.md` and the older page-from-api requirements carry the real counts (REQ-102 to REQ-129 and REQ-153 to REQ-160: 36 in this spec, 136 in all specs).
- A test fails when the prompt or the docs drop any of these rules.

## Page 610 - DAEJEON TODAY
Added 2026-12-03 from two endpoints, one adapter (`sources/daejeon.js`), in the kiosk rotation:
- https://api.open-meteo.com/v1/forecast?latitude=36.35&longitude=127.38&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&hourly=temperature_2m,precipitation_probability&forecast_days=1&timezone=Asia%2FSeoul
- https://air-quality-api.open-meteo.com/v1/air-quality?latitude=36.35&longitude=127.38&current=european_aqi,pm2_5,pm10&timezone=Asia%2FSeoul

**REQ-161** - Today's weather in Daejeon  
As an office worker, I want the weather in Daejeon on a spare screen, readable from across the room.

- WHEN page 610 is opened, THEN the system SHALL call sources/daejeon.js, which requests both endpoints above concurrently, each with its own 8 second timeout, and show the temperature, the feels-like temperature, a condition word, the humidity and the wind speed now (the temperature in a double-height row).
- The page SHALL show today's high and low, the highest chance of rain today, and sunrise and sunset as local Daejeon times (the endpoints are requested with `timezone=Asia/Seoul`, so the times need no conversion).
- WHEN a value is missing, THEN its field SHALL show `--` and the page keeps its layout.

**REQ-162** - Air quality band  
As an office worker, I want the air quality with a colour and a word, the same bands as page 600.

- WHEN the air-quality endpoint answers, THEN the page SHALL show the European AQI, PM2.5 and PM10 in rows that take the band colour and word of page 600: 0-19 GOOD green, 20-39 FAIR and 40-59 MODERATE yellow, 60-79 POOR, 80-99 V.POOR and 100 and above EXTREME red.
- WHEN the AQI is missing, THEN the rows SHALL be white with `--` and the word `NO DATA`. The band word is always present, so colour is never the only signal.

**REQ-163** - Temperature chart  
As an office worker, I want to see the day's temperature curve at a glance.

- The page SHALL draw the 24 hourly temperatures of today as a bar chart of four rows of sextant cells, built with `bitmapToSextants()` from `engine/mosaic.js` (the only helper import the adapter has), one bar per hour, scaled between the lowest and highest hourly value, with the maximum and minimum printed beside it and an hour axis below.
- WHEN the hourly data is missing, THEN the chart rows SHALL be blank with the text `no hourly data`, and every row stays 40 characters.

**REQ-164** - Each endpoint has its own fallback  
As an office worker, I want the board to keep working when one service is down.

- WHEN an endpoint fails (network error, HTTP error, or a body without the expected data), THEN the adapter SHALL use its last good copy of that endpoint from `localStorage` (`ttl.ep.daejeon.forecast` or `ttl.ep.daejeon.airquality`, value `{ "t", "data" }`, every access in `try/catch`) and show the status word `CACHED`; if there is none, THEN the fields SHALL show `--` and the status word SHALL be `NO DATA`. A live endpoint shows `LIVE`.
- WHEN at least one endpoint gave live data, THEN `fetch()` SHALL resolve `{ bindings, fetchTime, sourceUrl, sourceUrls }`. WHEN both failed, THEN it SHALL resolve `{ bindings: {}, fetchTime: null, sourceUrl, error }` so the engine's page cache and its DATA ERROR page apply. `fetch()` never throws.

**REQ-165** - Layout, sources and rotation  
As a visitor, I want a page that fits the grid, names its sources and takes part in the kiosk rotation.

- The page SHALL be 24 rows of 40 characters, with no sub-pages, no fragment and no concealed text, and the rows SHALL show the host and path of both endpoints with their status words, and `Fetched: {{fetchTime}}`.
- Page 610 SHALL be listed in the first empty slot of `pages/100.json` as `610 Daejeon today` and appended to the end of its `kiosk` array.
## Rules round 3 (2026-12-03): a source that needs a key

A person at the trial screen asked: "Put the auction prices of my market on it." The screen stands in an office at the Daejeon Noeun wholesale produce market in South Korea, and the person reads these numbers every morning. The prices come from the aT wholesale market settlement API on the Korean public data portal. That API needs a secret key and cannot be called from a browser, which conflicts with REQ-117 (no key, browser-side calls only).

Decision: the key stays out of the browser and out of the repository. A GitHub Actions job calls the API with the key from a repository secret, aggregates the rows to market totals per item, and commits one small static file, `data/auction/latest.json`. The site reads that file like any other same-origin file. The site stays static and keyless; the aggregation and the key live in `tools/fetch-auction.mjs`, which the site never loads. Product facts that follow from the request: the data is settled prices of an earlier day, never "today's auction"; only market totals per item are published; the grid shows English names only.

Assumptions made because the request left them open (non-interactive session): the walk back covers today and the 12 days before it (13 dates at most); an item row carries one extra field, `prevKg` (the item's volume on the comparison date), so the movers threshold of 1,000 kg on both dates is exact and not derived from a rounded percentage; an API page that holds fewer rows than its own total count is treated as an API error, because a partial day would give wrong totals; `generatedAt` is the time the file's content was produced and does not change while the content stays the same.

**REQ-229** - A source that needs a key is pre-fetched  
As a maintainer, I want a keyed source to reach the site without a key in the browser.

- A source that needs a key SHALL be fetched by a dev tool in `tools/` with the key read from an environment variable, aggregated to data that is safe to publish, and committed as a static file under `data/<name>/`. The site's adapter reads only that file, same-origin.
- No key, token or secret SHALL appear in `index.html`, `engine/`, `sources/`, `pages/`, `data/`, test fixtures, logs or documentation. `sources/*.js` SHALL contain no `serviceKey`, no `apis.data.go.kr` request and no environment access.
- The `page-maker` agent SHALL refuse to put a key into the browser, a page file, an adapter, a fixture or a log. It builds a page for a keyed source only when that static-file route exists and a person has set it up.

**REQ-230** - The fetch tool  
As a maintainer, I want one command that turns the portal's rows into the published file.

- `tools/fetch-auction.mjs` (Node built-ins only, never loaded by the site) SHALL read the key only from the environment variable `DATA_GO_KR_API_KEY`. It never reads the key from a file, never prints it, never writes it, and replaces it with `[REDACTED]` (also in its percent-encoded form) in every error text.
- It SHALL call `GET https://apis.data.go.kr/B552845/katSale/trades` with `serviceKey`, `returnType=json`, `pageNo=1`, `numOfRows=50000`, `cond[trd_clcln_ymd::EQ]=YYYY-MM-DD` and `cond[whsl_mrkt_cd::EQ]=250003`, one date per request, each with a timeout.
- Options: `--date YYYY-MM-DD` aggregates exactly that date and prints a table to stdout (it writes no file; the table is defined in REQ-244); `--out <file>` (default `data/auction/latest.json`); `--days 12` (how far to walk back).
- Exit codes: 0 when the file was written or is unchanged, 2 when no settled date was found in range (the previous file is kept), 3 on an API error. A missing key is an error with a clear message (exit 3) and writes nothing.
- The tool SHALL find the array of row objects wherever it sits in the JSON envelope. An error body (an error result code, a non-JSON body such as the portal's XML error, or an unrecognised shape) SHALL be an API error (exit 3), not an empty day. An empty day (a recognised success answer with no rows or a total count of 0) SHALL be skipped. A page with fewer rows than its total count SHALL be an API error.
- It SHALL write the file only when its content, ignoring `generatedAt`, differs from the existing file, and write through a temporary file and a rename so a failed run never leaves half a file.

**REQ-231** - Settled date and comparison date  
As the market worker, I want the newest day whose prices are complete, and what it is compared with.

- Settlement is late: today and yesterday are normally empty, one house reports about two days later and the other can take longer. The tool SHALL walk back from today in Korean time, up to `--days` days, and use as the settled date the most recent date on which at least two different produce houses (distinct `corp_cd` among the kept rows) have rows. The comparison date is the next older date that also has two houses. Amended by REQ-243: the two houses are the two codes of the allow-list `PRODUCE_HOUSES`, and the date counts only when both have rows; a third house never makes up for a missing one.
- WHEN no date qualifies, THEN the tool SHALL exit 2 and keep the previous file. WHEN there is a settled date but no comparison date, THEN `compareDate` SHALL be `null` and every change SHALL be `null`.
- The pages SHALL name the settled date and SHALL never describe the data as today's auction.

**REQ-232** - Produce filter and per-item numbers  
As the market worker, I want the same numbers the market's data team would calculate.

- Amended by REQ-243: only rows of the allow-listed produce houses are read at all; the class filter that follows is a second line of defence, because the produce table also holds seafood rows of another house.
- Rows whose class `gds_lclsf_nm` contains 수산 (seafood, fisheries) or 축산 (livestock) SHALL be dropped, and so SHALL rows with `totprc <= 0` or `unit_tot_qty <= 0`, rows whose price per kg (`totprc / unit_tot_qty`) is above 100,000 KRW, and rows without an item name (`gds_mclsf_nm`).
- Per item (rows grouped by `gds_mclsf_nm`, all varieties and grades together): the average SHALL be `sum(totprc) / sum(unit_tot_qty)` in KRW/kg, volume-weighted and never an average of row prices; the high SHALL be the maximum of `hgprc / unit_qty`; the low the minimum of `lwprc / unit_qty`; the volume the sum of `unit_tot_qty` in kg; the amount the sum of `totprc`. A row with no usable `unit_qty` counts toward average, volume and amount but not toward high and low.
- The change SHALL be the average against the comparison date, in percent, and the volume change likewise; `null` where the item is missing on the comparison date or there is no comparison date.
- Check values for 2026-11-27 (both houses, as collected on 2 December 2026; later corrections may shift them slightly): 배추 26 rows, 132,838 kg, 126,448,550 KRW, 952 KRW/kg; 무 26 rows, 113,040 kg, 24,563,000 KRW, 217; 양파 10 rows, 39,175 kg, 49,605,000 KRW, 1,266. `--date 2026-11-27` prints these for a person with the key to compare. Tests use a synthetic fixture only.

**REQ-233** - Aggregates only  
As the market, I want nothing published that identifies a trader.

- `data/auction/latest.json` SHALL contain: `schema`, `market` ("Daejeon Noeun"), `settledDate`, `compareDate`, `generatedAt` (UTC), `source`, `counts` (`rows` kept on the settled date, `items`) and `items` sorted by amount, each `{ ko, en, romanised, avgKrwPerKg, highKrwPerKg, lowKrwPerKg, kg, prevKg, amountKrw, changePct, kgChangePct }`.
- The file SHALL contain no auction house name or code, no origin, no raw row and no field whose name contains `corp`, `plor`, `whsl` or `house`. Hangul SHALL appear only in the `ko` values. A test enforces this on the tool's output and on any committed file.

**REQ-234** - English names, never Hangul on the grid  
As a visitor, I want to read the item names although the teletext font has no Hangul.

- `data/auction/names.json` SHALL map item names (Korean) to English produce names for the items that occur, with a `reviewed` map and a note that every other name is romanised. The tool uses the reviewed English name when there is one and sets `romanised` to `false`. For any other item it uses `romanise()`, a small pure function for the Revised Romanization of Hangul, Title Case, and sets `romanised` to `true`.
- `romanise()` SHALL turn Hangul syllables into ASCII letters, pass ASCII through unchanged, never throw, and drop any other character; a name that is empty after that becomes `Unnamed`. The English name of every item is therefore ASCII.
- The pages SHALL mark a romanised name with a trailing `*` and say `*=romanised` on the page. The grid SHALL never show a Hangul character.

**REQ-235** - Adapter, empty state and credit  
As a visitor, I want the page to work from the static file and to say so when there is none yet.

- `sources/auction.js` SHALL export one async `fetch()` that requests the same-origin file `data/auction/latest.json` with an 8 second timeout and no key, and resolve `{ bindings, fetchTime, sourceUrl }` with `fetchTime` equal to the file's `generatedAt` and `sourceUrl` equal to the portal endpoint the data comes from. It imports nothing, never throws and builds every binding for pages 620 and 621.
- WHEN the file is absent (HTTP 404), empty, or has no settled date or no items, THEN `fetch()` SHALL resolve a normal result whose bindings show `NO SETTLED DATA YET` in the headline and a few plain explanatory rows, with `fetchTime` set to the time of the check. WHEN the request fails (network error, timeout, HTTP error other than 404) or the body is not valid JSON, THEN it SHALL resolve the error form, so the engine's cache and DATA ERROR page apply.
- Both pages declare `credit` for the Korea Public Data Portal and the aT settlement data with the portal link. A licence is written only where the terms were read; the README says "not verified" otherwise.

**REQ-236** - Page 620 DAEJEON AUCTION  
As the market worker, I want each item's average price, change and volume for the settled day.

- Row 1 (double height, yellow on blue) SHALL read `SETTLED <Weekday dd Mon>` and `vs <Weekday dd Mon>` of the comparison date. WHEN there is no comparison date, THEN it says `no earlier day`. Row 3 holds the column heads with the title `DAEJEON AUCTION`.
- Each item row SHALL show the English name (15 columns), the average KRW/kg right-aligned with thousands separators, the change as `▲ 3.2%` (rise, green), `▼ 3.2%` (fall, red) or `= 0.0%` (flat, white), and the volume in tonnes. The arrows U+25B2 and U+25BC exist in the shipped Bedstead font (checked in `fonts/bedstead.otf` and `bedstead.woff2`). A change that is `null` shows `n/a`. The arrow and the percent carry the meaning, so colour is never the only signal.
- The page SHALL rotate through all items, 16 per sub-page, with the `n/m` indicator and HOLD, as page 300 does. One row SHALL say `Settled prices/market totals/public data`. The page SHALL show `Source: apis.data.go.kr` and `Fetched: <time>`.
- WHEN there is no data, THEN the page SHALL show `NO SETTLED DATA YET` in the headline row and an explanation, still 24 rows of 40 characters.

**REQ-237** - Page 621 AUCTION MOVERS  
As the market worker, I want to see what moved most.

- The page SHALL list the five largest rises and the five largest falls in average price, only for items with at least 1,000 kg on both dates (the page states the threshold), each row with the name, the average KRW/kg, the arrow and percent, and a bar built with `engine/mosaic.js` whose length is proportional to the size of the change among the ten shown.
- WHEN fewer than five items rose or fell, THEN the remaining rows say `-- none --`. The same settled-date line, the `Settled prices/market totals/public data` row, the source row and the fetch row as page 620 are shown. WHEN there is no data, THEN it says `NO SETTLED DATA YET`.

**REQ-238** - Index, kiosk rotation and kiosk log  
As a passer-by, I want the pages to turn up on the kiosk screen.

- Pages 620 and 621 SHALL be listed in the first empty index slots of `pages/100.json` (`620 Auction prices`, `621 Auction movers`) and appended to the `kiosk` array (620 right after 610, then 621). `auction` SHALL have a slot in `SOURCE_ORDER` of `engine/kiosk-log-view.js`.
- `data/auction/latest.json` SHALL be listed with the recorded files that are allowed in the repository (it is re-recorded by the workflow of REQ-239).

**REQ-239** - The scheduled workflow  
As a maintainer, I want the file kept up to date without any computer of mine.

- `.github/workflows/auction.yml` SHALL run on a schedule three times a day at about 07:00, 12:00 and 18:00 Korea time (cron in UTC: `0 22 * * *`, `0 3 * * *`, `0 9 * * *`) and on `workflow_dispatch`, with `permissions: contents: write`, on Node 22, using only `actions/checkout@v4` and `actions/setup-node@v4`.
- It SHALL run `node tools/fetch-auction.mjs` with the secret `DATA_GO_KR_API_KEY` as an environment variable. WHEN the secret is missing or empty, THEN the job SHALL fail with a clear message before the tool runs and not touch the file. Exit code 2 of the tool is a notice, not a failure; exit code 3 fails the job.
- WHEN `data/auction/latest.json` changed, THEN the job SHALL commit only that file with a bot identity and push (after `git pull --rebase`). The workflow never echoes a URL or the key.

**REQ-240** - Docs, steering and agent match  
As a future agent, I want every place that states the rules to say the same thing.

- `README.md` (pages table, "Data sources and licences", a short "Sources that need a key" paragraph), `.kiro/steering/structure.md` and `tech.md`, the `page-maker` prompt, the skill `add-teletext-page`, the Power copies of the skill and the steering files, and `docs/kiro-sessions/LOG.md` SHALL state this round. The Facts table equals `node tools/count-facts.mjs`.
- A test fails when the prompt or the skill drops the rule that a key never goes into the browser.

**REQ-241** - No user folder in the docs  
As a person who publishes the repository, I want no local account name in it.

- No text file under `docs/` SHALL contain a drive-letter path into a user folder (`C:\Users\...`, also with `/`). The Power entry of `docs/kiro-sessions/LOG.md` uses the relative form `kiro-cli powers install powers/teletext-page-author`. A test scans `docs/`.

**REQ-242** - Tests need neither the network nor the key  
As a contributor, I want the suite to run anywhere.

- No test or fixture SHALL need the network or `DATA_GO_KR_API_KEY`. Tests of the tool use a synthetic fixture (the two house codes of REQ-243 and a third invented code, invented items and numbers) and an injected `fetch`; the one process test of the command line runs without the variable and expects the "no key" exit. A test fails when sources/, pages/, engine/, a test file or a fixture mentions the key parameter `serviceKey`, apart from the tool and its own test.

## Rules round 3, amendment 1 (2026-12-03): the first real run, two defects and a note from the screen

The first real run of `.github/workflows/auction.yml` with the repository secret committed `data/auction/latest.json` (settled date 2026-12-02, 531 rows, 154 items). Reading it showed two defects in the tool, and the person at the trial screen reported a third problem in how times are shown. The defects are in REQ-231 and REQ-232 as written above; this section changes them, and the sentences of those two requirements that it replaces are marked "Amended by REQ-243" in place.

Findings, each read in the committed file before this section was written:

- Seafood sits in the produce table. Items such as 게 (crab) and 오징어 (squid) at 60,000 KRW/kg and more are in the file, because the fisheries house reports rows whose class name is not the seafood class the filter looks for. That house also counted as a "second house", so the tool picked 2026-12-02, a day on which one produce house had reported, and the volumes look halved.
- The market's data team keeps the rows of the two produce auction houses and ignores every other house. The tool now does the same, by an allow-list of house codes taken from the public API (`corp_cd`).
- The screen showed `Fetched: 2026-12-03T08:26:38Z`. A person read the date, the letter T and the time as one run of characters, and the time was in UTC, not in the viewer's time zone.

**REQ-243** - Only the two produce auction houses count  
As the market worker, I want the volumes and prices of the two produce houses and nothing else.

- `tools/fetch-auction.mjs` SHALL hold one constant, `PRODUCE_HOUSES`, with the house codes `25000301` and `25000302` (`corp_cd` of market 250003, taken from the public API). No house name SHALL appear in the tool, a test, a fixture, the data file or any document. Amended by REQ-243: the "two different produce houses" of REQ-231 are these two codes.
- A row whose `corp_cd` is not in the allow-list SHALL be dropped before any other test of the row. The class filter of REQ-232 stays as a second line of defence for the rows of the allow-listed houses.
- The settled date SHALL be the most recent date on which both codes have rows that survive the filters, and the comparison date the next older date with both. A date on which only one of the two has rows is skipped for both purposes, whatever any other house reported that day.
- The test fixture SHALL contain a third house whose rows carry a produce class name and seafood prices (these must be ignored), and a day on which one produce house and the third house have rows (this day must be skipped). Both tests SHALL fail on the previous tool.
- `data/auction/latest.json` is re-recorded by the next run of the workflow; this amendment does not edit it by hand.

**REQ-244** - One aggregation path, and a table for one day  
As a maintainer who holds the key, I want to compare the tool's numbers for one day with the market's own figures.

- `--date YYYY-MM-DD` SHALL print the aggregate table of that date and write no file (amends REQ-230). The table lists the 15 items with the largest amount, one row each with the item name, the number of rows, kg, amount in KRW and the volume-weighted average in KRW/kg, with thousands separators. The first line names the date, the number of kept rows and the number of items. Nothing else is printed: no house code, no origin, no raw row, no URL, no key.
- The rows of a normal run and of a `--date` run SHALL come from the same functions: one function reads a day (request, body check, `aggregateDay`), and both modes call it. A test fails when the tool has a second call of `aggregateDay`. For the same fixture date the table equals the item totals of the file a normal run writes.

**REQ-245** - A verification run in the workflow  
As a maintainer, I want to run that comparison on GitHub without exposing the data or touching the file.

- `.github/workflows/auction.yml` SHALL have a `workflow_dispatch` input `date` (a string, not required, described as YYYY-MM-DD). WHEN it is set, THEN the job SHALL run `node tools/fetch-auction.mjs --date "$AUCTION_DATE"`, where the value reaches the shell through an environment variable and never through `${{ }}` inside the command, print the table to the job log and append it to the job summary, and SHALL NOT run the normal fetch step and SHALL NOT commit.
- WHEN the input is empty or the run is scheduled, THEN the job SHALL behave as before. The secret keeps its single route: an environment variable of the steps that call the tool.
- The tool rejects a value that is not a real calendar date before any request.

**REQ-246** - More English names  
As a visitor, I want common produce items in English, not in romanised Korean.

- `data/auction/names.json` SHALL map to an English name every produce item of the committed `data/auction/latest.json` for which the name is certain. An item that is not certain stays out of the file and is shown romanised with `*`. A seafood item is not added.
- Every English name is ASCII and at most 15 characters, as before. A test pins the names added in this amendment and the rule that `호박` is no longer romanised.

**REQ-247** - Times the viewer can read, in the viewer's time zone  
As a visitor, I want a time on the screen to look like the clock in the header and to be in my own time zone.

- Every page that shows a fetch or settlement time (200, 300, 400, 500, 600, 610, 620, 621, the restored page 777, and the snapshot marker row) SHALL show it as `DDMon HH:MM +hh:mm` in the viewer's local time, for example `Fetched: 03Dec 17:26 +09:00`, within 40 cells. The ISO value stays the stored and cached value; only the drawing changes. A value that cannot be read as a time is shown unchanged.
- A pure module `engine/local-time.js` (no imports) SHALL make the string, from local time with the offset of that moment, never from UTC. The snapshot marker SHALL name the local date.
- Page 900 SHALL show the full ISO value of the last fetch of the page it describes, on the row under the page number, so the machine form stays available.
- The MCP tool `render_page` SHALL keep drawing the value it is given, unchanged, so that its output is the same on every call (REQ-222 stays true for the header). Amended by REQ-254 (2026-12-03): a fetch time is drawn with the site formatter, in +00:00 unless `tz` is passed; the output is still the same on every call.

**REQ-248** - Records  
As a reader, I want this amendment in every place that states the rules.

- The spec records (this section, the design section, T-209 to T-216, the count lines), `README.md` (Facts table, "Sources that need a key", "Data sources and licences" wording that mentions the settled date), the steering files and their Power copies, `docs/kiro-sessions/LOG.md` and `docs/kiro-sessions/README.md` SHALL state it. The README Facts table equals `node tools/count-facts.mjs`.
- `docs/kiro-sessions/README.md` SHALL have a section for what a person at the screen found, with two entries: the F5 key (answered in Round 2, REQ-166 to REQ-181) and the time format of this amendment.
