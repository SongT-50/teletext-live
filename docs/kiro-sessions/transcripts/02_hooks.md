Two jobs in this repo (Teletext Live). Do not commit.

JOB 1 - close out the lost-broadcast spec. I ran the checks you could not run: `node tools/validate-pages.mjs` reports all 9 page files valid, and `node --test test/*.test.js test/grid-invariant.js` reports 109 tests, 109 pass, 0 fail. Mark T-64 done in .kiro/specs/lost-broadcast/tasks.md with that result and today's date (2026-12-03), and update .kiro/steering/product.md and structure.md so they describe The Lost Broadcast (pages 777/778, engine/lost.js, engine/lost-view.js) in the same style as the rest.

JOB 2 - make hooks that really fire, and keep an honest record of each firing.
a) Use your own documentation (introspect / help on Kiro CLI custom agents and hooks) to get the exact, current schema. Do not guess field names.
b) Create a workspace custom agent at .kiro/agents/teletext-dev.json for working on this repo, with hooks that run shell commands:
   - on agent start: print a short context block (git branch, `git status --short`, count of unchecked tasks across .kiro/specs/*/tasks.md).
   - after any file write tool: if the written path is under pages/, run `node tools/validate-pages.mjs`; if under engine/, sources/ or test/, run the node test command. Keep it fast and make failures visible to the agent.
   - when the agent finishes a turn: run validator + full tests once and print the one-line summary.
   Every hook invocation must append one line to .kiro/hooks/FIRINGS.log: ISO timestamp, hook name, trigger (tool/path if any), exit code, one-line result. Put the hook logic in small scripts under tools/hooks/ (Node .mjs, no dependencies, must work on Windows and Linux) so the agent JSON stays short.
c) Also add two Kiro IDE hook files next to the existing .kiro/hooks/validate-pages.kiro.hook, in the same format: run-tests-on-engine-save (engine/**, sources/**, test/** saved -> run tests and fix failures) and spec-sync-on-task-change (a tasks.md under .kiro/specs saved -> check every [x] task has matching code/tests and REQ cross-references, report drift).
d) Add a section "Kiro hooks" to README.md listing all hooks (IDE hooks and CLI agent hooks), what each does, and that FIRINGS.log is the real firing record.
At the end print the exact command to start a chat with the new agent non-interactively, and the files you created/changed. If your shell cannot start processes again, say so plainly and still write the files.
