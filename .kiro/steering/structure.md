# Project structure

```
teletext-live/
├── index.html              # Single entry point; loads engine/main.js as a module
├── style.css               # Grid layout, teletext palette, font stack, animations
├── README.md               # Usage, judges' notes, page table, requirement counts
├── LICENSE
├── engine/
│   ├── main.js             # Boot: reads URL hash / keypress, dispatches page loads
│   ├── renderer.js         # Turns a resolved page object into DOM grid cells
│   ├── navigator.js        # Three-digit input FSM, rolling-counter animation, HOLD/REVEAL state
│   ├── clock.js            # Live header clock (hh:mm:ss, weekday dd mon)
│   ├── cache.js            # localStorage read/write helpers, keyed by source name
│   ├── scaler.js           # Scales #tt-grid to the viewport, keeping the 40:24 aspect
│   ├── timers.js           # Page-scoped timer registry; cancelAll() on navigation (pure, no DOM)
│   ├── lost.js             # The Lost Broadcast game state: fragments, restore code, state machine (pure, no DOM)
│   └── lost-view.js        # Builds pages 777/778 and the page-100 line from lost.js state
├── pages/
│   ├── 100.json            # Index
│   ├── 101.json            # About
│   ├── 200.json            # Weather
│   ├── 300.json            # Earthquakes (declares sub-pages)
│   ├── 400.json            # Currency
│   ├── 500.json            # ISS
│   ├── 777.json            # The Lost Broadcast (view: "lost")
│   ├── 778.json            # Lost Broadcast reset (view: "lost")
│   └── 900.json            # Meta / source viewer
├── sources/
│   ├── weather.js          # Open-Meteo adapter
│   ├── earthquakes.js      # USGS GeoJSON adapter
│   ├── currency.js         # Frankfurter API adapter
│   └── iss.js              # Where The ISS At adapter
├── test/
│   ├── grid-invariant.js   # Property-based: every rendered page is 40 × 24
│   ├── renderer.test.js    # Unit: padding, truncation, colour codes
│   ├── sources.test.js     # Unit: adapter response shapes, error paths
│   ├── fixes-round2.test.js # Regression: navigation token and round-2 fixes
│   ├── fixes-round3.test.js # Regression: timer registry, sub-page rotation, round-3 fixes
│   ├── lost.test.js        # Unit: game state machine, storage, restore code, fragment placement, review fixes
│   └── smoke.sh            # Optional: start a local server and curl every page (needs python3, curl)
├── tools/
│   ├── validate-pages.mjs  # Schema, 40 × 24 and Lost Broadcast cross-checks for pages/*.json
│   ├── serve.cjs           # Minimal static file server for smoke testing
│   └── hooks/              # Kiro CLI agent hook scripts (Node only, no dependencies)
│       ├── lib.mjs         # Shared helpers: run commands, append to FIRINGS.log
│       ├── session-start.mjs # SessionStart: branch, git status, unchecked tasks
│       ├── post-write.mjs  # PostToolUse: validator or tests after a write
│       └── stop.mjs        # Stop: one-line validator + test summary
└── .kiro/
    ├── agents/
    │   └── teletext-dev.json # Kiro CLI agent that wires the tools/hooks scripts
    ├── hooks/              # Kiro IDE hooks (*.json, v1 format, not yet fired) and FIRINGS.log, the CLI hook firing record
    ├── specs/
    │   ├── teletext-live/  # requirements.md, design.md, tasks.md
    │   └── lost-broadcast/ # requirements.md, design.md, tasks.md
    └── steering/           # product.md, structure.md, tech.md
```

## Hard rules

- **Every row is exactly 40 columns, every page exactly 24 rows.** The renderer pads short rows with spaces and truncates long rows. This invariant is enforced by a property-based test on every page file.
- One JSON file per page in `/pages/`. One ES module per data source in `/sources/`. No file does both jobs.
- No file imports from outside its own layer boundary: `engine/` may import from `sources/` and `cache.js`; `pages/*.json` are data only. The restore code is defined once, in `engine/lost.js`; pages repeat only the fragment text and the validator cross-checks it.
- `index.html` has no inline scripts. All JS enters via `<script type="module" src="engine/main.js">`.
- No generated or compiled artefacts are committed. The repo root contains only source files, README, LICENSE, `tools/` and this `.kiro/` directory.

## Naming conventions

- Page files: three-digit number, e.g. `300.json`. Sub-pages declared inside the file, not as separate files.
- Source modules: lowercase name matching the `source` field in page JSON, e.g. `"source": "earthquakes"` → `sources/earthquakes.js`.
- CSS custom properties for colours: `--tt-black`, `--tt-red`, `--tt-green`, `--tt-yellow`, `--tt-blue`, `--tt-magenta`, `--tt-cyan`, `--tt-white`.
- Grid cells: `<span class="tt-cell" data-fg="cyan" data-bg="black" data-flash="false">`.
