/**
 * test/renderer.test.js
 * Unit tests for engine/renderer.js
 * Run with: node --test test/renderer.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

// ── Minimal DOM shim ───────────────────────────────────────────────────
// renderer.js uses document.createElement but only in renderPage().
// We test enforceRowCells, resolveTemplate, and resolveBindings directly
// (they are pure logic). For renderPage we provide a lightweight shim.

class FakeSpan {
  constructor() {
    this.className = '';
    this.dataset = {};
    this.textContent = '';
    this.children = [];
  }
  appendChild(child) { this.children.push(child); }
}

class FakeDiv extends FakeSpan {}

const fakeDocument = {
  createElement(tag) {
    return tag === 'span' ? new FakeSpan() : new FakeDiv();
  },
};

// Inject into globalThis so renderer.js can use it
globalThis.document = fakeDocument;

// Also stub console.warn so we can spy on it
let _warnMessages = [];
const _origWarn = console.warn;
console.warn = (...args) => { _warnMessages.push(args.join(' ')); };

// ── Import after shim ──────────────────────────────────────────────────
import {
  enforceRowCells,
  resolveTemplate,
  resolveBindings,
  PLACEHOLDER,
  renderPage,
  setReveal,
  getReveal,
} from '../engine/renderer.js';

// ── Helpers ────────────────────────────────────────────────────────────

function clearWarns() { _warnMessages = []; }
function hasWarn(substring) {
  return _warnMessages.some(m => m.includes(substring));
}

// ── Tests: enforceRowCells ─────────────────────────────────────────────

test('enforceRowCells: short string is padded to 40', () => {
  const cells = enforceRowCells('HI', 'cyan', 'black');
  assert.equal(cells.length, 40);
  assert.equal(cells[0].ch, 'H');
  assert.equal(cells[1].ch, 'I');
  // All remaining cells are spaces with the row fg/bg
  for (let i = 2; i < 40; i++) {
    assert.equal(cells[i].ch, ' ', `cell ${i} should be space`);
    assert.equal(cells[i].fg, 'cyan', `cell ${i} fg should be cyan`);
  }
});

test('enforceRowCells: long string is truncated to 40', () => {
  const cells = enforceRowCells('A'.repeat(45), 'white', 'black');
  assert.equal(cells.length, 40);
  // No cell beyond index 39
  cells.forEach((c, i) => {
    assert.equal(c.ch, 'A', `cell ${i} should be A`);
  });
});

test('enforceRowCells: empty string gives 40 space cells', () => {
  const cells = enforceRowCells('', 'white', 'black');
  assert.equal(cells.length, 40);
  cells.forEach(c => assert.equal(c.ch, ' '));
});

test('enforceRowCells: unknown colour substitutes white fg and warns', () => {
  clearWarns();
  const cells = enforceRowCells('X', 'purple', 'black');
  assert.equal(cells.length, 40);
  assert.equal(cells[0].fg, 'white', 'unknown fg should become white');
  assert.ok(hasWarn('purple'), 'should warn about unknown colour purple');
});

test('enforceRowCells: unknown bg colour substitutes black and warns', () => {
  clearWarns();
  const cells = enforceRowCells('X', 'white', 'chartreuse');
  assert.equal(cells.length, 40);
  assert.equal(cells[0].bg, 'black', 'unknown bg should become black');
  assert.ok(hasWarn('chartreuse'), 'should warn about unknown colour chartreuse');
});

test('enforceRowCells: cell array of exact length 40 is preserved', () => {
  const arr = Array.from({ length: 40 }, (_, i) => ({
    ch: String.fromCharCode(65 + (i % 26)),
    fg: 'cyan', bg: 'black',
  }));
  const cells = enforceRowCells(arr, 'white', 'black');
  assert.equal(cells.length, 40);
  cells.forEach((c, i) => {
    assert.equal(c.ch, arr[i].ch);
    assert.equal(c.fg, 'cyan');
  });
});

test('enforceRowCells: cell array short (38 elements) is padded to 40', () => {
  const arr = Array.from({ length: 38 }, () => ({ ch: 'A', fg: 'red', bg: 'black' }));
  const cells = enforceRowCells(arr, 'white', 'black');
  assert.equal(cells.length, 40);
  assert.equal(cells[38].ch, ' ', 'padded cell 38 should be space');
  assert.equal(cells[39].ch, ' ', 'padded cell 39 should be space');
});

test('enforceRowCells: cell array long (42 elements) is truncated to 40', () => {
  const arr = Array.from({ length: 42 }, (_, i) => ({ ch: String(i % 10), fg: 'white', bg: 'black' }));
  const cells = enforceRowCells(arr, 'white', 'black');
  assert.equal(cells.length, 40);
});

test('enforceRowCells: conceal=true cell is preserved in array form', () => {
  const arr = [{ ch: '?', fg: 'white', bg: 'black', conceal: true }];
  const cells = enforceRowCells(arr, 'white', 'black');
  assert.equal(cells[0].conceal, true);
  // Pad to 40
  assert.equal(cells.length, 40);
});

test('enforceRowCells: flash=true cell is preserved in array form', () => {
  const arr = [{ ch: '!', fg: 'yellow', bg: 'black', flash: true }];
  const cells = enforceRowCells(arr, 'white', 'black');
  assert.equal(cells[0].flash, true);
});

// ── Tests: resolveTemplate ─────────────────────────────────────────────

test('resolveTemplate: substitutes known binding', () => {
  const result = resolveTemplate('Temp: {{temp}}°C', { temp: '22' });
  assert.equal(result, 'Temp: 22°C');
});

test('resolveTemplate: unknown binding becomes the placeholder dots (REQ-204)', () => {
  const result = resolveTemplate('{{missing}}', {});
  assert.equal(result, PLACEHOLDER);
  assert.equal(PLACEHOLDER, '\u00B7\u00B7\u00B7\u00B7');
});

test('resolveTemplate: format hint after | is stripped for key lookup', () => {
  const result = resolveTemplate('{{rate|.4f}}', { rate: '0.7812' });
  assert.equal(result, '0.7812');
});

test('resolveTemplate: multiple bindings in one string', () => {
  const result = resolveTemplate('{{a}} / {{b}}', { a: 'X', b: 'Y' });
  assert.equal(result, 'X / Y');
});

// ── Tests: resolveBindings ─────────────────────────────────────────────

test('resolveBindings: output has exactly 24 rows', () => {
  const page = {
    page: 100,
    rows: Array.from({ length: 24 }, () => ({ fg: 'white', bg: 'black', cells: 'hello' })),
  };
  const resolved = resolveBindings(page, {});
  assert.equal(resolved.rows.length, 24);
});

test('resolveBindings: pads page with fewer than 24 rows', () => {
  const page = {
    page: 100,
    rows: [{ fg: 'white', bg: 'black', cells: 'only one row' }],
  };
  const resolved = resolveBindings(page, {});
  assert.equal(resolved.rows.length, 24);
});

test('resolveBindings: each row has exactly 40-element cells array', () => {
  const page = {
    page: 100,
    rows: [
      { fg: 'white', bg: 'black', cells: 'short' },
      { fg: 'white', bg: 'black', cells: 'X'.repeat(60) },
    ],
  };
  const resolved = resolveBindings(page, {});
  resolved.rows.forEach((row, i) => {
    assert.equal(row.cells.length, 40, `row ${i} should have 40 cells`);
  });
});

test('resolveBindings: template bindings are substituted', () => {
  const page = {
    page: 200,
    rows: [{ fg: 'white', bg: 'black', cells: 'City: {{city}}' }],
  };
  const resolved = resolveBindings(page, { city: 'Seoul' });
  // The first row should contain 'S' at col 6
  assert.equal(resolved.rows[0].cells[6].ch, 'S');
});

test('resolveBindings: doubleHeight flag is preserved', () => {
  const page = {
    page: 100,
    rows: [{ fg: 'cyan', bg: 'black', doubleHeight: true, cells: 'TITLE' }],
  };
  const resolved = resolveBindings(page, {});
  assert.equal(resolved.rows[0].doubleHeight, true);
});

// ── Tests: renderPage (DOM shim) ───────────────────────────────────────

test('renderPage: creates exactly 24 row divs', () => {
  const page = resolveBindings({
    page: 100,
    rows: Array.from({ length: 24 }, () => ({ fg: 'white', bg: 'black', cells: 'test' })),
  }, {});

  const fakeGrid = new FakeDiv();
  fakeGrid.innerHTML = '';
  fakeGrid.children = [];

  // Patch fakeGrid to support innerHTML clear
  renderPage(page, fakeGrid);

  assert.equal(fakeGrid.children.length, 24, 'should have 24 row divs');
});

test('renderPage: each row has exactly 40 cell spans', () => {
  const page = resolveBindings({
    page: 100,
    rows: Array.from({ length: 24 }, () => ({ fg: 'white', bg: 'black', cells: 'x' })),
  }, {});

  const fakeGrid = new FakeDiv();
  fakeGrid.children = [];
  fakeGrid.innerHTML = '';

  renderPage(page, fakeGrid);

  fakeGrid.children.forEach((rowEl, i) => {
    assert.equal(rowEl.children.length, 40, `row ${i} should have 40 cells`);
  });
});

test('renderPage: data-double-height attribute set when doubleHeight=true', () => {
  const page = resolveBindings({
    page: 100,
    rows: [
      { fg: 'cyan', bg: 'black', doubleHeight: true, cells: 'TITLE' },
      ...Array.from({ length: 23 }, () => ({ fg: 'white', bg: 'black', cells: '' })),
    ],
  }, {});

  const fakeGrid = new FakeDiv();
  fakeGrid.children = [];
  fakeGrid.innerHTML = '';

  renderPage(page, fakeGrid);
  assert.equal(fakeGrid.children[0].dataset.doubleHeight, 'true');
});

test('renderPage: flash=true cell has data-flash="true"', () => {
  const flashCell = { ch: '!', fg: 'yellow', bg: 'black', flash: true };
  const cells = Array.from({ length: 40 }, (_, i) => i === 0 ? flashCell : { ch: ' ', fg: 'white', bg: 'black' });
  const page = resolveBindings({
    page: 100,
    rows: [
      { fg: 'white', bg: 'black', cells },
      ...Array.from({ length: 23 }, () => ({ fg: 'white', bg: 'black', cells: '' })),
    ],
  }, {});

  const fakeGrid = new FakeDiv();
  fakeGrid.children = [];
  fakeGrid.innerHTML = '';

  renderPage(page, fakeGrid);
  assert.equal(fakeGrid.children[0].children[0].dataset.flash, 'true');
});

test('renderPage: conceal=true, reveal off → cell text is space', () => {
  setReveal(false);
  const concealCell = { ch: 'X', fg: 'white', bg: 'black', conceal: true };
  const cells = Array.from({ length: 40 }, (_, i) => i === 5 ? concealCell : { ch: ' ', fg: 'white', bg: 'black' });
  const page = resolveBindings({
    page: 100,
    rows: [
      { fg: 'white', bg: 'black', cells },
      ...Array.from({ length: 23 }, () => ({ fg: 'white', bg: 'black', cells: '' })),
    ],
  }, {});

  const fakeGrid = new FakeDiv();
  fakeGrid.children = [];
  fakeGrid.innerHTML = '';

  renderPage(page, fakeGrid);
  assert.equal(fakeGrid.children[0].children[5].textContent, ' ', 'concealed cell should render as space when reveal is off');
});

test('renderPage: conceal=true, reveal on → cell text is actual character', () => {
  setReveal(true);
  const concealCell = { ch: 'X', fg: 'white', bg: 'black', conceal: true };
  const cells = Array.from({ length: 40 }, (_, i) => i === 5 ? concealCell : { ch: ' ', fg: 'white', bg: 'black' });
  const page = resolveBindings({
    page: 100,
    rows: [
      { fg: 'white', bg: 'black', cells },
      ...Array.from({ length: 23 }, () => ({ fg: 'white', bg: 'black', cells: '' })),
    ],
  }, {});

  const fakeGrid = new FakeDiv();
  fakeGrid.children = [];
  fakeGrid.innerHTML = '';

  renderPage(page, fakeGrid);
  assert.equal(fakeGrid.children[0].children[5].textContent, 'X', 'concealed cell should show actual char when reveal is on');
  setReveal(false); // reset
});

// Restore console.warn
// (Node --test captures failures anyway)
