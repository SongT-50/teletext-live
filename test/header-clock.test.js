/**
 * test/header-clock.test.js
 * REQ-222: the header shows the current date and time from the first frame of every render.
 * renderPage() is run with a fake DOM and an injected time; no wall clock, no network.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

class FakeEl {
  constructor() { this.className = ''; this.dataset = {}; this.textContent = ''; this.children = []; this.attrs = {}; }
  appendChild(c) { this.children.push(c); }
  setAttribute(k, v) { this.attrs[k] = v; }
  set innerHTML(_v) { this.children = []; }
  get innerHTML() { return ''; }
}
globalThis.document = { createElement: () => new FakeEl() };

const { renderPage, resolveBindings, enforceRowCells } = await import('../engine/renderer.js');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

// 2026-03-07 09:05:04 local time (month index 2 = Mar)
const NOW = new Date(2026, 2, 7, 9, 5, 4);
const SHOWN = '07Mar 09:05:04';

const rowText = (grid, r) => grid.children[r].children.map(s => s.textContent).join('');

function draw(page, now = NOW) {
  const grid = new FakeEl();
  renderPage(page, grid, now);
  return grid;
}

describe('REQ-222: every page file shows the injected time in row 0', () => {
  const files = readdirSync(join(ROOT, 'pages')).filter(f => /^\d{3}\.json$/.test(f));
  for (const f of files) {
    test(`${f}`, () => {
      const page = JSON.parse(read('pages', f));
      const grid = draw(resolveBindings(page, {}));
      const row0 = rowText(grid, 0);
      assert.equal([...row0].length, 40);
      assert.equal([...row0].slice(26).join(''), SHOWN, `${f}: ${row0}`);
      assert.doesNotMatch(row0, /00:00:00/);
      assert.equal(grid.children.length, 24);
    });
  }
});

describe('REQ-222: shape of the stamp', () => {
  test('the page number and title part of row 0 is untouched', () => {
    const grid = draw({ rows: [{ fg: 'white', bg: 'black', cells: 'P200  TELETEXT LIVE  200  01Dec 00:00:00' }] });
    assert.equal(rowText(grid, 0).slice(0, 26), 'P200  TELETEXT LIVE  200  ');
  });

  test('cells given as a 40-cell array are stamped too, white on black', () => {
    const cells = enforceRowCells('P100  TELETEXT LIVE  100  01Dec 00:00:00', 'white', 'black');
    const grid = draw({ rows: [{ fg: 'white', bg: 'black', cells }] });
    assert.equal(rowText(grid, 0).slice(26), SHOWN);
    assert.equal(grid.children[0].children[30].dataset.fg, 'white');
    assert.equal(grid.children[0].children[30].dataset.bg, 'black');
  });

  test('the input page object is not changed', () => {
    const page = { rows: [{ fg: 'white', bg: 'black', cells: 'P100  TELETEXT LIVE  100  01Dec 00:00:00' }] };
    draw(page);
    assert.equal(page.rows[0].cells, 'P100  TELETEXT LIVE  100  01Dec 00:00:00');
  });

  test('a row 0 that is not a clock header is left alone, and no other row is touched', () => {
    const page = { rows: [
      { fg: 'cyan', bg: 'black', cells: 'NOT A HEADER, JUST TEXT' },
      { fg: 'white', bg: 'black', cells: 'P100  TELETEXT LIVE  100  01Dec 00:00:00' },
    ] };
    const grid = draw(page);
    assert.equal(rowText(grid, 0).trimEnd(), 'NOT A HEADER, JUST TEXT');
    assert.match(rowText(grid, 1), /01Dec 00:00:00/);
  });

  test('a page with no rows still draws 24 rows of 40 cells', () => {
    const grid = draw({ rows: [] });
    assert.equal(grid.children.length, 24);
    for (const r of grid.children) assert.equal(r.children.length, 40);
  });

  test('the default time is the time of the call', () => {
    const before = Date.now();
    const grid = new FakeEl();
    renderPage({ rows: [{ fg: 'white', bg: 'black', cells: 'P100  TELETEXT LIVE  100  01Dec 00:00:00' }] }, grid);
    const t = rowText(grid, 0).slice(32);
    const [h, m, s] = t.split(':').map(Number);
    const d = new Date(before);
    const secs = (x) => x.getHours() * 3600 + x.getMinutes() * 60 + x.getSeconds();
    const diff = Math.abs(h * 3600 + m * 60 + s - secs(d));
    assert.ok(diff <= 5 || diff >= 86395, `row 0 time ${t}`);
  });
});

describe('REQ-222: sub-pages, system pages and re-draws go through renderPage', () => {
  test('every sub-page of a page with sub-pages shows the time', () => {
    const base = JSON.parse(read('pages', '300.json'));
    for (let i = 1; i <= 3; i++) {
      const grid = draw(resolveBindings({ ...base, subPage: i }, {}));
      assert.equal(rowText(grid, 0).slice(26), SHOWN, `sub-page ${i}`);
    }
  });

  test('a loading-style system page built a second earlier is re-stamped', () => {
    const stale = { _loading: true, rows: [{ fg: 'white', bg: 'black', cells: 'P100  TELETEXT LIVE  100  06Mar 23:59:59' }] };
    const grid = draw(stale);
    assert.equal(rowText(grid, 0).slice(26), SHOWN);
  });

  test('a redraw (REVEAL, HOLD, kiosk turn) is the same call and shows the time it is given', () => {
    const page = resolveBindings(JSON.parse(read('pages', '110.json')), {});
    assert.equal(rowText(draw(page), 0).slice(26), SHOWN);
    const later = new Date(2026, 2, 7, 9, 5, 24);
    assert.equal(rowText(draw(page, later), 0).slice(26), '07Mar 09:05:24');
  });

  test('main.js draws only through renderPage (no second path to the grid)', () => {
    const main = read('engine', 'main.js');
    const calls = main.match(/\brenderPage\(/g) ?? [];
    assert.equal(calls.length, 1, 'one renderPage call, inside paint()');
    assert.match(main, /function paint\([\s\S]*?renderPage\(/);
  });
});

describe('REQ-222: the MCP tool keeps a fixed placeholder clock, and says so', () => {
  test('the render_page description and the README state it', () => {
    const tool = read('tools', 'mcp', 'teletext-screen.mjs');
    const desc = tool.split("name: 'render_page'")[1].split('inputSchema')[0];
    assert.match(desc, /01Dec 00:00:00/);
    assert.match(desc, /fixed placeholder/);
    assert.match(read('README.md'), /fixed placeholder clock `01Dec 00:00:00`/);
  });
});
