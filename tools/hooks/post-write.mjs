// PostToolUse hook for file write tools. It sees only files written with the write tools: a file made by a
// shell command is invisible to it (see stop.mjs, the safety net).
//   pages/**                      -> node tools/validate-pages.mjs
//   engine/**, sources/**, test/** -> node --test (test/*.test.js + test/grid-invariant.js)
// Anything else is logged as skipped. A failure prints the tail of the output on STDOUT (agent
// context) and one line on STDERR (warning shown to the user), then exits non-zero.
import { ROOT, logFiring, readEvent, runTests, runValidator, tail, testSummary, validatorSummary, writtenPath } from './lib.mjs';

const NAME = 'check-after-write';
let exit = 0;
let trigger = 'PostToolUse';
let result = '';
try {
  const event = readEvent();
  const tool = event.tool_name ?? 'unknown-tool';
  const path = writtenPath(event);
  trigger = `PostToolUse ${tool} ${path ?? '(no path)'}`;

  if (!path) {
    result = `skipped: no workspace path in tool_input (keys: ${Object.keys(event.tool_input ?? {}).join(',') || 'none'})`;
  } else if (/^pages\//.test(path)) {
    const v = runValidator();
    exit = v.code;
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
    result = `node --test ${exit === 0 ? 'OK' : 'FAILED'}: ${testSummary(t)}`;
    if (exit !== 0) {
      console.log(`node --test FAILED after writing ${path} (${testSummary(t)}):\n${tail(t.out, 40)}`);
      console.error(`tests failed after writing ${path}`);
    } else {
      console.log(`node --test OK after writing ${path}: ${testSummary(t)}`);
    }
  } else {
    result = `skipped: ${path} is not under pages/, engine/, sources/ or test/`;
  }
} catch (err) {
  exit = 1;
  result = `script error: ${err.message}`;
  console.error(result);
}
logFiring(NAME, trigger, exit, result);
process.exit(exit);
