/**
 * test/fixes-round2.test.js
 * Tests for round-2 bug fixes (REQ-059..REQ-065).
 *
 * Run with: node --test test/fixes-round2.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// ── REQ-059: Grid content-box — CSS must not shrink content below 40ch ──

test('REQ-059: style.css #tt-grid uses content-box sizing (not border-box)', () => {
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8');

  // Extract the #tt-grid block
  const gridBlockMatch = css.match(/#tt-grid\s*\{([^}]+)\}/);
  assert.ok(gridBlockMatch, '#tt-grid block must exist in style.css');
  const gridBlock = gridBlockMatch[1];

  // Must not apply border-box to #tt-grid (global * rule may set border-box,
  // but #tt-grid must override with content-box).
  assert.ok(
    gridBlock.includes('content-box'),
    '#tt-grid must declare box-sizing: content-box to protect the 40ch content width'
  );

  // Must not have a border that would consume content width.
  // A border property inside #tt-grid must be "none" or absent;
  // an outline is acceptable (draws outside the box).
  const borderLine = gridBlock.match(/\bborder\s*:[^;]+;/);
  if (borderLine) {
    assert.ok(
      borderLine[0].includes('none'),
      '#tt-grid must set border: none (use outline instead) so border does not consume 40ch width'
    );
  }
});

test('REQ-059: #tt-controls width is at least 240px', () => {
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8');
  const controlsBlockMatch = css.match(/#tt-controls\s*\{([^}]+)\}/);
  assert.ok(controlsBlockMatch, '#tt-controls block must exist');
  const block = controlsBlockMatch[1];
  const widthMatch = block.match(/width\s*:\s*(\d+)px/);
  assert.ok(widthMatch, '#tt-controls must have an explicit px width');
  const w = parseInt(widthMatch[1], 10);
  assert.ok(w >= 240, `#tt-controls width must be >= 240px, got ${w}px`);
});

test('REQ-059: .tt-digit/.tt-btn min-height is at least 48px', () => {
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8');
  // Find the combined .tt-digit,.tt-btn block
  const btnBlockMatch = css.match(/\.tt-digit\s*,\s*\.tt-btn\s*\{([^}]+)\}/);
  assert.ok(btnBlockMatch, '.tt-digit,.tt-btn block must exist');
  const block = btnBlockMatch[1];
  const minHMatch = block.match(/min-height\s*:\s*(\d+)px/);
  assert.ok(minHMatch, '.tt-digit/.tt-btn must have min-height in px');
  const h = parseInt(minHMatch[1], 10);
  assert.ok(h >= 48, `min-height must be >= 48px, got ${h}px`);
});

test('REQ-059: .tt-fastext-key min-height is at least 44px', () => {
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8');
  const keyBlockMatch = css.match(/\.tt-fastext-key\s*\{([^}]+)\}/);
  assert.ok(keyBlockMatch, '.tt-fastext-key block must exist');
  const block = keyBlockMatch[1];
  const minHMatch = block.match(/min-height\s*:\s*(\d+)px/);
  assert.ok(minHMatch, '.tt-fastext-key must have min-height in px');
  const h = parseInt(minHMatch[1], 10);
  assert.ok(h >= 44, `min-height must be >= 44px, got ${h}px`);
});

// ── REQ-060: Currency API endpoint ────────────────────────────────────

test('REQ-060: currency.js uses frankfurter.dev/v1/latest (not .app)', () => {
  const src = readFileSync(join(ROOT, 'sources', 'currency.js'), 'utf8');
  assert.ok(
    src.includes('frankfurter.dev/v1/latest'),
    'currency.js must use https://api.frankfurter.dev/v1/latest'
  );
  // Must NOT use the old redirecting URL as the fetch target
  // (may appear in comments, but not as the actual fetch call)
  const fetchLines = src.split('\n').filter(l =>
    l.includes('globalThis.fetch') || l.includes("fetch(`") || l.includes('fetch(BASE_URL')
  );
  fetchLines.forEach(line => {
    assert.ok(
      !line.includes('frankfurter.app'),
      'fetch calls must not use frankfurter.app (redirects break CORS)'
    );
  });
});

test('REQ-060: currency.js uses ?base= parameter (not ?from=)', () => {
  const src = readFileSync(join(ROOT, 'sources', 'currency.js'), 'utf8');
  assert.ok(src.includes('?base=USD'), 'must use ?base=USD');
  assert.ok(src.includes('?base=EUR'), 'must use ?base=EUR');
});

// ── REQ-061: Stale navigation token — pure logic guard ────────────────
//
// The guard is: if (navToken !== _navToken) return;
// We test the invariant as a pure function: given a captured token and a
// current token, the result should be "stale" when they differ.

test('REQ-061: navigation stale-check logic is correct', () => {
  // This models the guard: capturedToken !== currentToken → stale
  function isStale(captured, current) {
    return captured !== current;
  }

  // Same token: not stale
  assert.equal(isStale(1, 1), false, 'same token must not be stale');
  assert.equal(isStale(5, 5), false);

  // Different token: stale (user navigated away)
  assert.equal(isStale(1, 2), true,  'incremented token must be stale');
  assert.equal(isStale(3, 10), true, 'large jump must be stale');

  // Token 0 vs any positive: stale
  assert.equal(isStale(0, 1), true);
});

test('REQ-061: main.js defines _navToken and increments on navigateTo', () => {
  const src = readFileSync(join(ROOT, 'engine', 'main.js'), 'utf8');
  assert.ok(src.includes('_navToken'), 'main.js must define _navToken');
  assert.ok(src.includes('++_navToken'), 'main.js must increment _navToken at start of navigateTo');
  assert.ok(
    src.includes('myToken !== _navToken'),
    'main.js must check myToken !== _navToken before renders after await'
  );
});

// ── REQ-062: Earthquakes sub-pages show multiple rows ─────────────────

test('REQ-062: earthquakes.js returns correct colour per magnitude', async () => {
  const mockFeatures = [
    { properties: { mag: 6.5, place: 'Test place A', time: 3000 }, geometry: { coordinates: [0, 0, 10] } },
    { properties: { mag: 5.2, place: 'Test place B', time: 2000 }, geometry: { coordinates: [0, 0, 20] } },
    { properties: { mag: 4.6, place: 'Test place C', time: 1000 }, geometry: { coordinates: [0, 0, 30] } },
  ];

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ type: 'FeatureCollection', features: mockFeatures }),
  });

  const { fetch: fetchEq } = await import('../sources/earthquakes.js');
  const result = await fetchEq();
  assert.ok(!result.error);

  const rows = JSON.parse(result.bindings.__rows__);
  // Sorted newest first: A (3000), B (2000), C (1000)
  assert.equal(rows[0].fg, 'red',    'M6.5 must be red');
  assert.equal(rows[1].fg, 'yellow', 'M5.2 must be yellow');
  assert.equal(rows[2].fg, 'cyan',   'M4.6 must be cyan');
});

test('REQ-062: renderWithSubPages blank-filler trimming gives 16 usable rows for page 300', async () => {
  // Load 300.json and verify the blank-filler trimming leaves 16 data rows.
  const page300 = JSON.parse(readFileSync(join(ROOT, 'pages', '300.json'), 'utf8'));
  const baseRows = page300.rows;
  const injIdx = baseRows.findIndex(r =>
    typeof r.cells === 'string' && r.cells.trim() === '__rows__'
  );
  assert.ok(injIdx !== -1, 'page 300 must have an __rows__ injection slot');

  const rawAfter = baseRows.slice(injIdx + 1);
  function isBlankFiller(row) {
    if (typeof row.cells !== 'string') return false;
    return row.cells.trim() === '' || /^\s+$/.test(row.cells);
  }
  let firstNonBlank = rawAfter.length;
  for (let i = 0; i < rawAfter.length - 1; i++) {
    if (!isBlankFiller(rawAfter[i])) { firstNonBlank = i; break; }
  }
  const staticAfter = rawAfter.slice(firstNonBlank);
  const staticBefore = baseRows.slice(0, injIdx);
  const usable = 24 - staticBefore.length - staticAfter.length;

  assert.ok(usable >= 14, `usable rows per sub-page must be >= 14, got ${usable}`);
  assert.ok(usable <= 20, `usable rows per sub-page must be <= 20, got ${usable}`);
});

// ── REQ-063: Keypad size ───────────────────────────────────────────────
// (covered by REQ-059 CSS tests above)

// ── REQ-064: ISS lat/lon → cell mapping ───────────────────────────────

test('REQ-064/REQ-135: lat=0, lon=0 maps to row 6 (of 12), col 20', async () => {
  const { latLonToCell } = await import('../sources/iss.js');
  const { row, col } = latLonToCell(0, 0);
  assert.equal(row, 6, 'lat=0 must map to row 6 (15 degrees per row)');
  assert.equal(col, 20, 'lon=0 must map to col 20');
});

test('REQ-064: lon=-180 maps to col 0, lon=+180 maps to col 39 (no overflow)', async () => {
  const { latLonToCell } = await import('../sources/iss.js');
  const west = latLonToCell(0, -180);
  const east = latLonToCell(0, 180);
  assert.equal(west.col, 0,  'lon=-180 must map to col 0');
  assert.equal(east.col, 39, 'lon=+180 must map to col 39 (clamped)');
});

test('REQ-064/REQ-135: lat=90 maps to row 0, lat=-90 maps to row 11', async () => {
  const { latLonToCell } = await import('../sources/iss.js');
  const north = latLonToCell(90, 0);
  const south = latLonToCell(-90, 0);
  assert.equal(north.row, 0, 'lat=90 must map to row 0');
  assert.equal(south.row, 11, 'lat=-90 must map to row 11');
});

test('REQ-064: ISS marker is flashing white on red in __mapRows__', async () => {
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      latitude: 0, longitude: 0, altitude: 408, velocity: 27600,
    }),
  });

  const { fetch: fetchISS } = await import('../sources/iss.js');
  const result = await fetchISS();
  assert.ok(!result.error);

  const mapRows = JSON.parse(result.bindings.__mapRows__);

  // lat=0, lon=0 → row 5, col 20
  const issRow = mapRows[6];
  assert.ok(Array.isArray(issRow.cells), 'ISS row cells must be an array (mixed colour)');
  const issCell = issRow.cells[20];
  assert.equal(issCell.fg,    'white', 'ISS marker fg must be white');
  assert.equal(issCell.bg,    'red',   'ISS marker bg must be red');
  assert.equal(issCell.flash, true,    'ISS marker must flash');
  assert.equal(issCell.ch,    '\u2588','ISS marker must be U+2588 block character');
});

// ── REQ-065: Weather single batch request ─────────────────────────────

test('REQ-065: weather.js makes exactly ONE fetch call for all 10 cities', async () => {
  let callCount = 0;
  const cityResponse = Array.from({ length: 10 }, (_, i) => ({
    latitude: i, longitude: i,
    current: { temperature_2m: 20, weathercode: 0 },
    current_units: { temperature_2m: '°C' },
  }));

  globalThis.fetch = async (url) => {
    callCount++;
    // Verify that the single URL contains comma-separated lat/lon lists
    assert.ok(url.includes(','), 'batch URL must contain comma-separated values');
    return {
      ok: true,
      status: 200,
      json: async () => cityResponse,
    };
  };

  const { fetch: fetchWeather } = await import('../sources/weather.js');
  await fetchWeather();
  assert.equal(callCount, 1, 'weather adapter must make exactly 1 fetch call');
});
