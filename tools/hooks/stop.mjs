// Stop hook, and the safety net of the hook set: the PostToolUse hook only sees files written with the
// write tool, so a file created through a shell command (for example pages/600.json) is checked only here.
// Once per finished agent turn, run the validator and the full tests and print a
// one-line summary. Always exits 0 on a failing check: for Stop, exit 1 would start another turn,
// which could loop forever on a failure the agent cannot fix. The failure is in the summary and the log.
import { logFiring, readEvent, runTests, runValidator, testSummary, validatorSummary } from './lib.mjs';

const NAME = 'turn-summary';
let result = '';
try {
  readEvent();
  const v = runValidator();
  const t = runTests();
  const ok = v.code === 0 && t.code === 0;
  result = `${ok ? 'OK' : 'FAIL'} | validate-pages exit ${v.code}: ${validatorSummary(v)} | node --test exit ${t.code}: ${testSummary(t)}`;
  console.log(`[teletext-dev] turn check ${result}`);
  logFiring(NAME, 'Stop', v.code || t.code, result);
  process.exit(0);
} catch (err) {
  result = `script error: ${err.message}`;
  console.error(result);
  logFiring(NAME, 'Stop', 1, result);
  process.exit(0);
}
