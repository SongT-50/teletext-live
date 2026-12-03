/**
 * engine/mosaic.js
 * Pure helper for teletext block-mosaic graphics: 2 x 3 "sextant" cells.
 * No imports, no DOM.
 *
 * A cell covers 2 pixels across and 3 pixels down. A pattern is a 6-bit
 * number: bit k-1 is cell k, counted row by row from the top left
 *   1 2
 *   3 4
 *   5 6
 * Code points (Unicode "Symbols for Legacy Computing"):
 *   0  -> U+0020 (space)        21 -> U+258C (left half block)
 *   63 -> U+2588 (full block)   42 -> U+2590 (right half block)
 *   every other pattern n (1..62) -> U+1FB00 + (n - 1) - (n > 21) - (n > 42)
 * i.e. the 60 remaining patterns fill U+1FB00..U+1FB3B in numeric order.
 * The fonts/bedstead.otf glyph outlines agree with this table.
 */

const SEXTANT_BASE = 0x1FB00;
const LEFT_HALF = 21;   // cells 1, 3, 5
const RIGHT_HALF = 42;  // cells 2, 4, 6
const FULL = 63;

const CODE_POINTS = Array.from({ length: 64 }, (_, n) => {
  if (n === 0) return 0x20;
  if (n === LEFT_HALF) return 0x258C;
  if (n === RIGHT_HALF) return 0x2590;
  if (n === FULL) return 0x2588;
  return SEXTANT_BASE + (n - 1) - (n > LEFT_HALF ? 1 : 0) - (n > RIGHT_HALF ? 1 : 0);
});

const PATTERN_OF = new Map(CODE_POINTS.map((cp, n) => [cp, n]));

/** @param {number} n 0..63 @returns {number} code point */
export function sextantCodePoint(n) {
  if (!Number.isInteger(n) || n < 0 || n > 63) {
    throw new RangeError(`sextant pattern must be an integer 0..63, got ${n}`);
  }
  return CODE_POINTS[n];
}

/** @param {number} n 0..63 @returns {string} one character */
export function sextantChar(n) {
  return String.fromCodePoint(sextantCodePoint(n));
}

/**
 * Inverse of sextantChar().
 * @param {string} ch  a single character
 * @returns {number} pattern 0..63, or -1 when `ch` is not a sextant character
 */
export function sextantPattern(ch) {
  if (typeof ch !== 'string' || ch.length === 0) return -1;
  const cp = ch.codePointAt(0);
  if (ch.length !== (cp > 0xFFFF ? 2 : 1)) return -1;
  return PATTERN_OF.has(cp) ? PATTERN_OF.get(cp) : -1;
}

function pixelOn(v) {
  if (typeof v === 'string') return v !== '' && v !== '0' && v !== '.' && v !== ' ';
  return Boolean(v);
}

/**
 * Convert a bitmap to sextant strings, one string per 3 pixel rows.
 * @param {Array<Array<number|boolean>|string>} rows  pixel rows; strings count
 *        every character except "0", "." and space as set. Missing pixels are 0.
 * @returns {string[]}
 */
export function bitmapToSextants(rows) {
  const grid = rows.map(r => (typeof r === 'string' ? [...r] : Array.from(r)));
  const width = grid.reduce((m, r) => Math.max(m, r.length), 0);
  const cols = Math.ceil(width / 2);
  const out = [];
  for (let y = 0; y < grid.length; y += 3) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      let n = 0;
      for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const v = grid[y + dy]?.[c * 2 + dx];
          if (v !== undefined && pixelOn(v)) n |= 1 << (dy * 2 + dx);
        }
      }
      line += sextantChar(n);
    }
    out.push(line);
  }
  return out;
}

/**
 * Read sextant strings back as a bitmap of 0/1 rows. Characters that are not
 * sextants count as empty cells.
 * @param {string[]} strings
 * @returns {number[][]}
 */
export function sextantsToBitmap(strings) {
  const bmp = [];
  for (const s of strings) {
    const cells = [...s];
    const rows = [[], [], []];
    for (const ch of cells) {
      const n = Math.max(0, sextantPattern(ch));
      for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 2; dx++) rows[dy].push((n >> (dy * 2 + dx)) & 1);
      }
    }
    bmp.push(...rows);
  }
  return bmp;
}

/**
 * One row of interference: each of the 6 sub-pixels of every cell is set with
 * probability `density`.
 * @param {() => number} rng  returns [0,1)
 * @param {number} density    0 = blank, 1 = solid
 * @param {number} width      cells
 * @returns {string}
 */
export function noiseSextantRow(rng = Math.random, density = 1, width = 40) {
  let out = '';
  for (let i = 0; i < width; i++) {
    let n = 0;
    for (let b = 0; b < 6; b++) if (rng() < density) n |= 1 << b;
    out += sextantChar(n);
  }
  return out;
}
