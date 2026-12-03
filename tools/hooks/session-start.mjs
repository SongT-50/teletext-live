// SessionStart hook: print a short context block for the agent and log the firing.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, logFiring, readEvent, run } from './lib.mjs';
import { writeBuildStatus } from './status.mjs';

const NAME = 'session-context';
let exit = 0;
let result = '';
let sessionId = null;
try {
  const event = readEvent();
  sessionId = event.session_id ?? null;
  const git = (...a) => run('git', a, 10_000);
  const branch = git('branch', '--show-current');
  const status = git('status', '--short');
  const branchName = branch.code === 0 ? branch.out.trim() || '(detached HEAD)' : '(git unavailable)';
  const changed = status.code === 0 ? status.out.split(/\r?\n/).filter(Boolean) : [];

  const specsDir = join(ROOT, '.kiro', 'specs');
  const perSpec = [];
  if (existsSync(specsDir)) {
    for (const d of readdirSync(specsDir, { withFileTypes: true })) {
      const f = join(specsDir, d.name, 'tasks.md');
      if (!d.isDirectory() || !existsSync(f)) continue;
      perSpec.push([d.name, (readFileSync(f, 'utf8').match(/^\s*- \[ \]/gm) ?? []).length]);
    }
  }
  const open = perSpec.reduce((n, [, c]) => n + c, 0);

  console.log('== Teletext Live context ==');
  console.log(`branch: ${branchName}`);
  console.log(`git status --short (${changed.length} entries):`);
  console.log(changed.length ? changed.join('\n') : '  (clean)');
  console.log(`unchecked tasks: ${open}` + (perSpec.length ? ` (${perSpec.map(([n, c]) => `${n}: ${c}`).join(', ')})` : ''));
  result = `branch ${branchName}, ${changed.length} changed, ${open} unchecked tasks` + (event.session_id ? '' : ' (no event JSON on stdin)');
} catch (err) {
  exit = 1;
  result = `script error: ${err.message}`;
  console.error(result);
}
logFiring(NAME, 'SessionStart', exit, result);
// A new session restarts the counters in data/build-status.json at 0 (REQ-214). Never fails the hook.
writeBuildStatus({
  run: { hook: NAME, event: 'SessionStart', skipped: true, skipReason: 'no check runs at session start' },
  sessionId,
  newSession: true,
});
process.exit(exit);
