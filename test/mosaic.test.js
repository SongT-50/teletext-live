/**
 * test/mosaic.test.js
 * REQ-132: engine/mosaic.js turns bitmaps into 2 x 3 sextant characters.
 *
 * Cell numbering (Unicode "BLOCK SEXTANT-n"): bit k-1 of the pattern is cell k,
 * counted row by row from the top left. The mapping below was also checked
 * against the glyph outlines of Bedstead 3.261 with fontTools.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sextantCodePoint, sextantChar, sextantPattern,
  bitmapToSextants, sextantsToBitmap, noiseSextantRow,
} from '../engine/mosaic.js';

/** Independent expectation: walk the patterns in order and hand out code points. */
function expectedTable() {
  const elsewhere = new Map([[0, 0x20], [21, 0x258C], [42, 0x2590], [63, 0x2588]]);
  const table = [];
  let next = 0x1FB00;
  for (let n = 0; n < 64; n++) table.push(elsewhere.has(n) ? elsewhere.get(n) : next++);
  assert.equal(next, 0x1FB3C, 'exactly 60 patterns live in U+1FB00..U+1FB3B');
  return table;
}

test('REQ-132: all 64 patterns map to 64 distinct, correct code points', () => {
  const want = expectedTable();
  const got = Array.from({ length: 64 }, (_, n) => sextantCodePoint(n));
  assert.deepEqual(got, want);
  assert.equal(new Set(got).size, 64);
});

test('REQ-132: anchor code points from the Unicode chart', () => {
  assert.equal(sextantCodePoint(0), 0x20);
  assert.equal(sextantCodePoint(1), 0x1FB00);   // SEXTANT-1
  assert.equal(sextantCodePoint(2), 0x1FB01);   // SEXTANT-2
  assert.equal(sextantCodePoint(3), 0x1FB02);   // SEXTANT-12
  assert.equal(sextantCodePoint(21), 0x258C);   // left half block
  assert.equal(sextantCodePoint(42), 0x2590);   // right half block
  assert.equal(sextantCodePoint(62), 0x1FB3B);  // SEXTANT-23456
  assert.equal(sextantCodePoint(63), 0x2588);   // full block
});

test('REQ-132: sextantChar / sextantPattern round trip for every pattern', () => {
  for (let n = 0; n < 64; n++) {
    const ch = sextantChar(n);
    assert.equal([...ch].length, 1);
    assert.equal(sextantPattern(ch), n);
  }
  assert.equal(sextantPattern('A'), -1);
  assert.equal(sextantPattern('\u2580'), -1, 'upper half block is not a sextant');
  assert.equal(sextantPattern(''), -1);
});

test('REQ-132: out-of-range patterns are rejected', () => {
  assert.throws(() => sextantCodePoint(-1), RangeError);
  assert.throws(() => sextantCodePoint(64), RangeError);
  assert.throws(() => sextantCodePoint(1.5), RangeError);
});

test('REQ-132: bit order is row by row from the top left', () => {
  const one = (x, y) => {
    const bmp = [[0, 0], [0, 0], [0, 0]];
    bmp[y][x] = 1;
    return bitmapToSextants(bmp)[0];
  };
  assert.equal(one(0, 0), sextantChar(1));
  assert.equal(one(1, 0), sextantChar(2));
  assert.equal(one(0, 1), sextantChar(4));
  assert.equal(one(1, 1), sextantChar(8));
  assert.equal(one(0, 2), sextantChar(16));
  assert.equal(one(1, 2), sextantChar(32));
  assert.equal(bitmapToSextants([[1, 1], [1, 1], [1, 1]])[0], '\u2588');
  assert.equal(bitmapToSextants([[1, 0], [1, 0], [1, 0]])[0], '\u258C');
  assert.equal(bitmapToSextants([[0, 1], [0, 1], [0, 1]])[0], '\u2590');
});

test('REQ-132: bitmapToSextants sizes, string input and padding', () => {
  const out = bitmapToSextants(['#.#.', '.#.#', '#.#.', '....', '....', '....']);
  assert.equal(out.length, 2);
  out.forEach(r => assert.equal([...r].length, 2));
  assert.equal(out[1], '  ');
  // 5 x 4 pixels: 3 cells wide, 2 cell rows; missing pixels are 0.
  const odd = bitmapToSextants([[1, 1, 1, 1, 1], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1]]);
  assert.equal(odd.length, 2);
  assert.equal([...odd[0]].length, 3);
  assert.equal([...odd[0]][2], sextantChar(0b010101));
  assert.deepEqual(bitmapToSextants([]), []);
});

test('REQ-132: sextantsToBitmap inverts bitmapToSextants', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let t = 0; t < 50; t++) {
    const w = 2 * (1 + Math.floor(rnd() * 20));
    const h = 3 * (1 + Math.floor(rnd() * 8));
    const bmp = Array.from({ length: h }, () => Array.from({ length: w }, () => (rnd() < 0.5 ? 1 : 0)));
    assert.deepEqual(sextantsToBitmap(bitmapToSextants(bmp)), bmp);
  }
});

test('REQ-132: noiseSextantRow is always `width` sextant code points', () => {
  for (const rng of [Math.random, () => 0, () => 0.9999999, () => 0.5]) {
    for (const density of [0, 0.25, 0.5, 1]) {
      const row = noiseSextantRow(rng, density, 40);
      const chars = [...row];
      assert.equal(chars.length, 40);
      chars.forEach(ch => assert.notEqual(sextantPattern(ch), -1, `bad char ${ch.codePointAt(0).toString(16)}`));
    }
  }
  assert.equal(noiseSextantRow(Math.random, 0, 40), ' '.repeat(40));
  assert.equal(noiseSextantRow(() => 0, 1, 40), '\u2588'.repeat(40));
});

test('REQ-132: mosaic.js is pure (no imports, no DOM)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../engine/mosaic.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/^\s*import\s/m.test(src));
  assert.ok(!/\b(document|window|navigator|localStorage)\b/.test(src));
});
