# Kiro sessions: add a page in one command

Teletext Live can grow a new page from public, keyless, CORS-enabled JSON APIs: one endpoint, or up to three combined on one page. You name the API or APIs. The `page-maker` agent probes it, writes the adapter, the page, the tests and the docs, and checks the 40 × 24 picture before it stops. This folder explains the run and holds its record.

Spec: `.kiro/specs/page-from-api/` (REQ-102 to REQ-129 and REQ-153 to REQ-160 and REQ-161 to REQ-165, tasks T-79 to T-94, T-114 to T-120 and T-121 to T-125). The rules of "Rules round 2" (2026-12-03) came from the agent's first refusal, a request for a "DAEJEON TODAY" page (see `LOG.md`).

## One command

Run it from the repo root, with `kiro-cli` 3.x logged in:

```bash
kiro-cli chat --v3 --agent page-maker --no-interactive --require-mcp-startup --trust-all-tools "Add a page from https://api.example.org/v1/thing showing the current value and its unit"
```

- `--agent page-maker` loads `.kiro/agents/page-maker.json`.
- `--no-interactive` runs once and exits. Nobody can approve tool calls, so `--trust-all-tools` is required. It also approves the hook confirmations, which `--trust-tools` cannot (Kiro headless docs).
- `--require-mcp-startup` stops the run with exit code 3 if the `teletext-screen` server does not start. Without the flag the agent would run blind.
- Use an interactive session if you want to approve each step: `kiro-cli chat --v3 --agent page-maker`.

The prompt should hold the URL (or up to three URLs) and a short note about what to show. A real request is a short paragraph; the prompts of past runs are in `transcripts/`. Add "and add it to the kiosk rotation" if the page should join the rotation. The agent picks the page number and source name.

## What the agent does

It follows ten steps, written into its prompt: probe the API, append requirements and tasks to `.kiro/specs/page-from-api/`, write `sources/<name>.js`, write `pages/<NNN>.json`, look at the picture with `render_page`, add tests and a recorded fixture, add the page to `pages/100.json` and the README table, leave the Lost Broadcast alone, run the validator and all tests, and append five lines to `LOG.md`.

### Rules the agent follows (round 2)

- **Several endpoints.** One page may combine up to three endpoints, always through one adapter module with one `fetch()`. The agent probes each endpoint. Each request has its own timeout (8 s at most, run concurrently). Each endpoint has its own fallback: live data, then the adapter's last good copy of that endpoint in `localStorage` (`ttl.ep.<source>.<endpoint>`), then per-field fallback text. The page shows `LIVE`, `CACHED` or `NO DATA` per endpoint. A dead endpoint never blanks the page. When every endpoint fails, the engine's whole-page cache and then its DATA ERROR page apply.
- **Page numbers.** Any free number from 600 to 799 except 777 and 778, grouped by topic in steps of 10 (a second air-quality page next to 600 becomes 610). A new topic takes the next free hundred. Existing pages are never renumbered.
- **Shared helpers.** An adapter may import only `engine/mosaic.js` (for charts and maps in sextant cells). A test scans `sources/*.js` and fails on any other import.
- **Kiosk.** If the request asks for it, the agent appends the page number to the `kiosk` array in `pages/100.json`. Each page shows for 20 seconds, so a list of N pages takes 20 × N seconds per cycle.
- **Index.** Page 100 lists pages in two columns, rows 8 to 15 (`listRows`), 16 slots. The agent writes the new entry into the first empty slot and moves nothing. The P777 line (row 16) is not part of the list.

It refuses, before writing any page file, when an endpoint needs a key, sends no `Access-Control-Allow-Origin` header, does not return JSON, or returns more than 200 kB; when the request needs more than three endpoints; when no page number from 600 to 799 is free; and when all 16 index slots are used. It tells you which condition failed, and appends a `REFUSED:` entry to `LOG.md`. It never asks for a key and never adds a proxy.

## What the MCP server does during a run

`tools/mcp/teletext-screen.mjs` is a dependency-free Node server (MCP over stdio), registered in `.kiro/settings/mcp.json`. All four tools are read-only. To run its render_page call without Kiro: `node tools/mcp/try.mjs 610` (by default it draws the bundled snapshot of the page's source; `--fetch` uses the live adapter, `--raw` keeps the placeholders, `--verbose` prints the request). What the agent can and cannot read of the picture is described once, in the main README.

| Tool | Use in the run |
|------|----------------|
| `probe_api {url}` | Step 1. One GET (8 s timeout, 200 kB cap, sends an `Origin` header). Returns status, CORS header, content type, JSON shape and a verdict with reasons. It can reach any URL your machine can reach, including `localhost`. |
| `list_pages` | Choose a free page number and a model page. |
| `render_page {page, bindings?, fetch?, reveal?, subpage?}` | Step 5. Returns the page as 24 lines of 40 characters, then a colour map, using the real `engine/renderer.js`. `bindings` fills `{{keys}}`; `fetch: true` calls the real adapter. Row 0 shows the static clock text. |
| `validate_page {page}` | Same checks as `tools/validate-pages.mjs` for one page. |

## What the hooks do during a run

The agent uses the same three hooks as `teletext-dev` (scripts in `tools/hooks/`):

| Hook | Trigger | During the run |
|------|---------|----------------|
| `session-context` | `SessionStart` | Prints the git branch, `git status --short` and the unchecked task count |
| `check-after-write` | `PostToolUse` on writes | Only for files the agent writes with its write tools. After a write under `pages/` runs the validator. After a write under `engine/`, `sources/` or `test/` runs the tests. A failure goes back to the agent, which must fix it |
| `turn-summary` | `Stop` | The safety net. At the end of every turn it runs the validator and the full tests once and prints a one-line summary. It reports a failure and cannot block |

**What the hooks do not see.** The `PostToolUse` hook fires only for files written with the write tool. A file the agent creates through a shell command (`echo >`, `node -e`, a script) is not seen and leaves no line in `FIRINGS.log`; `pages/600.json` is the example. Such a file is first checked by the `turn-summary` hook at the end of the turn, which runs the validator and all tests over the whole repo. The agent's last steps (9 CHECK) run the same two commands by hand, so a page written through the shell is still checked before the run ends.

## The real record

An agent's own summary is not evidence. Two files are:

- `docs/kiro-sessions/LOG.md`: five lines per run (date, prompt summary, API, files, test line). A refused run is logged the same way, with `REFUSED:` at the start of the prompt line, `Files: none` and `Tests: not run`: a refusal writes no page file. A refusal can come after probing (the Daejeon refusal came after two passing `probe_api` calls), so the API line names the URLs probed and their verdicts, and says `none probed` only if no probe ran.
- `.kiro/hooks/FIRINGS.log`: one line per hook invocation, with timestamp, hook, trigger, exit code and result.

Compare the two. A log entry that claims passing tests needs a matching `turn-summary` line in `FIRINGS.log`. A page created through the shell has no `check-after-write` line; only the `turn-summary` line at the end of the turn covers it.

## The Kiro IDE

The sessions above are CLI sessions. The IDE hooks in `.kiro/hooks/` are a separate set: `validate-pages` fired once in the IDE on 2026-12-03; the other two are enabled and have not been fired there. What was tried, in order, with the chat excerpt and screenshots: [`IDE.md`](IDE.md).

## Check by hand afterwards

```bash
node tools/validate-pages.mjs
node --test "test/*.test.js" test/grid-invariant.js
git status
```

Nothing is committed for you. The Lost Broadcast files must show no change (`git diff -- engine/lost.js engine/lost-view.js pages/777.json pages/778.json`).

## Status

The machinery (server, registration, agent, tests) is built and tested without calling a model. Page 600 was made with it (see `LOG.md`). The first refusal, a Daejeon page that needed two endpoints, a mosaic chart, a kiosk entry, page 610 and a seventh index row, led to the round-2 rules above. Page 610 (DAEJEON TODAY, two endpoints, a mosaic chart and a kiosk entry) was then built with them (see `LOG.md`).

## A source that needs a key

The `page-maker` agent refuses an API that needs a key: it never puts a key into the browser, a page, an adapter, a fixture, a test or a log. The first keyed page, the auction prices of the Daejeon Noeun market (pages 620 and 621), was built in Rules round 3 by the `teletext-dev` agent (session 22), from a prompt written by a person. The `page-maker` agent was not used, because its rules did not yet cover a keyed source: a CI tool fetches the data with a repository secret and commits `data/auction/latest.json`, and the page reads that static file. Setting up that route is a person's decision. The entry is in `LOG.md`.

## What a person at the screen found

Two problems were reported by people who stood in front of the board, not found by a test. Each one got a spec entry and tests before the fix. The full list of what people at the screen found, with what was changed and the requirement ids, is in [docs/TRIAL.md](../TRIAL.md); it says what the trial was and was not.

1. **F5 (Round 2, 2026-12-03, REQ-166 to REQ-181).** A visitor pressed F5 to reload and got HOLD instead, because the page mapped F5 to HOLD and cancelled the browser's default. HOLD and REVEAL moved to `h` and `r`, the browser keeps F5 and Ctrl+R, and tests pin it.
2. **Time format (Rules round 3, amendment 1, 2026-12-03, REQ-247).** The line above the red key read `Fetched: 2026-12-03T08:26:38Z`. The person read the date, the letter T and the time as one run of characters, and the time was in UTC, not where the screen stands. Every page that shows a fetch or settlement time (200, 300, 400, 500, 600, 610, 620, 621, the restored 777 and the snapshot marker) now draws it in the viewer's local time in the style of the header clock, for example `Fetched: 03Dec 17:26 +09:00`. The stored value stays ISO, and page 900 shows the ISO value of the last fetch. The MCP tool `render_page` keeps drawing the value it is given.

Not found by a person but by reading the first real file the workflow committed, in the same amendment: seafood rows in the produce table and a settled day on which one produce house had reported (REQ-243).
