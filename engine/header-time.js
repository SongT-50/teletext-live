/**
 * engine/header-time.js
 * The date and time segment of the header row (columns 26 to 39 of row 0) and a pure
 * function that writes the current time into a row. No imports, no DOM, no timers.
 * Used by renderer.js (first frame of every render) and clock.js (the one-second tick).
 */

export const CLOCK_COL = 26;
export const CLOCK_LEN = 14;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad2 = (n) => String(n).padStart(2, '0');

/** "DDMon HH:MM:SS" in local time, e.g. "31Oct 21:00:00" (14 characters). */
export function buildDateTimeSegment(now) {
  return `${pad2(now.getDate())}${MONTHS[now.getMonth()]} ` +
    `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
}

const SHAPE = /^\d\d[A-Z][a-z]{2} \d\d:\d\d:\d\d$/;

/**
 * Return the row with the clock segment set to `now`. A row whose columns 26 to 39 do not
 * have the shape of a clock segment is returned unchanged. `rowData.cells` may be a string
 * or a 40-cell array; the input is never mutated.
 */
export function stampHeaderTime(rowData, now = new Date()) {
  if (!rowData) return rowData;
  const seg = buildDateTimeSegment(now);
  const cells = rowData.cells;
  if (typeof cells === 'string') {
    const chars = [...cells];
    if (!SHAPE.test(chars.slice(CLOCK_COL, CLOCK_COL + CLOCK_LEN).join(''))) return rowData;
    chars.splice(CLOCK_COL, CLOCK_LEN, ...seg);
    return { ...rowData, cells: chars.join('') };
  }
  if (Array.isArray(cells) && cells.length >= CLOCK_COL + CLOCK_LEN) {
    const current = cells.slice(CLOCK_COL, CLOCK_COL + CLOCK_LEN).map(c => c?.ch ?? ' ').join('');
    if (!SHAPE.test(current)) return rowData;
    const next = cells.slice();
    [...seg].forEach((ch, i) => {
      next[CLOCK_COL + i] = { ...next[CLOCK_COL + i], ch, fg: 'white', bg: 'black', flash: false };
    });
    return { ...rowData, cells: next };
  }
  return rowData;
}
