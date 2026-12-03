/**
 * Round 4 (2026-12-03): REQ-214 to REQ-217. The build-status record written by the hook scripts
 * (tools/hooks/status.mjs) and page 920 BUILD STATUS (engine/build-status-view.js). No network, no browser.
 * No test writes the committed data/build-status.json: hooks run here with TTL_BUILD_STATUS and TTL_HOOK_LOG
 * pointed at a scratch folder.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { nextStatus, writeBuildStatus, RECENT_MAX, STRIP_MAX } from '../tools/hooks/status.mjs';
import {
  ROWS, STRIP_COL, STATUS_URL, STATUS_REFRESH_MS, buildStatusBindings, buildStatusPage, loadBuildStatus, parseBuildStatus, stateOf,
} from '../engine/build-status-view.js';
import { normaliseKioskPages } from '../engine/kiosk.js';
import { validateKiosk } from '../tools/validate-pages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const def920 = JSON.parse(read('pages', '920.json'));
const T0 = '2026-12-03T09:14:07.000Z';
const at = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();
const NOW = Date.parse(T0) + 5 * 60000;

const okV = { ok: true, summary: 'all 14 page files valid' };
const badV = { ok: false, summary: 'index: ERROR' };
const okT = { ok: true, total: 520, pass: 520, fail: 0 };
const badT = { ok: false, total: 520, pass: 518, fail: 2 };
const stopRun = (validator, tests) => ({ hook: 'turn-summary', event: 'Stop', skipped: false, validator, tests });
const writeRun = (file, validator, tests) => ({ hook: 'check-after-write', event: 'PostToolUse', tool: 'write', file, validator, tests });
const skipRun = (file) => ({ hook: 'check-after-write', event: 'PostToolUse', tool: 'write', file, skipped: true, skipReason: 'skipped: not checked' });

const grid = (page) => page.rows.map((r) => r.cells.map((c) => c.ch).join(''));
const COLOURS = new Set(['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']);
function assert24x40(page, label) {
  assert.equal(page.rows.length, 24, label);
  for (const [i, r] of page.rows.entries()) {
    assert.equal(r.cells.length, 40, `${label} row ${i}`);
    for (const c of r.cells) { assert.ok(COLOURS.has(c.fg) && COLOURS.has(c.bg), `${label} row ${i} colour`); assert.equal(Array.from(c.ch).length, 1); }
  }
}
const build = (input) => buildStatusPage(def920, input, NOW, { tzOffsetMin: 540 });
const statusOf = (...steps) => steps.reduce((prev, [run, min, opts]) => nextStatus(prev, run, { at: at(min), ...opts }), null);

describe('REQ-214: nextStatus builds the record from one run', () => {
  test('a first Stop run: shape, session, standing, one recent result, one strip mark', () => {
    const s = nextStatus(null, stopRun(okV, okT), { at: T0, sessionId: 'sess_1' });
    assert.deepEqual(Object.keys(s), ['v', 'updatedAt', 'last', 'standing', 'session', 'recent', 'strip']);
    assert.equal(s.v, 1);
    assert.equal(s.updatedAt, T0);
    assert.equal(s.last.hook, 'turn-summary');
    assert.equal(s.last.ok, true);
    assert.equal(s.last.skipped, false);
    assert.deepEqual(s.last.tests, { ok: true, total: 520, pass: 520, fail: 0, at: T0 });
    assert.deepEqual(s.session, { id: 'sess_1', since: T0, checks: 2, failing: 0 });
    assert.equal(s.recent.length, 1);
    assert.deepEqual(s.recent[0], { at: T0, hook: 'turn-summary', event: 'Stop', tool: null, file: null, what: 'validator+tests', ok: true });
    assert.equal(s.strip, 'G');
  });

  test('a failing run counts failing checks and marks R; standing keeps the other check from before', () => {
    const s = statusOf([stopRun(okV, okT), 0, { sessionId: 's' }], [writeRun('engine/main.js', null, badT), 1, { sessionId: 's' }], [writeRun('pages/100.json', okV, null), 2, { sessionId: 's' }]);
    assert.equal(s.session.checks, 4);
    assert.equal(s.session.failing, 1);
    assert.equal(s.strip, 'GRG');
    assert.deepEqual(s.recent.map((r) => [r.what, r.ok, r.file]), [['validator', true, 'pages/100.json'], ['tests', false, 'engine/main.js'], ['validator+tests', true, null]]);
    // The validator-only run did not erase the failing tests standing.
    assert.equal(s.standing.tests.ok, false);
    assert.equal(s.standing.validator.at, at(2));
    assert.equal(stateOf({ status: s }), 'red');
  });

  test('a skipped run updates last and the time, not the results, strip or check counts', () => {
    const a = nextStatus(null, stopRun(okV, okT), { at: T0, sessionId: 's' });
    const b = nextStatus(a, skipRun('README.md'), { at: at(1), sessionId: 's' });
    assert.equal(b.updatedAt, at(1));
    assert.equal(b.last.skipped, true);
    assert.equal(b.last.ok, null);
    assert.equal(b.last.file, 'README.md');
    assert.deepEqual(b.recent, a.recent);
    assert.equal(b.strip, a.strip);
    assert.deepEqual(b.session, a.session);
    assert.deepEqual(b.standing, a.standing);
  });

  test('recent keeps 6, newest first; strip keeps 24, newest first', () => {
    let s = null;
    for (let i = 0; i < 40; i++) s = nextStatus(s, writeRun(`test/f${i}.js`, null, i % 5 === 0 ? badT : okT), { at: at(i), sessionId: 's' });
    assert.equal(s.recent.length, RECENT_MAX);
    assert.equal(RECENT_MAX, 6);
    assert.equal(s.recent[0].file, 'test/f39.js');
    assert.equal(s.recent[5].file, 'test/f34.js');
    assert.equal(s.strip.length, STRIP_MAX);
    assert.equal(STRIP_MAX, 24);
    assert.match(s.strip, /^[GR]{24}$/);
    assert.equal(s.strip[0], 'G'); // run 39
    assert.equal(s.strip[4], 'R'); // run 35
    assert.equal(s.session.checks, 40);
    assert.equal(s.session.failing, 8);
  });

  test('sessions: newSession and a different session id reset the counters; the same id and no id continue', () => {
    const a = statusOf([stopRun(okV, badT), 0, { sessionId: 'A' }], [stopRun(okV, okT), 1, { sessionId: 'A' }]);
    assert.deepEqual([a.session.checks, a.session.failing, a.session.since], [4, 1, T0]);
    const same = nextStatus(a, stopRun(okV, okT), { at: at(2), sessionId: 'A' });
    assert.deepEqual([same.session.checks, same.session.failing, same.session.since], [6, 1, T0]);
    const noId = nextStatus(a, stopRun(okV, okT), { at: at(2) });
    assert.deepEqual([noId.session.id, noId.session.checks], ['A', 6]);
    const other = nextStatus(a, stopRun(okV, okT), { at: at(2), sessionId: 'B' });
    assert.deepEqual(other.session, { id: 'B', since: at(2), checks: 2, failing: 0 });
    const started = nextStatus(a, { hook: 'session-context', event: 'SessionStart', skipped: true }, { at: at(3), sessionId: 'A', newSession: true });
    assert.deepEqual(started.session, { id: 'A', since: at(3), checks: 0, failing: 0 });
    assert.equal(started.recent.length, 2, 'results survive a new session; only the counters restart');
    assert.match(nextStatus(null, stopRun(okV, okT), { at: T0 }).session.id, /^s-2026/);
  });

  test('strings are cut and flattened, non-finite numbers become null, a bad previous record is ignored', () => {
    const long = 'x'.repeat(500) + '\nsecond line';
    const s = nextStatus({ v: 99, junk: true }, writeRun(long, { ok: true, summary: long }, { ok: true, total: NaN, pass: Infinity, fail: -1 }), { at: T0, sessionId: 's' });
    assert.equal(s.last.file.length, 120);
    assert.ok(!/\n/.test(JSON.stringify(s.last.file)) || !s.last.file.includes('\n'));
    assert.equal(s.last.validator.summary.length, 120);
    assert.deepEqual([s.last.tests.total, s.last.tests.pass, s.last.tests.fail], [null, null, null]);
    assert.equal(s.session.checks, 2);
    for (const bad of [null, 'text', 5, [], { v: 1 }, { v: 1, session: { checks: 'x', failing: 0 } }]) {
      assert.doesNotThrow(() => nextStatus(bad, stopRun(okV, okT), { at: T0 }));
    }
  });

  test('nextStatus is pure: same input, same output, input not changed', () => {
    const prev = statusOf([stopRun(okV, okT), 0, { sessionId: 's' }]);
    const copy = JSON.stringify(prev);
    const a = nextStatus(prev, stopRun(okV, badT), { at: at(1), sessionId: 's' });
    const b = nextStatus(prev, stopRun(okV, badT), { at: at(1), sessionId: 's' });
    assert.deepEqual(a, b);
    assert.equal(JSON.stringify(prev), copy);
  });
});

describe('REQ-214: writeBuildStatus with an injected clock and file system', () => {
  function fakeFs(initial = {}) {
    const files = new Map(Object.entries(initial));
    const calls = [];
    return {
      files, calls,
      readFileSync(f) { if (!files.has(f)) throw new Error('ENOENT'); return files.get(f); },
      writeFileSync(f, t) { calls.push(['write', f]); files.set(f, t); },
      renameSync(a, b) { calls.push(['rename', a, b]); files.set(b, files.get(a)); files.delete(a); },
      unlinkSync(f) { calls.push(['unlink', f]); files.delete(f); },
      mkdirSync(d) { calls.push(['mkdir', d]); },
    };
  }

  test('writes through a temp file and a rename, with the injected clock; output is indented JSON with a final newline', () => {
    const fs = fakeFs();
    const r = writeBuildStatus({ run: stopRun(okV, okT), sessionId: 's', file: 'out/b.json', fs, now: () => Date.parse(T0) });
    assert.deepEqual(r, { ok: true });
    assert.deepEqual(fs.calls.map((c) => c[0]), ['mkdir', 'write', 'rename']);
    assert.deepEqual([...fs.files.keys()], ['out/b.json']);
    const text = fs.files.get('out/b.json');
    assert.ok(text.endsWith('}\n'));
    assert.match(text, /^\{\n {2}"v": 1,/);
    assert.equal(JSON.parse(text).updatedAt, T0);
    assert.ok(parseBuildStatus(text).status, 'the page parser accepts what the writer writes');
  });

  test('a second run reads the first and continues the session', () => {
    const fs = fakeFs();
    let t = Date.parse(T0);
    const opts = { file: 'b.json', fs, now: () => (t += 60000), sessionId: 's' };
    writeBuildStatus({ run: stopRun(okV, okT), ...opts });
    writeBuildStatus({ run: stopRun(okV, badT), ...opts });
    const s = JSON.parse(fs.files.get('b.json'));
    assert.deepEqual([s.session.checks, s.session.failing, s.strip, s.recent.length], [4, 1, 'RG', 2]);
  });

  test('a rename that fails falls back to a direct write and leaves no temp file', () => {
    const fs = fakeFs();
    fs.renameSync = () => { throw new Error('EPERM'); };
    const r = writeBuildStatus({ run: stopRun(okV, okT), file: 'b.json', fs, now: () => 0 });
    assert.equal(r.ok, true);
    assert.deepEqual([...fs.files.keys()], ['b.json']);
  });

  test('every failure is swallowed: no throw, one warning, { ok: false }', () => {
    const warnings = [];
    for (const broken of ['mkdirSync', 'writeFileSync']) {
      const fs = fakeFs();
      fs[broken] = () => { throw new Error(`${broken} broke`); };
      const r = writeBuildStatus({ run: stopRun(okV, okT), file: 'b.json', fs, now: () => 0, warn: (m) => warnings.push(m) });
      assert.equal(r.ok, false);
      assert.match(r.error, /broke/);
    }
    assert.equal(warnings.length, 2);
    assert.match(warnings[0], /^build-status write failed: /);
    // Even a throwing warn function and a throwing clock cannot escape.
    assert.doesNotThrow(() => writeBuildStatus({ run: stopRun(okV, okT), file: 'b.json', fs: fakeFs(), now: () => { throw new Error('clock'); }, warn: () => { throw new Error('warn'); } }));
    assert.doesNotThrow(() => writeBuildStatus({ run: null, file: 'b.json', fs: fakeFs(), now: () => 0, warn: () => {} }));
  });
});

describe('REQ-215: the three hook scripts write the record and never fail because of it', () => {
  function scratch() {
    const dir = mkdtempSync(join(tmpdir(), 'ttl-status-'));
    return { dir, status: join(dir, 'build-status.json'), log: join(dir, 'FIRINGS.log') };
  }
  const hook = (name, event, env) => spawnSync(process.execPath, [join(ROOT, 'tools', 'hooks', name)], {
    cwd: ROOT, input: JSON.stringify(event), encoding: 'utf8', timeout: 60_000, windowsHide: true, env: { ...process.env, ...env },
  });

  test('SessionStart then a skipped write then a page write: one record, counters and results as expected', () => {
    const s = scratch();
    try {
      const env = { TTL_BUILD_STATUS: s.status, TTL_HOOK_LOG: s.log };
      const sid = { session_id: 'sess_test' };
      assert.equal(hook('session-start.mjs', sid, env).status, 0);
      let rec = JSON.parse(readFileSync(s.status, 'utf8'));
      assert.equal(rec.last.hook, 'session-context');
      assert.deepEqual([rec.session.id, rec.session.checks, rec.recent.length], ['sess_test', 0, 0]);

      assert.equal(hook('post-write.mjs', { ...sid, tool_name: 'write', tool_input: { path: 'README.md' } }, env).status, 0);
      rec = JSON.parse(readFileSync(s.status, 'utf8'));
      assert.deepEqual([rec.last.skipped, rec.last.file, rec.last.tool, rec.recent.length], [true, 'README.md', 'write', 0]);

      const w = hook('post-write.mjs', { ...sid, tool_name: 'write', tool_input: { path: 'pages/920.json' } }, env);
      assert.equal(w.status, 0, w.stdout + w.stderr);
      rec = JSON.parse(readFileSync(s.status, 'utf8'));
      assert.equal(rec.last.file, 'pages/920.json');
      assert.equal(rec.last.validator.ok, true);
      assert.equal(rec.last.tests, null);
      assert.deepEqual([rec.session.checks, rec.session.failing, rec.strip, rec.recent[0].what], [1, 0, 'G', 'validator']);
      assert.equal(rec.standing.tests, null);
      assert.equal(readFileSync(s.log, 'utf8').trim().split('\n').length, 3, 'the FIRINGS.log lines are unchanged');
    } finally { rmSync(s.dir, { recursive: true, force: true }); }
  });

  test('a status file that cannot be written does not change the hook exit code and is reported on stderr', () => {
    const s = scratch();
    try {
      writeFileSync(join(s.dir, 'plain-file'), 'x');
      const env = { TTL_BUILD_STATUS: join(s.dir, 'plain-file', 'sub', 'b.json'), TTL_HOOK_LOG: s.log };
      const r = hook('post-write.mjs', { tool_name: 'write', tool_input: { path: 'README.md' } }, env);
      assert.equal(r.status, 0);
      assert.match(r.stderr, /build-status write failed/);
      const r2 = hook('session-start.mjs', {}, env);
      assert.equal(r2.status, 0);
      assert.match(r2.stderr, /build-status write failed/);
    } finally { rmSync(s.dir, { recursive: true, force: true }); }
  });

  test('stop.mjs records its run after logging, before exit, in both branches (it runs the full suite, so it is read, not run)', () => {
    const src = read('tools', 'hooks', 'stop.mjs');
    assert.match(src, /import \{[^}]*writeBuildStatus[^}]*\} from '\.\/status\.mjs'/);
    assert.equal((src.match(/writeBuildStatus\(/g) ?? []).length, 2);
    assert.match(src, /logFiring\(NAME, 'Stop', v\.code \|\| t\.code, result\);\n\s*writeBuildStatus/);
    assert.match(src, /process\.exit\(0\)/);
    assert.match(read('tools', 'hooks', 'session-start.mjs'), /newSession: true/);
    for (const f of ['session-start.mjs', 'post-write.mjs', 'stop.mjs']) assert.match(read('tools', 'hooks', f), /writeBuildStatus/, f);
  });

  test('no test writes the real record: the committed file is a valid version-1 record, small, with repository-relative paths', () => {
    const file = join(ROOT, 'data', 'build-status.json');
    assert.ok(existsSync(file), 'data/build-status.json is committed');
    assert.ok(statSync(file).size < 4096, `${statSync(file).size} bytes`);
    const text = readFileSync(file, 'utf8');
    assert.ok(parseBuildStatus(text).status, 'valid for the page model');
    assert.doesNotMatch(text, /[A-Za-z]:\\|\\\\|\/Users\/|\/home\/|samsung/);
    assert.ok(text.endsWith('}\n'));
    assert.doesNotMatch(read('.gitattributes'), /build-status/, 'a plain text file: LF like the rest');
  });
});

describe('REQ-216: page 920 renders 24 x 40 in every state', () => {
  const green = statusOf([stopRun(okV, okT), 0, { sessionId: 's' }], [writeRun('pages/920.json', okV, null), 1, { sessionId: 's' }], [writeRun('engine/main.js', null, okT), 2, { sessionId: 's' }]);
  const red = statusOf([stopRun(okV, okT), 0, { sessionId: 's' }], [writeRun('engine/main.js', null, badT), 3, { sessionId: 's' }], [writeRun('pages/100.json', badV, null), 4, { sessionId: 's' }]);
  const empty = nextStatus(null, { hook: 'session-context', event: 'SessionStart', skipped: true }, { at: T0, sessionId: 's', newSession: true });
  const huge = nextStatus(null, writeRun('very/long/'.repeat(30) + 'name.js', { ok: false, summary: 'S'.repeat(300) }, { ok: false, total: 9_999_999_999, pass: 1, fail: 9_999_999_998 }),
    { at: T0, sessionId: 'z'.repeat(300) });
  huge.last.hook = 'h'.repeat(200);

  const cases = { green: { status: green }, failing: { status: red }, empty: { status: empty }, huge: { status: huge }, missing: { missing: true }, malformed: { malformed: true } };
  for (const [name, input] of Object.entries(cases)) {
    test(`${name}: exactly 24 rows of 40 cells, eight colours only`, () => assert24x40(build(input), name));
  }

  test('template rows agree with the row numbers the model colours', () => {
    const cells = (i) => def920.rows[i].cells;
    assert.match(cells(ROWS.state), /\{\{state\}\}/);
    assert.equal(def920.rows[ROWS.state].doubleHeight, true);
    assert.match(cells(ROWS.validator), /\{\{validator\}\}/);
    assert.match(cells(ROWS.tests), /\{\{tests\}\}/);
    ROWS.results.forEach((r, i) => assert.match(cells(r), new RegExp(`\\{\\{r${i}\\}\\}`)));
    assert.equal(cells(ROWS.strip).slice(0, STRIP_COL).trim(), 'Last 24');
    assert.equal(cells(ROWS.strip).slice(STRIP_COL, STRIP_COL + 24).trim(), '');
    assert.equal(cells(ROWS.strip).slice(STRIP_COL + 24).trim(), 'now');
    assert.equal(def920.view, 'buildstatus');
    assert.equal(def920.source, undefined);
    assert.equal(def920.credit, undefined);
    assert.equal(def920.rows.length, 24);
  });

  test('green: ALL GREEN <pass>/<total> in green, double height, not flashing; validator and tests rows PASS in green', () => {
    const p = build({ status: green });
    assert.equal(grid(p)[ROWS.state].trim(), 'ALL GREEN 520/520');
    assert.equal(p.rows[ROWS.state].doubleHeight, true);
    for (const c of p.rows[ROWS.state].cells) { assert.equal(c.fg, 'green'); assert.notEqual(c.flash, true); }
    assert.match(grid(p)[ROWS.validator], /^ Validator PASS all 14 page files valid\s*$/);
    assert.match(grid(p)[ROWS.tests], /^ Tests     PASS 520\/520\s*$/);
    assert.equal(p.rows[ROWS.validator].cells[0].fg, 'green');
    assert.equal(p.rows[ROWS.tests].cells[0].fg, 'green');
  });

  test('failing: "<n> FAILING <pass>/<total>" counts failing tests, in red and flashing; FAIL rows red; colour is never the only signal', () => {
    const p = build({ status: red });
    assert.equal(grid(p)[ROWS.state].trim(), '2 FAILING 518/520');
    for (const c of p.rows[ROWS.state].cells) { assert.equal(c.fg, 'red'); assert.equal(c.flash, true); }
    assert.match(grid(p)[ROWS.validator], /FAIL index: ERROR/);
    assert.match(grid(p)[ROWS.tests], /FAIL 2 of 520 fail/);
    const oneBad = statusOf([stopRun(okV, badT), 0, { sessionId: 's' }]);
    assert.equal(grid(build({ status: oneBad }))[ROWS.state].trim(), '2 FAILING 518/520');
  });

  test('failing validator with passing tests: VALIDATOR FAIL <pass>/<total>, red; the validator keeps its own row', () => {
    const bad = statusOf([stopRun(badV, okT), 0, { sessionId: 's' }]);
    const p = build({ status: bad });
    assert.equal(grid(p)[ROWS.state].trim(), 'VALIDATOR FAIL 520/520');
    assert.equal(p.rows[ROWS.state].cells[0].fg, 'red');
    assert.match(grid(p)[ROWS.validator], /FAIL index: ERROR/);
    assert.match(grid(p)[ROWS.tests], /PASS 520\/520/);
  });

  test('state line without test totals (validator only, or tests without numbers) never prints a bare n/n', () => {
    const onlyV = statusOf([writeRun('pages/920.json', okV, null), 0, { sessionId: 's' }]);
    assert.equal(grid(build({ status: onlyV }))[ROWS.state].trim(), 'ALL GREEN');
    for (const s of [green, red, onlyV, huge]) assert.doesNotMatch(grid(build({ status: s }))[ROWS.state], /\b\d\/\d\b/);
  });

  test('last 6 results: newest first, PASS green and FAIL red, local time (+09:00 test zone), file or event', () => {
    const p = build({ status: red });
    const rows = ROWS.results.map((r) => grid(p)[r]);
    assert.match(rows[0], /^ 18:18 FAIL val {2}pages\/100\.json\s*$/);
    assert.match(rows[1], /^ 18:17 FAIL test engine\/main\.js\s*$/);
    assert.match(rows[2], /^ 18:14 PASS v\+t {2}Stop\s*$/);
    assert.equal(rows[3].trim(), '');
    assert.equal(p.rows[ROWS.results[0]].cells[1].fg, 'red');
    assert.equal(p.rows[ROWS.results[2]].cells[1].fg, 'green');
    const full = statusOf(...Array.from({ length: 9 }, (_, i) => [writeRun(`test/t${i}.js`, null, okT), i, { sessionId: 's' }]));
    const f = build({ status: full });
    assert.match(grid(f)[ROWS.results[0]], /test\/t8\.js/);
    assert.match(grid(f)[ROWS.results[5]], /test\/t3\.js/);
  });

  test('last hook, file and event; run time in local time with the zone offset and its age', () => {
    const p = build({ status: green });
    const g = grid(p);
    assert.match(g[5], /^ Hook {2}check-after-write\s*$/);
    assert.match(g[6], /^ File {2}engine\/main\.js\s*$/);
    assert.match(g[7], /^ Run {3}03Dec 18:16 \+09:00 \(3 min ago\)\s*$/);
    const stop = grid(build({ status: statusOf([stopRun(okV, okT), 0, { sessionId: 's' }]) }));
    assert.match(stop[6], /^ Event Stop\s*$/);
    assert.match(grid(build({ status: empty }))[6], /^ Event SessionStart \(no check\)\s*$/);
    assert.match(g[10], /^ Session: 4 checks run, 0 failing\s*$/);
    // A different zone moves the clock, and the age grows with `now`.
    const west = buildStatusBindings({ status: green }, NOW + 2 * 3600 * 1000, { tzOffsetMin: -300 });
    assert.match(west.when, /^ Run {3}03Dec 04:16 -05:00 \(2 h ago\)$/);
  });

  test('strip: oldest at the left, newest at the right, green G and red R blocks, shorter strips right-aligned', () => {
    const p = build({ status: red }); // strip is newest first: R R G
    const row = p.rows[ROWS.strip].cells;
    assert.equal(row.slice(0, STRIP_COL).map((c) => c.ch).join('').trim(), 'Last 24');
    const blocks = row.slice(STRIP_COL, STRIP_COL + 24);
    assert.equal(blocks.slice(0, 21).every((c) => c.ch === ' '), true);
    assert.deepEqual(blocks.slice(21).map((c) => [c.ch, c.fg]), [['\u2588', 'green'], ['\u2588', 'red'], ['\u2588', 'red']]);
    assert.equal(row.slice(STRIP_COL + 24).map((c) => c.ch).join('').trim(), 'now');
    const many = { ...green, strip: 'GRGRGRGRGRGRGRGRGRGRGRGR' };
    const m = build({ status: many }).rows[ROWS.strip].cells.slice(STRIP_COL, STRIP_COL + 24);
    assert.ok(m.every((c) => c.ch === '\u2588'));
    assert.equal(m[23].fg, 'green'); // newest = first char of the string
    assert.equal(m[0].fg, 'red');
  });

  test('empty record: NO CHECKS YET in yellow, not flashing, with a line saying so', () => {
    const p = build({ status: empty });
    assert.equal(grid(p)[ROWS.state].trim(), 'NO CHECKS YET');
    for (const c of p.rows[ROWS.state].cells) { assert.equal(c.fg, 'yellow'); assert.notEqual(c.flash, true); }
    assert.match(grid(p)[ROWS.validator], /not run yet/);
    assert.match(grid(p)[ROWS.results[0]], /no check has run yet/);
  });

  test('missing file: NO STATUS FILE in yellow with an explanation, nothing invented, honesty note still there', () => {
    const p = build({ missing: true });
    const g = grid(p);
    assert.equal(g[ROWS.state].trim(), 'NO STATUS FILE');
    assert.equal(p.rows[ROWS.state].cells[0].fg, 'yellow');
    assert.match(g[5], /data\/build-status\.json was not found/);
    assert.ok(!g.some((l) => /PASS|FAIL|ALL GREEN/.test(l)));
    assert.match(g.join('\n'), /Public site: state at the last commit/);
    assert.equal(stateOf({ missing: true }), 'missing');
  });

  test('unreadable file: STATUS FILE UNREADABLE in red, not flashing; wrong shapes and bad JSON are all unreadable', () => {
    const p = build({ malformed: true });
    assert.equal(grid(p)[ROWS.state].trim(), 'STATUS FILE UNREADABLE');
    for (const c of p.rows[ROWS.state].cells) { assert.equal(c.fg, 'red'); assert.notEqual(c.flash, true); }
    for (const body of ['', 'not json', '[]', 'null', '42', '{}', '{"v":2}', JSON.stringify({ ...green, v: 2 }), JSON.stringify({ ...green, recent: 'x' }), JSON.stringify({ ...green, updatedAt: 'yesterday' }), JSON.stringify({ ...green, session: null })]) {
      assert.deepEqual(parseBuildStatus(body), { malformed: true }, body.slice(0, 40));
    }
    assert.ok(parseBuildStatus(JSON.stringify(green)).status);
  });

  test('hostile values in a parsed file still render 24 x 40 (wrong types, nulls, huge numbers)', () => {
    const weird = JSON.parse(JSON.stringify(green));
    weird.standing = { validator: 'x', tests: { ok: 1, total: 'many', pass: null } };
    weird.recent = [null, 5, { at: 'bad', ok: true, what: 'zzz', file: 7 }, { ok: false }];
    weird.last.file = { a: 1 };
    weird.session = { checks: 1e300, failing: -5 };
    const parsed = parseBuildStatus(JSON.stringify(weird));
    assert.ok(parsed.status);
    assert24x40(build(parsed), 'weird');
  });
});

describe('REQ-217: loading, refresh and place of page 920', () => {
  test('loadBuildStatus: ok, malformed, HTTP error and network error; same-origin relative URL, no-store', async () => {
    assert.equal(STATUS_URL, 'data/build-status.json');
    assert.doesNotMatch(STATUS_URL, /^[a-z]+:|^\/\//i);
    const seen = [];
    const mk = (res) => async (url, init) => { seen.push([url, init]); if (res instanceof Error) throw res; return res; };
    const good = JSON.stringify(nextStatus(null, stopRun(okV, okT), { at: T0 }));
    assert.ok((await loadBuildStatus(mk({ ok: true, text: async () => good }))).status);
    assert.deepEqual(await loadBuildStatus(mk({ ok: true, text: async () => '{oops' })), { malformed: true });
    assert.deepEqual(await loadBuildStatus(mk({ ok: false, status: 404 })), { missing: true });
    assert.deepEqual(await loadBuildStatus(mk(new TypeError('failed to fetch'))), { missing: true });
    assert.deepEqual(await loadBuildStatus(mk({ ok: true, text: async () => { throw new Error('body'); } })), { missing: true });
    assert.ok(seen.every(([u, init]) => u === 'data/build-status.json' && init.cache === 'no-store'));
  });

  test('main.js re-reads every 3 s through a page timer, checks the navigation token, skips identical redraws, no setInterval', () => {
    assert.equal(STATUS_REFRESH_MS, 3000);
    const main = read('engine', 'main.js');
    const fn = main.slice(main.indexOf('async function renderBuildStatusPage'), main.indexOf('function showNotFound'));
    assert.match(fn, /loadBuildStatus\(/);
    assert.match(fn, /navToken !== _navToken/);
    assert.match(fn, /registerTimer\(setTimeout\(/);
    assert.match(fn, /releaseTimer\(id\)/);
    assert.match(fn, /STATUS_REFRESH_MS/);
    assert.match(fn, /JSON\.stringify\(_drawn\.resolved\?\.rows\) === JSON\.stringify\(resolved\.rows\)/);
    assert.match(main, /pageDef\.view === 'buildstatus'/);
    assert.match(main, /pageDef\.view === 'buildstatus'\) && _drawn/, 'a reveal toggle repaints the last picture');
    assert.doesNotMatch(main, /setInterval/);
    const view = read('engine', 'build-status-view.js');
    assert.doesNotMatch(view, /setInterval|setTimeout|localStorage|document\.|window\./);
    for (const m of view.matchAll(/^import .* from '([^']+)'/gm)) assert.match(m[1], /^\.\/(renderer|kiosk-log-view)\.js$/);
  });

  test('the honesty note is on the page, in plain words, and nothing claims live data', () => {
    const g = grid(build({ status: statusOf([stopRun(okV, okT), 0, { sessionId: 's' }]) })).join(' ').replace(/\s+/g, ' ');
    assert.match(g, /Public site: state at the last commit\. Live updates only when served from a working tree where hooks run\./);
    assert.doesNotMatch(g, /\blive data\b/i);
  });

  test('page 100 lists 920 in slot 12 and the earlier slots did not move; the kiosk list has no 920', () => {
    const idx = JSON.parse(read('pages', '100.json'));
    assert.match(idx.rows[13].cells, /^ 110 What is this\? {3}920 Build status {3}$/);
    assert.ok(!idx.kiosk.includes(920));
    assert.deepEqual(idx.kiosk, [100, 110, 200, 300, 400, 500, 600, 610, 620, 621]);
    assert.match(idx.rows[12].cells, /^ 610 Daejeon today {3}910 Kiosk log {6}$/);
    const used = idx.rows.slice(8, 16).flatMap((r) => [r.cells.slice(0, 20), r.cells.slice(20)]).filter((h) => /\d{3}/.test(h)).length;
    assert.equal(used, 14); // 620 and 621 took slots 13 and 14 in Rules round 3
  });

  test('920 never rotates: the engine drops it and the validator refuses it', () => {
    assert.deepEqual(normaliseKioskPages([100, 920, 200]), [100, 200]);
    assert.match(validateKiosk(new Map([[100, { kiosk: [100, 920] }], [920, {}]])).join('\n'), /must not include page 920/);
  });

  test('the status file is not one of the kiosk bytes and the page uses no other origin', () => {
    const main = read('engine', 'main.js');
    assert.doesNotMatch(read('engine', 'build-status-view.js'), /https?:\/\//);
    assert.ok(!/DEFAULT_KIOSK_PAGES\s*=\s*Object\.freeze\(\[[^\]]*920/.test(read('engine', 'kiosk.js')));
    assert.ok(main.includes('buildStatusPage'));
  });
});
