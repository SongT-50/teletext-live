/**
 * test/grid-invariant.js
 * Property-based 40 × 24 invariant test.
 *
 * Hand-rolled generator produces 1 000 random page objects per run.
 * After calling resolveBindings() on each, asserts:
 *   - page.rows.length === 24
 *   - every row's cells array has length === 40
 *
 * Run with: node --test test/grid-invariant.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM shim (renderer.js uses document.createElement in renderPage only;
// resolveBindings and enforceRowCells are pure logic).
globalThis.document = {
  createElement(tag) {
    return {
      className: '',
      dataset: {},
      textContent: '',
      children: [],
      appendChild(child) { this.children.push(child); },
      set innerHTML(v) { if (v === '') this.children = []; },
    };
  },
};

import { resolveBindings, enforceRowCells } from '../engine/renderer.js';

// ── Generator ──────────────────────────────────────────────────────────

const COLOURS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
const ROGUE   = ['purple', 'orange', 'pink', 'teal']; // invalid colours to inject occasionally

/** Deterministic pseudo-random from a seed (xorshift32). */
function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return function rand() {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };
}

function randInt(rand, min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

function randChoice(rand, arr) {
  return arr[randInt(rand, 0, arr.length - 1)];
}

function randString(rand, minLen, maxLen) {
  const len = randInt(rand, minLen, maxLen);
  let s = '';
  for (let i = 0; i < len; i++) {
    // printable ASCII 32-126, plus occasional Unicode block chars
    const r = rand();
    if (r < 0.05) {
      s += String.fromCodePoint(0x2580 + randInt(rand, 0, 31));
    } else if (r < 0.10) {
      // Sextant mosaics (REQ-133): outside the BMP, two UTF-16 units each
      s += String.fromCodePoint(0x1FB00 + randInt(rand, 0, 59));
    } else {
      s += String.fromCharCode(randInt(rand, 32, 126));
    }
  }
  return s;
}

/** Generate a random cell object. */
function randCell(rand) {
  return {
    ch:      randString(rand, 1, 1),
    fg:      rand() < 0.1 ? randChoice(rand, ROGUE) : randChoice(rand, COLOURS),
    bg:      rand() < 0.1 ? randChoice(rand, ROGUE) : randChoice(rand, COLOURS),
    flash:   rand() < 0.1,
    conceal: rand() < 0.1,
  };
}

/**
 * Generate a random page object (may have 0–30 rows of various cell forms).
 * Intentionally includes edge cases: empty strings, over-long strings, cell arrays
 * of wrong length, template strings with bindings.
 */
function randPage(rand) {
  const numRows = randInt(rand, 0, 30); // may be more or fewer than 24
  const rows = [];

  for (let i = 0; i < numRows; i++) {
    const form = randInt(rand, 0, 2);
    let cells;
    switch (form) {
      case 0:
        // Plain string of random length
        cells = randString(rand, 0, 80);
        break;
      case 1: {
        // Cell array of random length
        const len = randInt(rand, 0, 60);
        cells = Array.from({ length: len }, () => randCell(rand));
        break;
      }
      case 2:
        // Template string with placeholders
        cells = `{{city}} temp {{temp}}°C  ${randString(rand, 0, 20)}`;
        break;
    }

    rows.push({
      fg:           rand() < 0.1 ? randChoice(rand, ROGUE) : randChoice(rand, COLOURS),
      bg:           rand() < 0.1 ? randChoice(rand, ROGUE) : randChoice(rand, COLOURS),
      doubleHeight: rand() < 0.1,
      cells,
    });
  }

  return { page: randInt(rand, 100, 999), title: 'TEST', rows };
}

/** Sample bindings map to resolve templates against. */
const SAMPLE_BINDINGS = {
  city:  'Seoul',
  temp:  '22',
  rate:  '0.7812',
  lat:   '51.50',
  lon:   '-0.12',
};

// ── Tests ──────────────────────────────────────────────────────────────

test('40 × 24 invariant holds across 1 000 random page objects', () => {
  // Suppress console.warn for unknown colour warnings (expected in this test)
  const origWarn = console.warn;
  console.warn = () => {};

  const RUNS = 1000;
  let failures = 0;
  const failDetails = [];

  for (let seed = 1; seed <= RUNS; seed++) {
    const rand = makeRng(seed);
    const page = randPage(rand);
    const resolved = resolveBindings(page, SAMPLE_BINDINGS);

    if (resolved.rows.length !== 24) {
      failures++;
      failDetails.push(`seed ${seed}: rows.length = ${resolved.rows.length} (expected 24)`);
      continue;
    }

    for (let r = 0; r < resolved.rows.length; r++) {
      const row = resolved.rows[r];
      if (!Array.isArray(row.cells)) {
        failures++;
        failDetails.push(`seed ${seed}, row ${r}: cells is not an array (${typeof row.cells})`);
      } else if (row.cells.length !== 40) {
        failures++;
        failDetails.push(`seed ${seed}, row ${r}: cells.length = ${row.cells.length} (expected 40)`);
      }
    }
  }

  console.warn = origWarn;

  if (failures > 0) {
    const sample = failDetails.slice(0, 5).join('\n  ');
    assert.fail(
      `${failures} invariant violation(s) found in ${RUNS} runs:\n  ${sample}${failures > 5 ? `\n  ...and ${failures - 5} more` : ''}`
    );
  }
});

test('resolveBindings always returns exactly 24 rows for 0-row page', () => {
  const page = { page: 100, rows: [] };
  const resolved = resolveBindings(page, {});
  assert.equal(resolved.rows.length, 24);
  resolved.rows.forEach((row, i) => {
    assert.equal(row.cells.length, 40, `row ${i} should have 40 cells`);
  });
});

test('resolveBindings always returns exactly 24 rows for 50-row page (truncated)', () => {
  const page = {
    page: 100,
    rows: Array.from({ length: 50 }, () => ({ fg: 'white', bg: 'black', cells: 'x' })),
  };
  const resolved = resolveBindings(page, {});
  assert.equal(resolved.rows.length, 24);
  resolved.rows.forEach((row, i) => {
    assert.equal(row.cells.length, 40, `row ${i} should have 40 cells`);
  });
});

test('enforceRowCells always produces exactly 40 cells for any input', () => {
  const origWarn = console.warn;
  console.warn = () => {};

  const cases = [
    ['', 'white', 'black'],
    ['x', 'cyan', 'blue'],
    ['A'.repeat(100), 'red', 'black'],
    [[], 'white', 'black'],
    [Array.from({ length: 1 }, () => ({ ch: 'A', fg: 'white', bg: 'black' })), 'white', 'black'],
    [Array.from({ length: 100 }, () => ({ ch: 'B', fg: 'green', bg: 'black' })), 'white', 'black'],
    [null, 'white', 'black'],
    [undefined, 'white', 'black'],
    [42, 'white', 'black'],
  ];

  cases.forEach(([cells, fg, bg], i) => {
    const result = enforceRowCells(cells, fg, bg);
    assert.equal(result.length, 40, `case ${i}: expected 40 cells`);
  });

  console.warn = origWarn;
});
