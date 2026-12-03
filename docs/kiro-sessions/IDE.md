# Kiro IDE: what happened on 2026-12-03

The project was built with the Kiro CLI. The IDE was opened once, at the end of the day (about 17:15 KST, Windows), to check that the hooks, the MCP server, the steering files and the skill load there too. This page records what was tried, in order, and what was not.

## In order

1. **Hooks registered, listed "(disabled)".** The three files in `.kiro/hooks/` (`validate-pages`, `run-tests-on-engine-save`, `spec-sync-on-task-change`) appeared in the Agent Hooks panel, each marked "(disabled)". The same edit request ran twice in this state. No hook ran.
2. **Enabling.** Enabling a hook in the panel writes `"enabled": true` into its file in `.kiro/hooks/`. All three were enabled.
3. **Still no firing: a path bug.** The same request ran again with the hooks enabled. No hook ran. The `validate-pages` matcher did not accept Windows backslashes (`pages\101.json`), and the IDE passes Windows paths on this machine. The CLI never exercised this, because its hooks match tool calls, not saved file paths. The matcher was fixed in CLI session 19, and `test/consistency.test.js` now checks the `/` and `\` forms.
4. **Fired once.** After the fix, the IDE agent edited and saved `pages/101.json`. The chat showed "3 tool calls · 1 hook triggered": a read, the replace, then the `validate-pages` hook, in which the agent ran `node tools/validate-pages.mjs` and reported the page valid. The excerpt and the first screenshot are below. The wording change was reverted afterwards.
5. **Manual save did not fire it.** One attempt: a manual Ctrl+S in the editor, after the fix, did not trigger the hook. One attempt does not show that this never works.
6. **Not exercised.** `run-tests-on-engine-save` and `spec-sync-on-task-change` are enabled. Neither has been fired in the IDE.

## What is established

- `validate-pages` fired once in the IDE on 2026-12-03, when the IDE agent saved `pages/101.json`.
- The Kiro panel showed the three hooks, the MCP server `teletext-screen` connected with 4 tools, the three steering files and the skill `add-teletext-page` (second screenshot).
- IDE hooks write no line to `.kiro/hooks/FIRINGS.log`. This page, the excerpt and the first screenshot are the only evidence of the firing. The excerpt is the chat as shown, copied by hand, not exported.

## Chat excerpt

```text
Kiro IDE chat, 2026-12-03 about 17:15 KST (project opened on Windows; the three hooks enabled in the Agent Hooks panel)

User: In pages/101.json, row 6 reads "  jump to any page directly.            ". Change it to "  jump straight to any page.            " (still exactly 40 characters), then save the file.

Kiro
Included Steering: product.md, structure.md, tech.md
3 tool calls · 1 hook triggered
  Run Command: $j = Get-Content pages/101.json -Raw | ConvertFrom-Json; '[' + $j.rows[6].cells + ']'
    [  jump to any page directly.            ]
  Replace in File: 101.json
  Run Command: node tools/validate-pages.mjs; ...
    100.json: OK (page 100, 24 rows)
    101.json: OK (page 101, 24 rows)
    ... (all 14 pages OK)
    All 14 page file(s) are valid.
    [  jump straight to any page.            ]40
  Ask Kiro Hook: validate-pages
pages/101.json passes the validator. Row 6 now reads "  jump straight to any page.            " and is 40 characters.
Est. Credits Used: 0.47   Elapsed time: 49s

Earlier the same request ran three times with no hook: twice while the IDE listed the hooks as "(disabled)", once after enabling but before the matcher accepted Windows path separators. A manual Ctrl+S in the editor (one attempt, after the fix) did not trigger the hook. The wording change to pages/101.json was reverted afterwards.
```

## Screenshots

The chat panel after the edit ("3 tool calls · 1 hook triggered"):

![Kiro IDE chat panel: the edit request for pages/101.json, "3 tool calls · 1 hook triggered" and the validator verdict](img/ide-hook-fired.png)

The Kiro panel: three hooks listed, `teletext-screen` connected (4 tools), steering files and the skill:

![Kiro IDE settings panel: Agent Hooks, Agent Steering and Skills, MCP Servers](img/ide-hooks-mcp-steering.png)

Neither image shows a personal name or an email address.
