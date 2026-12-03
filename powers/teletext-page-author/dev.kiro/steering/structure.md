# Project structure
��   ������ reveal-rerender.test.js # REQ-213: a reveal toggle redraws every live page (200-610) from the bindings last drawn, fresh and cached, on every sub-page

```
teletext-live/
├── index.html              # Single entry point; loads engine/main.js as a module
├── style.css               # Grid layout, teletext palette, @font-face, bezel, CRT overlay, animations
├── README.md               # Usage, judges' notes, page table, requirement counts
├── LICENSE
├── .github/
│   ├── workflows/auction.yml # Scheduled (3 x a day) and manual: runs tools/fetch-auction.mjs with the secret DATA_GO_KR_API_KEY and commits data/auction/latest.json when it changed (a guard step fails the job if any other file changed)
│   └── workflows/test.yml  # CI: validator + the one test command on push and pull_request (ubuntu, windows, Node 22); only checkout and setup-node at v4
├── .gitattributes          # Forces LF for text files on every platform, marks fonts and images binary (tests compare bytes)
├── fonts/
│   ├── bedstead.woff2      # Bedstead 3.261 (CC0), one-off WOFF2 repack of the otf; loaded first
│   ├── bedstead.otf        # Bedstead 3.261, unmodified download
│   └── LICENSE-bedstead.txt # CC0-1.0 statement, source URL, how the woff2 was made
├── engine/
│   ├── mosaic.js           # 2x3 sextant mosaic helper: bitmap <-> characters, noise rows (pure, no imports)
│   ├── display.js          # URL/display options: ?crt=, ?kiosk=1, stored CRT choice (pure, no DOM)
│   ├── seek.js             # Header page-number roll while a page loads (timers injected, no DOM)
│   ├── caption.js          # Kiosk caption strip text: ?caption sanitising (control and bidi characters, 120 code points) and the next-page label (pure, no DOM, no imports)
│   ├── kiosk.js            # Kiosk rotation and pause logic (timers and clock injected, no DOM)
│   ├── kiosk-log.js        # Kiosk run log: counters in one localStorage key, visible-time heartbeat, byte classes (pure, clock and storage injected)
│   ├── kiosk-log-view.js   # Kiosk log runtime (heartbeat, visibility, resource observer) and page 910 bindings; nothing global
│   ├── build-status-view.js # Page 920 model: parses data/build-status.json, builds the 40 x 24 page and its colours (pure, no DOM)
│   ├── snapshot.js         # Fallback order live > cache > bundled snapshot; marker row cells (pure, no DOM)
│   ├── main.js             # Boot: reads URL hash / keypress, dispatches page loads
│   ├── renderer.js         # Turns a resolved page object into DOM grid cells
│   ├── navigator.js        # Three-digit input FSM, rolling-counter animation, HOLD/REVEAL state
│   ├── clock.js            # Live header clock (hh:mm:ss, weekday dd mon)
│   ├── local-time.js       # formatLocalTime(): a fetch or settlement time as DDMon HH:MM +hh:mm in the viewer's local time; isoSourceRow() for page 900 (pure, no imports)
│   ├── header-time.js      # Header date/time segment and stampHeaderTime(): renderPage writes the current time into row 0 on every render (pure, no imports)
│   ├── cache.js            # localStorage read/write helpers, keyed by source name
│   ├── scaler.js           # Scales the 40 x 24 grid into the 4:3 picture area (computeScale is pure)
│   ├── timers.js           # Page-scoped timer registry; cancelAll() on navigation (pure, no DOM)
│   ├── credit.js           # Credit line under the picture: credit validation and footer builder (pure, document passed in, no imports)
│   ├── lost.js             # The Lost Broadcast game state: fragments, restore code, state machine (pure, no DOM)
│   └── lost-view.js        # Builds pages 777/778 and the page-100 line from lost.js state
├── pages/
│   ├── 100.json            # Index: two-column page list (listRows), kiosk rotation list, P777 line (lostLine)
│   ├── 101.json            # About
│   ├── 110.json            # What is this screen? (static explainer, in the kiosk rotation after 100)
│   ├── 200.json            # Weather
│   ├── 300.json            # World earthquakes (declares sub-pages)
│   ├── 400.json            # Currency
│   ├── 500.json            # ISS
│   ├── 600.json            # Air quality (Open-Meteo)
│   ├── 610.json            # Daejeon today: forecast + air quality + mosaic chart (two endpoints)
│   ├── 620.json            # DAEJEON AUCTION: settled prices per item, sub-pages of 16 (source: auction)
│   ├── 621.json            # AUCTION MOVERS: five rises and five falls with a mosaic bar (source: auction)
│   ├── 777.json            # The Lost Broadcast (view: "lost")
│   ├── 778.json            # Lost Broadcast reset (view: "lost")
│   ├── 910.json            # KIOSK LOG: static layout drawn by the engine from kiosk-log-view.js (view: "kiosklog"), not in the kiosk rotation
│   ├── 920.json            # BUILD STATUS: static layout drawn by the engine from build-status-view.js (view: "buildstatus"), not in the kiosk rotation
│   └── 900.json            # Meta / source viewer
├── sources/
│   ├── weather.js          # Open-Meteo adapter
│   ├── earthquakes.js      # USGS GeoJSON adapter
│   ├── currency.js         # Frankfurter API adapter
│   ├── iss.js              # Where The ISS At adapter
│   └── airquality.js       # Open-Meteo air quality adapter (page 600)
│   └── daejeon.js          # Open-Meteo forecast + air quality adapter for Daejeon (page 610, two endpoints)
│   └── auction.js          # Reads data/auction/latest.json (same origin, no key) for pages 620 and 621; NO SETTLED DATA YET state
├── test/
│   ├── grid-invariant.js   # Property-based: every rendered page is 40 × 24
│   ├── renderer.test.js    # Unit: padding, truncation, colour codes
│   ├── sources.test.js     # Unit: adapter response shapes, error paths
│   ├── fixes-round2.test.js # Regression: navigation token and round-2 fixes
│   ├── fixes-round3.test.js # Regression: timer registry, sub-page rotation, round-3 fixes
│   ├── lost.test.js        # Unit: game state machine, storage, restore code, fragment placement, review fixes
│   ├── mcp.test.js         # The teletext-screen MCP server over real stdio, agent and registration wiring
│   ├── pages-from-api.test.js # Page contract checker + API_PAGES registry for pages made by page-maker
│   ├── ci-credit.test.js   # Workflow, README badge and test command, credit.js, footer, credit field and validator rules
│   ├── mosaic.test.js      # Unit: all 64 sextant patterns, bitmap round trip, noise rows
│   ├── authentic-display.test.js # Font, masthead, map, frame, scaler, header roll, flash, CRT, kiosk, wording
│   ├── round2.test.js      # Round 2: keys, kiosk log, page 910, snapshots, skill, records
│   ├── properties.test.js  # Seeded property tests (no packages): renderer 24 x 40, mosaic, latLonToCell; prints the seed on failure
│   ├── consistency.test.js     # Records: LF line endings, README Facts table equals tools/count-facts.mjs, hook-claim wording, data attribution, steering up to date
│   ├── explain-round.test.js # Round 3: caption sanitising and layout class names, kiosk next()/dueAt(), page 110, README example, spec records
│   ├── records-round.test.js # Records round: transcripts, refusal record, CI wording, hook classes, page 910 scope, API body sizes, placeholder dots, credit size, wording
│   ├── build-status.test.js  # Round 4: status writer, hook wiring, page 920 in every state, refresh
│   ├── try.test.js           # Round 4: tools/mcp/try.mjs over a real subprocess
│   ├── wording.test.js       # Round 4: wording sweep kept (no only/first claims, no unqualified timings, no savings claims, one limits sentence)
│   ├── header-clock.test.js # REQ-222: every page, sub-page and system page shows the current time in row 0 from the first frame; the MCP tool keeps a fixed placeholder clock
│   ├── local-time.test.js  # Rules round 3 amendment 1: local time on every page, the snapshot marker, 777 and the ISO row of page 900
│   ├── trial-round.test.js # Trial round: world earthquakes wording, fullscreen text on pages 101/110 and the README, docs/TRIAL.md, transcripts 18-23 and their index
│   ├── auction-tool.test.js # Rules round 3: the fetch tool from a synthetic fixture (filter, weighted average, dates, aggregates only, romanisation, key handling, exit codes)
│   ├── auction-pages.test.js # Rules round 3: sources/auction.js, pages 620 and 621, font glyphs, index and kiosk
│   ├── auction-workflow.test.js # Rules round 3: the workflow file and the docs that state the round
│   ├── consistency-round2.test.js # Consistency round 2: LOG dates and wording, page 920 session line and legend, render_page fetch row and tz, licence table, After-the-deadline section and the workflow guard (run in a scratch repo), property-test counts
│   ├── fixtures/           # Recorded API sample responses, one per generated page
│   └── smoke.sh            # Optional: start a local server and curl every page (needs python3, curl)
├── data/
│   ├── auction/            # latest.json (market totals per item, written by the auction workflow from tools/fetch-auction.mjs) and names.json (reviewed English names)
│   ├── snapshots/          # <source>.json: bundled last-good result per adapter, shown only with its SNAPSHOT marker (recorded by tools/refresh-snapshots.mjs)
│   └── build-status.json  # Latest hook results (written by tools/hooks/status.mjs), read by page 920; on the public site the state at the last commit
├── docs/
│   └── kiro-sessions/      # docs/kiro-sessions/: README (add a page in one command), LOG.md (5 lines per page-maker run), transcripts/ (prompts and raw CLI output of sessions 01-23, with an honest index; the first seven sessions of 2026-12-01 and session 24 are not recorded), TRIAL.md (what people at the one real screen found, what changed, requirement ids)
├── powers/teletext-page-author/ # Kiro Power (Agent Plugins format): plugin.json, mcp.json, dev.kiro/INSTRUCTIONS.md, and byte-for-byte copies of the add-teletext-page skill and the three steering files (test/power-audit.test.js compares them); install with kiro-cli powers install
├── tools/
│   ├── validate-pages.mjs  # Schema, 40 × 24 and Lost Broadcast cross-checks for pages/*.json
│   ├── count-facts.mjs         # Dev tool: prints the repo facts as JSON (specs, requirements, tasks, tests, pages, hooks, agents, MCP tools, skills, FIRINGS.log, commits); the README Facts table must equal it
│   ├── fetch-auction.mjs   # CI tool (Node built-ins, key from DATA_GO_KR_API_KEY only): portal rows to data/auction/latest.json; --date prints one day; never loaded by the site
│   ├── refresh-snapshots.mjs # Dev tool: re-record data/snapshots/<source>.json with the real adapters (--fixtures for recorded samples)
│   ├── serve.cjs           # Minimal static file server for smoke testing
│   ├── mcp/
│   │   └── teletext-screen.mjs # MCP server (stdio, Node built-ins only): list_pages, render_page, validate_page, probe_api
│   │   └── try.mjs             # Runs the real MCP exchange and render_page call from a terminal: node tools/mcp/try.mjs 610 [--verbose] [--fetch]
│   └── hooks/              # Kiro CLI agent hook scripts (Node only, no dependencies)
│       ├── lib.mjs         # Shared helpers: run commands, append to FIRINGS.log
│       ├── session-start.mjs # SessionStart: branch, git status, unchecked tasks
│       ├── post-write.mjs  # PostToolUse (write tool only): validator or tests after a write
│       ├── status.mjs      # Pure nextStatus + writeBuildStatus (clock and fs injected): writes data/build-status.json after every hook run, never fails a hook
│       └── stop.mjs        # Stop: validator + full tests at the end of every turn (the safety net); one-line summary
└── .kiro/
    ├── agents/
    │   ├── teletext-dev.json # Kiro CLI agent that wires the tools/hooks scripts
    │   └── page-maker.json   # Kiro CLI agent: one live page from one public API (uses the MCP server)
    ├── skills/
    │   └── add-teletext-page/SKILL.md # Agent Skill: add a page by hand (40 x 24, JSON skeleton, adapter contract, validation)
    ├── settings/
    │   └── mcp.json        # .kiro/settings/mcp.json: workspace MCP registration of teletext-screen
    ├── hooks/              # Kiro IDE hooks (*.json, v1 format: validate-pages, run-tests-on-engine-save, spec-sync-on-task-change; registered and enabled in the IDE 2026-12-03, validate-pages fired once there, the other two not yet; see docs/kiro-sessions/IDE.md) and FIRINGS.log, the CLI hook firing record
    ├── specs/
    │   ├── teletext-live/  # requirements.md, design.md, tasks.md
    │   ├── lost-broadcast/ # requirements.md, design.md, tasks.md
    │   ├── page-from-api/  # requirements.md, design.md, tasks.md (page-maker machinery and per-page entries)
    │   └── authentic-display/ # requirements.md, design.md, tasks.md (font, mosaics, frame, CRT, kiosk)
    └── steering/           # product.md, structure.md, tech.md
```

## Hard rules

- **Every row is exactly 40 columns, every page exactly 24 rows.** The renderer pads short rows with spaces and truncates long rows. This invariant is enforced by a property-based test on every page file.
- One JSON file per page in `/pages/`. One ES module per data source in `/sources/`. No file does both jobs.
- Dev-only tooling in `tools/` may import from `engine/`, `sources/` and `pages/`; nothing in the site imports from `tools/`. `tools/mcp/` servers are stdio, dependency-free Node modules and are read-only.
- No file imports from outside its own layer boundary: `engine/` may import from `sources/` and `cache.js`; `sources/*.js` import nothing except the allowed pure helpers listed below; `pages/*.json` are data only. The restore code is defined once, in `engine/lost.js`; pages repeat only the fragment text and the validator cross-checks it.
- **Allowed adapter helpers (explicit list).** A source adapter may import pure, DOM-free helpers only from these modules: `engine/mosaic.js` (as `../engine/mosaic.js`). Any other import in `sources/*.js` (another `engine/` file, `tools/`, another adapter, a package, a URL) fails `test/pages-from-api.test.js`. Extending the list is a person's decision: change this list, `tech.md`, the spec and the test together.
- **Line endings.** Text files are LF in the repository and in every checkout (.gitattributes: `* text=auto eol=lf`; fonts and images are binary). Tests compare file contents, so a CRLF checkout fails them. A new binary type needs a line in .gitattributes.
- **Counts come from one script.** 
ode tools/count-facts.mjs prints the facts (specs, requirements, tasks, tests, pages, hooks, agents, MCP tools, skills, FIRINGS.log lines, commits). Every number in the README "Facts" table must equal it; 	est/consistency.test.js checks.
- **What the hooks see.** The CLI PostToolUse hook (matcher write) fires only for files written with the agent's write tools. A file created or changed through a shell command (echo >, 
ode -e, a script) is not seen and has no line in .kiro/hooks/FIRINGS.log. The Stop hook runs the validator and the full tests at the end of every turn and is the safety net for those files.
- **Build status.** `tools/hooks/status.mjs` writes `data/build-status.json` after every hook run. A failed write never fails a hook. `TTL_BUILD_STATUS` redirects the file in tests. Page 920 (`view: "buildstatus"`) re-reads it every 3 s through `engine/timers.js` and says on the page that the public site shows the state at the last commit.
- **Keyed sources.** A source that needs a key never reaches the browser. `tools/fetch-auction.mjs` (dev/CI only) reads the key from the environment variable `DATA_GO_KR_API_KEY`, never prints or writes it, and writes `data/auction/latest.json` with market totals per item and nothing else (no auction house, no origin, no raw row, Hangul only in item names). `.github/workflows/auction.yml` runs it three times a day with the repository secret and commits the file when it changed. `sources/auction.js` reads that file. No file under `engine/`, `sources/`, `pages/`, `data/` or `test/fixtures/` mentions the key parameter.
- **Caption strip.** `index.html` has `<div id="tt-caption">` between the frame and the credit footer, shown only under `body.tt-kiosk`, in the system UI font, outside the grid. `engine/main.js` writes it with `textContent` only. Its height is `--tt-caption-h` in `style.css`, subtracted in the picture budget like `--tt-credit-h`.
- **Credit line.** `index.html` has `<footer id="tt-credit">` after the frame, outside the grid. Pages with a live source (and 777) declare `credit` in their JSON; `engine/credit.js` validates and renders it; the validator fails a live page without one. The height is reserved in `style.css` (`--tt-credit-h`), so it never overlaps the picture.
- **Multi-endpoint pages.** A page may combine up to three endpoints, always through one adapter module (one `source`). Each endpoint has its own timeout and fallback (see `.kiro/specs/page-from-api/`, REQ-154).
- **Page numbers for generated pages:** any free number 600-799 except 777 and 778, grouped by topic in steps of 10 (600, 610, 620 ...), never renumbering existing pages.
- **Index capacity.** `pages/100.json` lists pages in two columns in rows 8-15 (`listRows`), 16 slots, filled in order. The P777 line (`lostLine`, row 16) is never part of the list.
- `index.html` has no inline scripts. All JS enters via `<script type="module" src="engine/main.js">`.
- No generated or compiled artefacts are committed. The repo root contains only source files, README, LICENSE, `fonts/`, `data/`, `docs/`, `powers/`, `tools/` and this `.kiro/` directory. The exceptions to "no generated artefacts" are `fonts/bedstead.woff2`, a recorded one-off repack of the shipped otf, `data/snapshots/*.json`, recorded adapter results that `tools/refresh-snapshots.mjs` re-records, and `data/build-status.json`, the latest hook results that the three CLI hook scripts re-record after every run (page 920 reads it), and `data/auction/latest.json`, the market totals that `.github/workflows/auction.yml` re-records (pages 620 and 621 read it). The engine shows a snapshot only when the live source fails and no cached copy exists, always with its marker row (REQ-175 to REQ-177).

## Naming conventions

- Page files: three-digit number, e.g. `300.json`. Sub-pages declared inside the file, not as separate files.
- Source modules: lowercase name matching the `source` field in page JSON, e.g. `"source": "earthquakes"` → `sources/earthquakes.js`.
- CSS custom properties for colours: `--tt-black`, `--tt-red`, `--tt-green`, `--tt-yellow`, `--tt-blue`, `--tt-magenta`, `--tt-cyan`, `--tt-white`.
- Grid cells: `<span class="tt-cell" data-fg="cyan" data-bg="black" data-flash="false">`.
