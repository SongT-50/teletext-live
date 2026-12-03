# Kiro sessions: add a page in one command

Teletext Live can grow a new page from any public, keyless, CORS-enabled JSON API. You name the API. The `page-maker` agent probes it, writes the adapter, the page, the tests and the docs, and checks the 40 × 24 picture before it stops. This folder explains the run and holds its record.

Spec: `.kiro/specs/page-from-api/` (REQ-102 to REQ-125, tasks T-79 to T-90).

## One command

Run it from the repo root, with `kiro-cli` 3.x logged in:

```bash
kiro-cli chat --v3 --agent page-maker --no-interactive --require-mcp-startup --trust-all-tools "Add a page from https://api.example.org/v1/thing showing the current value and its unit"
```

- `--agent page-maker` loads `.kiro/agents/page-maker.json`.
- `--no-interactive` runs once and exits. Nobody can approve tool calls, so `--trust-all-tools` is required. It also approves the hook confirmations, which `--trust-tools` cannot (Kiro headless docs).
- `--require-mcp-startup` stops the run with exit code 3 if the `teletext-screen` server does not start. Without the flag the agent would run blind.
- Use an interactive session if you want to approve each step: `kiro-cli chat --v3 --agent page-maker`.

The prompt should hold the URL and one sentence about what to show. Nothing else is needed. The agent picks the page number and source name.

## What the agent does

It follows ten steps, written into its prompt: probe the API, append requirements and tasks to `.kiro/specs/page-from-api/`, write `sources/<name>.js`, write `pages/<NNN>.json`, look at the picture with `render_page`, add tests and a recorded fixture, add the page to `pages/100.json` and the README table, leave the Lost Broadcast alone, run the validator and all tests, and append five lines to `LOG.md`.

It refuses, before writing any file, when the API needs a key, sends no `Access-Control-Allow-Origin` header, does not return JSON, or returns more than 200 kB. It tells you which condition failed. It never asks for a key and never adds a proxy.

## What the MCP server does during a run

`tools/mcp/teletext-screen.mjs` is a dependency-free Node server (MCP over stdio), registered in `.kiro/settings/mcp.json`. All four tools are read-only.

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
| `check-after-write` | `PostToolUse` on writes | After a write under `pages/` runs the validator. After a write under `engine/`, `sources/` or `test/` runs the tests. A failure goes back to the agent, which must fix it |
| `turn-summary` | `Stop` | Runs the validator and the full tests once and prints a one-line summary |

## The real record

An agent's own summary is not evidence. Two files are:

- `docs/kiro-sessions/LOG.md`: five lines per run (date, prompt summary, API, files, test line).
- `.kiro/hooks/FIRINGS.log`: one line per hook invocation, with timestamp, hook, trigger, exit code and result.

Compare the two. A log entry that claims passing tests needs a matching `turn-summary` line in `FIRINGS.log`.

## Check by hand afterwards

```bash
node tools/validate-pages.mjs
node --test "test/*.test.js" test/grid-invariant.js
git status
```

Nothing is committed for you. The Lost Broadcast files must show no change (`git diff -- engine/lost.js engine/lost-view.js pages/777.json pages/778.json`).

## Status

The machinery (server, registration, agent, tests) is built and tested without calling a model. No page has been made with it yet, so `LOG.md` has no entries. The first real run will add the first entry.