// PostToolUse hook for file write tools. It sees only files written with the write tools: a file made by a
// shell command is invisible to it (see stop.mjs, the safety net).
//   pages/**                      -> node tools/validate-pages.mjs
//   engine/**, sources/**, test/** -> node --test (test/*.test.js + test/grid-invariant.js)
// Anything else is logged as skipped. A failure prints the tail of the output on STDOUT (agent
// context) and one line on STDERR (warning shown to the user), then exits non-zero.
import { ROOT, logFiring, readEvent, runTests, runValidator, tail, testSummary, validatorSummary, writtenPath } from './lib.mjs';
import { testsRun, validatorRun, writeBuildStatus } from './status.mjs';

const NAME = 'check-after-write';
let exit = 0;
let trigger = 'PostToolUse';
let result = '';
let sessionId = null;
const status = { hook: NAME, event: 'PostToolUse', tool: null, file: null, skipped: false, skipReason: null, validator: null, tests: null };
try {
  const event = readEvent();
  const tool = event.tool_name ?? 'unknown-tool';
  const path = writtenPath(event);
  sessionId = event.session_id ?? null;
  status.tool = tool;
  status.file = path;
  trigger = `PostToolUse ${tool} ${path ?? '(no path)'}`;

  if (!path) {
    result = `skipped: no workspace path in tool_input (keys: ${Object.keys(event.tool_input ?? {}).join(',') || 'none'})`;
    status.skipped = true;
    status.skipReason = result;
  } else if (/^pages\//.test(path)) {
    const v = runValidator();
    exit = v.code;
    status.validator = validatorRun(v, validatorSummary(v));
    result = `validate-pages ${exit === 0 ? 'OK' : 'FAILED'}: ${validatorSummary(v)}`;
    if (exit !== 0) {
      console.log(`validate-pages FAILED after writing ${path}:\n${tail(v.out)}`);
      console.error(`validate-pages failed after writing ${path}`);
    } else {
      console.log(`validate-pages OK after writing ${path}: ${validatorSummary(v)}`);
    }
  } else if (/^(engine|sources|test)\//.test(path)) {
    const t = runTests();
    exit = t.code;
    status.tests = testsRun(t);
    result = `node --test ${exit === 0 ? 'OK' : 'FAILED'}: ${testSummary(t)}`;
    if (exit !== 0) {
      console.log(`node --test FAILED after writing ${path} (${testSummary(t)}):\n${tail(t.out, 40)}`);
      console.error(`tests failed after writing ${path}`);
    } else {
      console.log(`node --test OK after writing ${path}: ${testSummary(t)}`);
    }
  } else {
    result = `skipped: ${path} is not under pages/, engine/, sources/ or test/`;
    status.skipped = true;
    status.skipReason = result;
  }
} catch (err) {
  exit = 1;
  result = `script error: ${err.message}`;
  console.error(result);
}
logFiring(NAME, trigger, exit, result);
// Record the run in data/build-status.json (page 920). A failed write never changes the exit code.
writeBuildStatus({ run: status, sessionId });
process.exit(exit);
