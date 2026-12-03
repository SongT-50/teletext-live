/**
 * test/properties.test.js
 * Property-style tests with no packages (REQ-179).
 *
 * A small seeded generator (mulberry32) draws random inputs. The seed comes from
 * the environment variable PROPS_SEED, or from the clock when it is not set, and
 * every failure message starts with `seed=<n>`: rerun with
 *
 *     PROPS_SEED=<n> node --test test/properties.test.js
 *
 * Properties:
 *   1. 500 random page definitions render as exactly 24 rows of exactly 40 cells,
 *      in the eight palette colours only.
 *   2. Random bitmaps give sextant output of the right size, sextant code points only,
 *      and read back as the same pixels.
 *   3. Random latitude and longitude (also outside the valid range) give a cell inside the map.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { resolveBindings, renderPage, enforceRowCells } from '../engine/renderer.js';
import { bitmapToSextants, sextantsToBitmap, sextantPattern } from '../engine/mosaic.js';
import { latLonToCell } from '../sources/iss.js';

// ── seeded generator ────────────────────────────────────────────────────

const ENV_SEED = process.env.PROPS_SEED;
export const SEED = ENV_SEED !== undefined && /^\d+$/.test(ENV_SEED) ? Number(ENV_SEED) >>> 0 : Date.now() % 2147483647;
console.log(`# properties seed=${SEED} (PROPS_SEED=${SEED} reproduces this run)`);

/** mulberry32: 32-bit state, returns floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gen(seed) {
  const rnd = mulberry32(seed);
  const g = {
    rnd,
    int: (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1)),
    chance: p => rnd() < p,
    pick: list => list[Math.floor(rnd() * list.length)],
  };
  return g;
}

/** Run a property body; any failure message starts with the seed. */
function withSeed(fn) {
  return (...args) => {
    try {
      return fn(...args);
    } catch (err) {
      const e = new Error(`seed=${SEED} ${err?.message ?? err}`, { cause: err });
      e.stack = `seed=${SEED}\n${err?.stack ?? ''}`;
      throw e;
    }
  };
}

// ── fake DOM, just enough for renderPage ────────────────────────────────

function makeEl(tag) {
  return {
    tag, className: '', dataset: {}, children: [], textContent: '', attrs: {},
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = v; },
    set innerHTML(_v) { this.children = []; },
    get innerHTML() { return ''; },
  };
}

const PALETTE = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
const PALETTE_SET = new Set(PALETTE);
const BAD_COLOURS = ['purple', 'orange', 'WHITE', '', '#fff', 'rgb(1,2,3)', 'undefined', 'null', 'constructor', '__proto__'];

// Characters a page may contain: ASCII, BMP symbols, mosaics, sextants outside the BMP, emoji.
const CHAR_POOL = [...'abcXYZ019 .,:;-_/#%', '█', '▌', '▐', '°', 'é', '한', '글', '\u{1FB00}', '\u{1FB2F}', '\u{1FB3B}', '😀', '𝔘'];
const BINDING_KEYS = ['a', 'temp', 'city name', 'k|fmt', 'missing', '__rows__', 'fetchTime'];

function randomString(g, maxLen) {
  const len = g.int(0, maxLen);
  let s = '';
  while (s.length < len) {
    if (g.chance(0.08)) s += `{{${g.pick(BINDING_KEYS)}}}`;
    else s += g.pick(CHAR_POOL);
  }
  return s;
}

function randomColour(g) {
  const r = g.rnd();
  if (r < 0.7) return g.pick(PALETTE);
  if (r < 0.85) return g.pick(BAD_COLOURS);
  return undefined;
}

function randomCell(g) {
  const cell = {};
  if (g.chance(0.9)) cell.ch = g.chance(0.1) ? g.pick(['', 'ab', 'x😀', '\u{1FB10}']) : g.pick(CHAR_POOL);
  if (g.chance(0.5)) cell.fg = randomColour(g);
  if (g.chance(0.5)) cell.bg = randomColour(g);
  if (g.chance(0.15)) cell.flash = g.chance(0.5);
  if (g.chance(0.15)) cell.conceal = g.chance(0.5);
  if (g.chance(0.05)) cell.decor = true;
  return cell;
}

function randomRow(g) {
  const row = {};
  if (g.chance(0.9)) row.fg = randomColour(g);
  if (g.chance(0.9)) row.bg = randomColour(g);
  if (g.chance(0.2)) row.doubleHeight = g.chance(0.5);
  const kind = g.rnd();
  if (kind < 0.55) row.cells = randomString(g, 120);                                  // string, over-long about a third of the time
  else if (kind < 0.85) row.cells = Array.from({ length: g.int(0, 90) }, () => randomCell(g)); // cell array, any length
  else if (kind < 0.92) row.cells = 'x'.repeat(g.int(40, 400));                       // plain over-long string
  else if (kind < 0.96) row.cells = g.pick([42, true, {}, null]);                      // not a string or array
  // else: no cells at all
  return row;
}

/** One random page definition, plus the bindings to resolve it with. */
export function randomPage(g) {
  const rowCount = g.chance(0.1) ? g.pick([0, 1, 23, 24, 25, 40]) : g.int(0, 40);
  const page = { page: g.int(100, 999), title: 'RANDOM', rows: Array.from({ length: rowCount }, () => randomRow(g)) };
  if (g.chance(0.3)) {
    page.fastext = {};
    for (const k of ['red', 'green', 'yellow', 'cyan']) if (g.chance(0.7)) page.fastext[k] = g.chance(0.2) ? null : g.int(0, 99999);
  }
  if (g.chance(0.3)) {
    page.fragment = { row: g.int(-3, 30), col: g.int(-3, 45), text: randomString(g, 20).replace(/\{\{.*?\}\}/g, 'q'), index: 1 };
  }
  const bindings = {};
  for (const k of BINDING_KEYS) if (g.chance(0.6)) bindings[k.split('|')[0]] = g.chance(0.2) ? randomString(g, 150) : String(g.int(-999, 99999));
  return { page, bindings };
}

// ── 1. renderer ─────────────────────────────────────────────────────────

describe('REQ-179: random page definitions always render 24 x 40 in the palette', () => {
  test('500 random pages: resolveBindings and renderPage', withSeed(() => {
    const g = gen(SEED);
    const realDocument = globalThis.document;
    const realWarn = console.warn;
    globalThis.document = { createElement: makeEl };
    console.warn = () => {}; // the renderer warns on every unknown colour, by design
    try {
      for (let i = 0; i < 500; i++) {
        const { page, bindings } = randomPage(g);
        const ctx = `case ${i} (${page.rows.length} rows)`;
        const resolved = resolveBindings(page, bindings);
        assert.equal(resolved.rows.length, 24, `${ctx}: resolved rows`);
        for (const [r, row] of resolved.rows.entries()) {
          assert.ok(Array.isArray(row.cells) && row.cells.length === 40, `${ctx}: resolved row ${r} has ${row.cells?.length} cells`);
        }

        const grid = makeEl('div');
        renderPage(resolved, grid);
        assert.equal(grid.children.length, 24, `${ctx}: DOM rows ${grid.children.length}`);
        for (const [r, rowEl] of grid.children.entries()) {
          assert.equal(rowEl.className, 'tt-row', `${ctx}: row ${r} class`);
          assert.equal(rowEl.children.length, 40, `${ctx}: row ${r} has ${rowEl.children.length} cells`);
          for (const [c, cellEl] of rowEl.children.entries()) {
            assert.ok(PALETTE_SET.has(cellEl.dataset.fg), `${ctx}: row ${r} cell ${c} fg "${cellEl.dataset.fg}"`);
            assert.ok(PALETTE_SET.has(cellEl.dataset.bg), `${ctx}: row ${r} cell ${c} bg "${cellEl.dataset.bg}"`);
            assert.equal(typeof cellEl.textContent, 'string');
          }
        }
      }
    } finally {
      globalThis.document = realDocument;
      console.warn = realWarn;
    }
  }));

  test('enforceRowCells alone: any string, array or junk gives 40 cells', withSeed(() => {
    const g = gen(SEED + 1);
    const realWarn = console.warn; console.warn = () => {};
    try {
      for (let i = 0; i < 500; i++) {
        const row = randomRow(g);
        const cells = enforceRowCells(row.cells, row.fg, row.bg);
        assert.equal(cells.length, 40, `case ${i}: ${cells.length} cells`);
        for (const c of cells) {
          assert.ok(PALETTE_SET.has(c.fg) && PALETTE_SET.has(c.bg), `case ${i}: colour ${c.fg}/${c.bg}`);
          assert.equal(typeof c.ch, 'string');
        }
      }
    } finally { console.warn = realWarn; }
  }));
});

// ── 2. mosaic ───────────────────────────────────────────────────────────

const isSextantCodePoint = ch => {
  const cp = ch.codePointAt(0);
  return cp === 0x20 || cp === 0x258C || cp === 0x2590 || cp === 0x2588 || (cp >= 0x1FB00 && cp <= 0x1FB3B);
};

function randomBitmap(g) {
  const h = g.chance(0.05) ? 0 : g.int(1, 40);
  const w = g.int(0, 90);
  const asStrings = g.chance(0.4);
  return Array.from({ length: h }, () => {
    const len = g.chance(0.3) ? g.int(0, w) : w; // ragged rows
    const bits = Array.from({ length: len }, () => (g.chance(0.5) ? 1 : 0));
    return asStrings ? bits.map(b => (b ? g.pick(['#', '1', 'x', '█']) : g.pick(['0', '.', ' ']))).join('') : bits;
  });
}

const pixelIsOn = v => (typeof v === 'string' ? !['0', '.', ' '].includes(v) : Boolean(v));

describe('REQ-179: random bitmaps become sextant strings', () => {
  test('500 bitmaps: right length, sextant code points only, same pixels back', withSeed(() => {
    const g = gen(SEED + 2);
    for (let i = 0; i < 500; i++) {
      const bitmap = randomBitmap(g);
      const width = bitmap.reduce((m, r) => Math.max(m, [...r].length), 0);
      const out = bitmapToSextants(bitmap);
      const ctx = `case ${i} (${bitmap.length} x ${width})`;
      assert.equal(out.length, Math.ceil(bitmap.length / 3), `${ctx}: string count`);
      for (const [y, line] of out.entries()) {
        const chars = [...line];
        assert.equal(chars.length, Math.ceil(width / 2), `${ctx}: line ${y} has ${chars.length} cells`);
        for (const ch of chars) {
          assert.ok(isSextantCodePoint(ch), `${ctx}: U+${ch.codePointAt(0).toString(16)} is not a sextant`);
          assert.ok(sextantPattern(ch) >= 0, `${ctx}: sextantPattern knows ${ch}`);
        }
      }
      const back = sextantsToBitmap(out);
      assert.equal(back.length, out.length * 3, `${ctx}: bitmap rows back`);
      for (let y = 0; y < back.length; y++) {
        for (let x = 0; x < Math.ceil(width / 2) * 2; x++) {
          const src = y < bitmap.length ? [...bitmap[y]][x] : undefined;
          const want = src === undefined ? 0 : (pixelIsOn(src) ? 1 : 0);
          assert.equal(back[y][x], want, `${ctx}: pixel (${x},${y})`);
        }
      }
    }
  }));
});

// ── 3. map cells ────────────────────────────────────────────────────────

describe('REQ-179: latLonToCell stays inside the 12 x 40 map', () => {
  test('500 random positions, in and out of range', withSeed(() => {
    const g = gen(SEED + 3);
    const values = () => {
      const r = g.rnd();
      if (r < 0.6) return [g.rnd() * 180 - 90, g.rnd() * 360 - 180];            // valid
      if (r < 0.9) return [g.rnd() * 2000 - 1000, g.rnd() * 2000 - 1000];       // far outside
      return [g.pick([-90, 90, 0, -1e9, 1e9, Infinity, -Infinity]), g.pick([-180, 180, 0, 179.99999, -1e9, 1e9, Infinity, -Infinity])];
    };
    for (let i = 0; i < 500; i++) {
      const [lat, lon] = values();
      const { row, col } = latLonToCell(lat, lon);
      assert.ok(Number.isInteger(row) && row >= 0 && row <= 11, `case ${i}: lat ${lat} gives row ${row}`);
      assert.ok(Number.isInteger(col) && col >= 0 && col <= 39, `case ${i}: lon ${lon} gives col ${col}`);
    }
  }));
});

// ── the harness itself ──────────────────────────────────────────────────

describe('REQ-179: the generator is repeatable and failures name the seed', () => {
  test('the same seed gives the same 500 pages; another seed gives other pages', () => {
    const draw = seed => { const g = gen(seed); return JSON.stringify(Array.from({ length: 500 }, () => randomPage(g))); };
    assert.equal(draw(12345), draw(12345));
    assert.notEqual(draw(12345), draw(12346));
  });

  test('the generator reaches every case it claims to cover', () => {
    const g = gen(777);
    const seen = { string: 0, array: 0, junk: 0, none: 0, long: 0, concealed: 0, badColour: 0, nonBmp: 0, binding: 0, over24: 0, under24: 0 };
    for (let i = 0; i < 500; i++) {
      const { page } = randomPage(g);
      if (page.rows.length > 24) seen.over24++;
      if (page.rows.length < 24) seen.under24++;
      for (const row of page.rows) {
        const c = row.cells;
        if (typeof c === 'string') { seen.string++; if ([...c].length > 40) seen.long++; if (/[\u{10000}-\u{10FFFF}]/u.test(c)) seen.nonBmp++; if (c.includes('{{')) seen.binding++; }
        else if (Array.isArray(c)) { seen.array++; if (c.some(x => x.conceal === true)) seen.concealed++; }
        else if (c === undefined) seen.none++;
        else seen.junk++;
        if (BAD_COLOURS.includes(row.fg) || (Array.isArray(c) && c.some(x => BAD_COLOURS.includes(x.fg)))) seen.badColour++;
      }
    }
    for (const [k, n] of Object.entries(seen)) assert.ok(n > 0, `generator never produced: ${k}`);
  });

  test('withSeed puts the seed first in a failure message', () => {
    const failing = withSeed(() => { throw new Error('boom'); });
    assert.throws(() => failing(), err => err.message === `seed=${SEED} boom` && err.stack.startsWith(`seed=${SEED}`));
    const failingAssert = withSeed(() => assert.equal(1, 2, 'one is not two'));
    assert.throws(() => failingAssert(), err => err.message.startsWith(`seed=${SEED} one is not two`));
  });

  test('mulberry32 is deterministic and stays in [0, 1)', () => {
    const a = mulberry32(1); const b = mulberry32(1);
    for (let i = 0; i < 1000; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
  });

  test('the file imports no package', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL(import.meta.url), 'utf8');
    const specs = [...src.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]);
    assert.ok(specs.every(s => s.startsWith('node:') || s.startsWith('../')), specs.join(','));
  });
});
