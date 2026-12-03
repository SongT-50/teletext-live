/**
 * test/reveal-rerender.test.js
 * REQ-213: a reveal toggle never loses data that is already on screen. The
 * re-render uses the bindings last drawn for the current page.
 *
 * Each live page is drawn through the engine's drawing path (drawData) with
 * bindings from the real adapter and a mock fetch, then REVEAL is switched on
 * and off through renderCurrentPage, the function the reveal-change handler calls.
 */

import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { drawData, renderCurrentPage, attachDrawingForTest, layoutSubPages } from '../engine/main.js';
import { setReveal, PLACEHOLDER, resolveBindings, renderPage } from '../engine/renderer.js';
import { cancelAll } from '../engine/timers.js';
import { formatLocalTime } from '../engine/local-time.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// ── Fake DOM ───────────────────────────────────────────────────────────

class FakeEl {
  constructor() { this.className = ''; this.dataset = {}; this.textContent = ''; this.children = []; }
  appendChild(c) { this.children.push(c); }
  setAttribute() {}
}
function makeGrid() {
  globalThis.document = { createElement: () => new FakeEl() };
  const grid = new FakeEl();
  Object.defineProperty(grid, 'innerHTML', { set() { grid.children = []; }, get() { return ''; } });
  return grid;
}
/** Every cell as {ch, fg, bg, flash, conceal}; ch is what is visible. The clock cells of row 0
 *  (columns 26 to 39) show the time of the draw since REQ-222, so they are masked here;
 *  test/header-clock.test.js covers them. */
function cellsOf(grid) {
  return grid.children.map((row, r) => row.children.map((s, c) => ({
    ch: r === 0 && c >= 26 ? '~' : s.textContent, fg: s.dataset.fg, bg: s.dataset.bg, flash: s.dataset.flash ?? '', conceal: s.dataset.conceal ?? '',
  })));
}
const textOf = grid => cellsOf(grid).map(row => row.map(c => c.ch).join(''));
function sameOutsideConcealed(a, b, label) {
  assert.equal(a.length, 24);
  assert.equal(b.length, 24);
  a.forEach((row, r) => row.forEach((cell, c) => {
    if (cell.conceal || b[r][c].conceal) return;
    assert.deepEqual(b[r][c], cell, `${label}: row ${r} col ${c}`);
  }));
}

// ── Mock fetch and bindings per page ───────────────────────────────────

const readJson = async (...p) => JSON.parse(await readFile(join(ROOT, ...p), 'utf8'));
const respond = body => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const fixtureFetch = fixture => async url => {
  const list = fixture.__responses;
  return respond(list ? (list.find(r => String(url).includes(r.match)) ?? list[0]).body : fixture);
};

function quakes(n) {
  return {
    type: 'FeatureCollection',
    features: Array.from({ length: n }, (_, i) => ({
      properties: { mag: 4.5 + (i % 4), place: `${10 + i} km N of Place ${i}`, time: 1700000000000 + i * 1000 },
      geometry: { coordinates: [10 + i, 20 - i, 10] },
    })),
  };
}
const RATES = { AUD: 1.51, BRL: 5.56, CAD: 1.43, CHF: 0.84, CNY: 6.65, EUR: 0.92, USD: 1.09, GBP: 0.77, INR: 92.3, JPY: 159.6, KRW: 1331 };

const LIVE = [
  { page: 200, source: 'weather',    fetch: async () => respond(Array.from({ length: 10 }, (_, i) => ({ current: { temperature_2m: 20 + i, weathercode: 3 }, current_units: { temperature_2m: '°C' } }))) },
  { page: 300, source: 'earthquakes', fetch: async () => respond(quakes(40)) },
  { page: 400, source: 'currency',   fetch: async () => respond({ amount: 1, base: 'USD', date: '2026-11-30', rates: RATES }) },
  { page: 500, source: 'iss',        fetch: async () => respond({ latitude: 18.49, longitude: 112.32, altitude: 415.3, velocity: 27598.4, visibility: 'daylight' }) },
  { page: 600, source: 'airquality', fixture: 'airquality.json' },
  { page: 610, source: 'daejeon',    fixture: 'daejeon.json' },
  { page: 620, source: 'auction',    fixture: 'auction.json' },
  { page: 621, source: 'auction',    fixture: 'auction.json' },
];

async function liveBindings(entry) {
  globalThis.fetch = entry.fetch ?? fixtureFetch(await readJson('test', 'fixtures', entry.fixture));
  const adapter = await import(`../sources/${entry.source}.js`);
  const result = await adapter.fetch();
  assert.ok(!result.error, `${entry.source}: ${result.error}`);
  return result;
}

// main.js patches the sub-page counter after a dynamic import; let it land.
const settle = () => new Promise(r => setTimeout(r, 25));

afterEach(() => { cancelAll(); setReveal(false); });

describe('REQ-213: reveal toggle keeps the data on screen', () => {
  for (const entry of LIVE) {
    for (const cached of [false, true]) {
      test(`page ${entry.page}, ${cached ? 'cached' : 'fresh'} data: reveal on and off redraw the same values`, async () => {
        const pageDef = await readJson('pages', `${entry.page}.json`);
        const result = await liveBindings(entry);
        const bindings = cached
          ? { ...result.bindings, _cacheIndicator: `CACHED ${result.fetchTime}`.slice(0, 20) }
          : result.bindings;

        const grid = makeGrid();
        setReveal(false);
        attachDrawingForTest({ gridEl: grid, pageDef });
        drawData(pageDef, bindings, result.fetchTime, 1);
        const first = cellsOf(grid);
        const text = textOf(grid).join('\n');
        assert.ok(!text.includes(PLACEHOLDER), `page ${entry.page}: no placeholder after the first draw`);
        assert.ok(text.includes(formatLocalTime(result.fetchTime)), 'Fetched line shows the fetch time in local time (REQ-247)');

        // reveal on
        setReveal(true);
        renderCurrentPage(pageDef);
        const revealed = cellsOf(grid);
        sameOutsideConcealed(first, revealed, 'reveal on');
        assert.ok(!textOf(grid).join('\n').includes(PLACEHOLDER), 'no placeholder after reveal on');
        assert.ok(textOf(grid).join('\n').includes(formatLocalTime(result.fetchTime)), 'Fetched line survives reveal on');
        if (pageDef.fragment) {
          const { row, col, text: frag } = pageDef.fragment;
          assert.equal(revealed[row].slice(col, col + frag.length).map(c => c.ch).join(''), frag, 'fragment visible');
        }

        // reveal off: identical to the first draw, concealed cells included
        setReveal(false);
        renderCurrentPage(pageDef);
        assert.deepEqual(cellsOf(grid), first, 'reveal off restores the first draw');
      });
    }
  }

  test('pages 300 and 600 on every sub-page, reveal on and off', async () => {
    for (const entry of LIVE.filter(e => e.page === 300 || e.page === 600)) {
      const pageDef = await readJson('pages', `${entry.page}.json`);
      const result = await liveBindings(entry);
      const layout = layoutSubPages(pageDef, result.bindings);
      assert.ok(layout, `page ${entry.page} has sub-page rows`);
      if (entry.page === 300) assert.ok(layout.subPages.length > 1, 'page 300 has several sub-pages');
      for (let i = 0; i < layout.subPages.length; i++) {
        const grid = makeGrid();
        setReveal(false);
        attachDrawingForTest({ gridEl: grid, pageDef, subPageIndex: i });
        drawData(pageDef, result.bindings, result.fetchTime, 1);
        cancelAll();
        await settle();
        const first = cellsOf(grid);
        setReveal(true);
        renderCurrentPage(pageDef);
        await settle();
        sameOutsideConcealed(first, cellsOf(grid), `page ${entry.page} sub-page ${i + 1} reveal on`);
        const rows = textOf(grid);
        assert.ok(!rows.join('\n').includes(PLACEHOLDER), 'no placeholder');
        if (layout.subPages.length > 1) assert.match(rows[0].slice(20, 24), new RegExp(`${i + 1}/${layout.subPages.length}`), 'sub-page counter stays');
        setReveal(false);
        renderCurrentPage(pageDef);
        await settle();
        assert.deepEqual(cellsOf(grid), first, `page ${entry.page} sub-page ${i + 1} reveal off`);
      }
    }
  });

  test('a page load discards the last drawn bindings', async () => {
    const weather = LIVE[0];
    const pageDef = await readJson('pages', '200.json');
    const result = await liveBindings(weather);
    const grid = makeGrid();
    attachDrawingForTest({ gridEl: grid, pageDef });
    drawData(pageDef, result.bindings, result.fetchTime, 1);
    // A new page definition loads (navigateTo does this): stale values must not come back.
    attachDrawingForTest({ gridEl: grid, pageDef });
    renderCurrentPage(pageDef);
    const template = makeGrid();
    renderPage(resolveBindings(pageDef, {}), template);
    assert.deepEqual(textOf(grid), textOf(template));
  });

  test('engine/main.js: reveal-change redraws through renderCurrentPage and every data paint records its bindings', async () => {
    const main = await readFile(join(ROOT, 'engine', 'main.js'), 'utf8');
    assert.match(main.match(/addEventListener\('reveal-change'[\s\S]*?\n  \}\);/)[0], /renderCurrentPage\(target\)/);
    assert.match(main, /function drawData\([^)]*\) \{\n  _drawn = \{ page: pageDef\.page, bindings, fetchTime \};/);
    assert.equal((main.match(/resolveBindings\(pageDef, \{\}\)/g) ?? []).length, 1, 'only the static-page fallback resolves against {}');
    assert.match(main, /_drawn = \{ page: pageDef\.page, resolved: errPage \};/, 'the error page is recorded too');
  });
});
