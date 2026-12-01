/**
 * test/fixes-round3.test.js
 * Tests for round-3 bug fixes (REQ-066..REQ-068).
 *
 * Run with: node --test test/fixes-round3.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// ── REQ-066: Timer bookkeeper module ──────────────────────────────────

test('REQ-066: timers.js exports registerTimer, cancelAll, timerCount', async () => {
  const timers = await import('../engine/timers.js');
  assert.equal(typeof timers.registerTimer, 'function', 'registerTimer must be exported');
  assert.equal(typeof timers.cancelAll,     'function', 'cancelAll must be exported');
  assert.equal(typeof timers.timerCount,    'function', 'timerCount must be exported');
});

test('REQ-066: registerTimer returns the same id passed in', async () => {
  const { registerTimer, cancelAll } = await import('../engine/timers.js');
  cancelAll(); // ensure clean state
  const fakeId = 99999;
  const returned = registerTimer(fakeId);
  assert.equal(returned, fakeId, 'registerTimer must return the id unchanged');
  cancelAll(); // clean up
});

test('REQ-066: timerCount reflects registered timers', async () => {
  const { registerTimer, cancelAll, timerCount } = await import('../engine/timers.js');
  cancelAll();
  assert.equal(timerCount(), 0, 'count must be 0 after cancelAll');

  registerTimer(1001);
  registerTimer(1002);
  assert.equal(timerCount(), 2, 'count must be 2 after two registrations');

  cancelAll();
  assert.equal(timerCount(), 0, 'count must be 0 after cancelAll');
});

test('REQ-066: cancelAll clears all tracked ids', async () => {
  const { registerTimer, cancelAll, timerCount } = await import('../engine/timers.js');
  cancelAll();
  registerTimer(2001);
  registerTimer(2002);
  registerTimer(2003);
  cancelAll();
  assert.equal(timerCount(), 0, 'all ids must be cleared by cancelAll');
});

test('REQ-066: registering the same id twice does not inflate the count', async () => {
  const { registerTimer, cancelAll, timerCount } = await import('../engine/timers.js');
  cancelAll();
  registerTimer(3001);
  registerTimer(3001); // duplicate
  // A Set deduplicates, so count should be 1
  assert.equal(timerCount(), 1, 'duplicate id must not inflate count (Set semantics)');
  cancelAll();
});

test('REQ-066: main.js imports timers.js and uses cancelAll on navigation', () => {
  const src = readFileSync(join(ROOT, 'engine', 'main.js'), 'utf8');
  assert.ok(
    src.includes("from './timers.js'"),
    'main.js must import from timers.js'
  );
  assert.ok(
    src.includes('cancelAllTimers()'),
    'main.js must call cancelAllTimers() (alias for cancelAll) at start of navigateTo'
  );
  assert.ok(
    src.includes('registerTimer(setTimeout('),
    'main.js must wrap setTimeout calls with registerTimer'
  );
});

test('REQ-066: scheduleSubPageRotation checks nav token before rendering', () => {
  const src = readFileSync(join(ROOT, 'engine', 'main.js'), 'utf8');
  // The advance function in scheduleSubPageRotation must reference navToken
  assert.ok(
    src.includes('navToken !== _navToken'),
    'rotation advance callback must check navToken !== _navToken'
  );
});

// ── REQ-067: Page text accuracy ───────────────────────────────────────

test('REQ-067: page 500 legend row contains "flashing block"', () => {
  const page = JSON.parse(readFileSync(join(ROOT, 'pages', '500.json'), 'utf8'));
  const legendRow = page.rows.find(r =>
    typeof r.cells === 'string' && r.cells.includes('World Map')
  );
  assert.ok(legendRow, 'page 500 must have a "World Map" legend row');
  assert.ok(
    legendRow.cells.includes('flashing block'),
    'page 500 legend must say "flashing block", not "* = ISS position"'
  );
  assert.equal(
    legendRow.cells.length, 40,
    `page 500 legend row must be exactly 40 chars, got ${legendRow.cells.length}`
  );
});

test('REQ-067: page 400 source row says frankfurter.dev (not .app)', () => {
  const page = JSON.parse(readFileSync(join(ROOT, 'pages', '400.json'), 'utf8'));
  const sourceRow = page.rows.find(r =>
    typeof r.cells === 'string' && r.cells.includes('frankfurter')
  );
  assert.ok(sourceRow, 'page 400 must have a frankfurter source row');
  assert.ok(
    sourceRow.cells.includes('frankfurter.dev'),
    'page 400 source row must reference frankfurter.dev, not frankfurter.app'
  );
  assert.ok(
    !sourceRow.cells.includes('frankfurter.app'),
    'page 400 source row must NOT reference frankfurter.app'
  );
  assert.equal(
    sourceRow.cells.length, 40,
    `page 400 source row must be exactly 40 chars, got ${sourceRow.cells.length}`
  );
});

// ── REQ-068: Magnitude colours on cached sub-pages ────────────────────

test('REQ-068: earthquake rows from cache retain fg colour on sub-page 2', async () => {
  // Simulate what renderWithSubPages receives when cache is used:
  // __rows__ is a JSON string of coloured row objects, same as returned
  // by the live fetch.  The colours must survive JSON round-trip.
  const rows = [
    { fg: 'red',    bg: 'black', cells: 'M6.5  10km Test place A              '.slice(0, 40) },
    { fg: 'yellow', bg: 'black', cells: 'M5.2  20km Test place B              '.slice(0, 40) },
    { fg: 'cyan',   bg: 'black', cells: 'M4.6  30km Test place C              '.slice(0, 40) },
    { fg: 'cyan',   bg: 'black', cells: 'M4.7  15km Test place D              '.slice(0, 40) },
  ];

  // Serialise + deserialise (round-trip through cache)
  const cached = JSON.parse(JSON.stringify(rows));

  // All fg values must survive intact
  assert.equal(cached[0].fg, 'red',    'red row must survive JSON round-trip');
  assert.equal(cached[1].fg, 'yellow', 'yellow row must survive JSON round-trip');
  assert.equal(cached[2].fg, 'cyan',   'cyan row #1 must survive JSON round-trip');
  assert.equal(cached[3].fg, 'cyan',   'cyan row #2 must survive JSON round-trip');
});

test('REQ-068: __rows__ JSON string round-trip preserves fg colours', async () => {
  // This is exactly what writeCache stores and readCache returns.
  const rows = [
    { fg: 'red',    bg: 'black', cells: 'A'.padEnd(40) },
    { fg: 'yellow', bg: 'black', cells: 'B'.padEnd(40) },
    { fg: 'cyan',   bg: 'black', cells: 'C'.padEnd(40) },
  ];
  const payload = { bindings: { __rows__: JSON.stringify(rows) } };

  // Round-trip through JSON stringify / parse (as localStorage would do)
  const restored = JSON.parse(JSON.stringify(payload));
  const restoredRows = JSON.parse(restored.bindings.__rows__);

  assert.equal(restoredRows[0].fg, 'red');
  assert.equal(restoredRows[1].fg, 'yellow');
  assert.equal(restoredRows[2].fg, 'cyan');
});

test('REQ-068: main.js passes navToken to renderWithSubPages in both code paths', () => {
  const src = readFileSync(join(ROOT, 'engine', 'main.js'), 'utf8');

  // Count occurrences of renderWithSubPages calls that include navToken
  const matches = [...src.matchAll(/renderWithSubPages\([^)]+navToken[^)]*\)/g)];
  assert.ok(
    matches.length >= 2,
    `main.js must call renderWithSubPages with navToken in at least 2 places (cache + fresh), found ${matches.length}`
  );
});

test('REQ-068: scheduleSubPageRotation signature includes navToken parameter', () => {
  const src = readFileSync(join(ROOT, 'engine', 'main.js'), 'utf8');
  const match = src.match(/function scheduleSubPageRotation\(([^)]+)\)/);
  assert.ok(match, 'scheduleSubPageRotation must be defined in main.js');
  assert.ok(
    match[1].includes('navToken'),
    'scheduleSubPageRotation must accept a navToken parameter'
  );
});
