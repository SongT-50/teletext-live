/**
 * renderer.js
 * Turns a resolved page object into DOM grid cells.
 *
 * A "resolved page object" has exactly 24 row objects. Each row has:
 *   { fg, bg, doubleHeight, cells }
 * where `cells` is either:
 *   - a 40-element array of cell objects: { ch, fg, bg, flash, conceal }
 *   - a string (will be coerced to a cell array by this module)
 */

import { stampHeaderTime } from './header-time.js';

const VALID_COLOURS = new Set([
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'
]);

const COLS = 40;
const ROWS = 24;

/**
 * What an unresolved {{binding}} shows while data is loading or missing (REQ-204): four middle dots.
 * Four cells wide, like the old "????", but calm to look at. Cells holding it are drawn dim.
 */
export const PLACEHOLDER = '\u00B7\u00B7\u00B7\u00B7';

/**
 * Validate and normalise a colour name.
 * Falls back to the given default and warns if the name is unknown.
 * @param {string} name
 * @param {string} fallback
 * @returns {string}
 */
function safeColour(name, fallback) {
  if (VALID_COLOURS.has(name)) return name;
  console.warn(`[renderer] Unknown colour "${name}", substituting "${fallback}"`);
  return fallback;
}

/**
 * Coerce a row's cells value into a 40-element cell array.
 * Handles string, cell array (any length), or missing value.
 *
 * @param {string|Array} cells  - raw cells value
 * @param {string} rowFg        - row-level foreground
 * @param {string} rowBg        - row-level background
 * @returns {Array}             - exactly 40 cell objects
 */
export function enforceRowCells(cells, rowFg = 'white', rowBg = 'black') {
  const fg = safeColour(rowFg, 'white');
  const bg = safeColour(rowBg, 'black');
  let arr;

  if (typeof cells === 'string') {
    // Split by code point (sextant mosaics live outside the BMP), then pad or
    // truncate to exactly COLS cells.
    const chars = Array.from(cells).slice(0, COLS);
    while (chars.length < COLS) chars.push(' ');
    arr = chars.map(ch => ({ ch, fg, bg }));
  } else if (Array.isArray(cells)) {
    // Normalise each cell, then pad/truncate
    arr = cells.slice(0, COLS).map(cell => ({
      ch:     (typeof cell.ch === 'string' && cell.ch.length > 0) ? cell.ch : ' ',
      fg:     safeColour(cell.fg ?? rowFg, 'white'),
      bg:     safeColour(cell.bg ?? rowBg, 'black'),
      flash:  cell.flash   === true,
      conceal: cell.conceal === true,
      // Decorative cells (static noise) are hidden from assistive technology.
      ...(cell.decor === true ? { decor: true } : {}),
    }));
    // Pad if short
    while (arr.length < COLS) {
      arr.push({ ch: ' ', fg, bg, flash: false, conceal: false });
    }
  } else {
    // Fallback: empty row
    arr = Array.from({ length: COLS }, () => ({ ch: ' ', fg, bg, flash: false, conceal: false }));
  }

  return arr;
}

/**
 * Resolve data-binding placeholders in a string using a bindings map.
 * {{key}} is replaced with bindings[key], or with PLACEHOLDER when the key is missing.
 * {{key|fmt}} — the format hint after | is currently unused by the renderer
 * (formatting is the adapter's responsibility), but the placeholder is resolved.
 *
 * @param {string} template
 * @param {Record<string,string>} bindings
 * @returns {string}
 */
export function resolveTemplate(template, bindings) {
  return template.replace(/\{\{([^}]+)\}\}/g, (_, expr) => {
    const key = expr.split('|')[0].trim();
    return Object.prototype.hasOwnProperty.call(bindings, key)
      ? String(bindings[key])
      : PLACEHOLDER;
  });
}

/** True when the template names a key that bindings does not have. */
function hasMissingBinding(template, bindings) {
  return [...template.matchAll(/\{\{([^}]+)\}\}/g)].some(m => !Object.prototype.hasOwnProperty.call(bindings, m[1].split('|')[0].trim()));
}

/** Dim colour for placeholder dots: blue on the row's background, cyan on a blue row (REQ-204). */
function placeholderColour(bg) {
  return bg === 'blue' ? 'cyan' : 'blue';
}

/**
 * Resolve all bindings in a page object's rows.
 * Returns a new page object where every row.cells is a 40-element cell array.
 *
 * @param {Object} page
 * @param {Record<string,string>} bindings
 * @returns {Object}
 */
export function resolveBindings(page, bindings = {}) {
  const rows = (page.rows ?? []).map(row => {
    let cells = row.cells ?? '';
    let missing = false;
    if (typeof cells === 'string') {
      missing = hasMissingBinding(cells, bindings);
      cells = resolveTemplate(cells, bindings);
    }
    const out = enforceRowCells(cells, row.fg ?? 'white', row.bg ?? 'black');
    if (missing) {
      const dim = placeholderColour(row.bg ?? 'black');
      out.forEach(c => { if (c.ch === '\u00B7') c.fg = dim; });
    }
    return {
      fg:           row.fg ?? 'white',
      bg:           row.bg ?? 'black',
      doubleHeight: row.doubleHeight === true,
      cells:        out,
    };
  });

  // Pad to exactly ROWS rows
  while (rows.length < ROWS) {
    rows.push({
      fg: 'white', bg: 'black', doubleHeight: false,
      cells: enforceRowCells('', 'white', 'black'),
    });
  }

  // If the page defines fastext links, replace row 23 with the fastext bar
  if (page.fastext && rows.length >= ROWS) {
    rows[ROWS - 1] = {
      fg: 'white',
      bg: 'black',
      doubleHeight: false,
      cells: buildFastextBar(page.fastext),
    };
  }

  if (page.fragment) applyFragment(rows, page.fragment);

  return { ...page, rows: rows.slice(0, ROWS) };
}

/**
 * Draw a concealed fragment ("The Lost Broadcast") into a resolved row array.
 * The text is visible only while REVEAL is active. Mutates the rows array.
 * Out-of-range placements are ignored so the 40 x 24 grid is never altered.
 *
 * @param {Array}  rows      resolved rows (cells are 40-element arrays)
 * @param {{row:number,col:number,text:string}} fragment
 */
export function applyFragment(rows, fragment) {
  const { row, col, text } = fragment ?? {};
  if (!Number.isInteger(row) || !Number.isInteger(col) || typeof text !== 'string') return;
  if (row < 0 || row >= rows.length || col < 0 || col + text.length > COLS) return;
  const cells = rows[row].cells;
  if (!Array.isArray(cells)) return;
  [...text].forEach((ch, i) => {
    cells[col + i] = { ch, fg: 'magenta', bg: 'black', flash: false, conceal: true };
  });
}

/**
 * Module-level reveal state.
 * When true, concealed cells render their actual character.
 */
let _revealActive = false;

export function setReveal(active) {
  _revealActive = active;
}

export function getReveal() {
  return _revealActive;
}

/**
 * Optional callback invoked at the end of every renderPage() call with the
 * rendered page object and the current reveal state.
 * @param {((pageObj:Object, revealActive:boolean) => void)|null} fn
 */
let _renderHook = null;
export function setRenderHook(fn) {
  _renderHook = typeof fn === 'function' ? fn : null;
}

/**
 * Render a fully-resolved page object into the given grid DOM element.
 *
 * @param {Object} pageObj   - resolved page (24 rows, each with 40-cell array)
 * @param {Element} gridEl   - the #tt-grid container
 * @param {Date} [now]       - the time shown in the header (default: now; tests inject it)
 */
export function renderPage(pageObj, gridEl, now = new Date()) {
  // Clear existing content
  gridEl.innerHTML = '';

  // REQ-222: the header shows the current time from the first frame. The page files carry a
  // fixed placeholder in row 0; the clock tick only runs when the second changes.
  const rows = (pageObj.rows ?? []).slice();
  if (rows.length) rows[0] = stampHeaderTime(rows[0], now);

  for (let r = 0; r < ROWS; r++) {
    const rowData = rows[r] ?? {
      fg: 'white', bg: 'black', doubleHeight: false,
      cells: enforceRowCells('', 'white', 'black'),
    };

    const rowEl = document.createElement('div');
    rowEl.className = 'tt-row';
    if (rowData.doubleHeight) {
      rowEl.dataset.doubleHeight = 'true';
    }

    const cells = Array.isArray(rowData.cells)
      ? rowData.cells
      : enforceRowCells(rowData.cells, rowData.fg, rowData.bg);

    for (let c = 0; c < COLS; c++) {
      const cell = cells[c] ?? { ch: ' ', fg: 'white', bg: 'black', flash: false, conceal: false };

      const span = document.createElement('span');
      span.className = 'tt-cell';
      span.dataset.fg = safeColour(cell.fg ?? rowData.fg ?? 'white', 'white');
      span.dataset.bg = safeColour(cell.bg ?? rowData.bg ?? 'black', 'black');

      if (cell.flash === true) {
        span.dataset.flash = 'true';
      }

      if (cell.decor === true) span.setAttribute('aria-hidden', 'true');

      const isConcealed = cell.conceal === true;
      if (isConcealed) {
        span.dataset.conceal = 'true';
        if (_revealActive) span.dataset.revealActive = 'true';
        span.textContent = _revealActive ? cell.ch : ' ';
      } else {
        span.textContent = cell.ch ?? ' ';
      }

      // Mark block graphics characters for styling
      const cp = (cell.ch ?? ' ').codePointAt(0);
      if ((cp >= 0x2580 && cp <= 0x259F) || (cp >= 0x1FB00 && cp <= 0x1FB3B)) {
        span.dataset.block = 'true';
      }

      rowEl.appendChild(span);
    }

    gridEl.appendChild(rowEl);
  }

  if (_renderHook) _renderHook(pageObj, _revealActive);
}

/**
 * Update a single cell in the grid without re-rendering the whole page.
 * Row and col are 0-indexed.
 *
 * @param {Element} gridEl
 * @param {number}  row
 * @param {number}  col
 * @param {Object}  cell  { ch, fg, bg, flash, conceal }
 */
export function patchCell(gridEl, row, col, cell) {
  const rowEl = gridEl.children[row];
  if (!rowEl) return;
  const span = rowEl.children[col];
  if (!span) return;

  if (cell.ch !== undefined) {
    span.textContent = (cell.conceal === true && !_revealActive) ? ' ' : cell.ch;
  }
  if (cell.fg !== undefined) span.dataset.fg = safeColour(cell.fg, 'white');
  if (cell.bg !== undefined) span.dataset.bg = safeColour(cell.bg, 'black');
  if (cell.flash !== undefined) {
    if (cell.flash) span.dataset.flash = 'true';
    else delete span.dataset.flash;
  }
  if (cell.conceal !== undefined) {
    if (cell.conceal) span.dataset.conceal = 'true';
    else delete span.dataset.conceal;
  }
}

/**
 * Build the 40-char fastext bar string from a fastext links object.
 * Layout: [RED NNN ][GREEN NNN][YELLOW NNN][CYAN NNN ]
 * Each segment is 10 chars wide.
 *
 * Real teletext style: coloured text on a BLACK background (not coloured blocks).
 * The colour keyword and page number appear in the key's colour; the fill spaces
 * between segments are white on black.
 *
 * @param {{ red, green, yellow, cyan }} fastext
 * @returns {Array} 40-element cell array
 */
export function buildFastextBar(fastext = {}) {
  const COLOURS = ['red', 'green', 'yellow', 'cyan'];
  const cells = [];

  COLOURS.forEach(colour => {
    const page = fastext[colour];
    const label = page != null
      ? `${colour.slice(0, 3).toUpperCase()} ${String(page).padStart(3, '0')} `.slice(0, 10)
      : ' '.repeat(10);
    for (let i = 0; i < 10; i++) {
      // Coloured TEXT on black — authentic teletext Fastext style
      cells.push({ ch: label[i] ?? ' ', fg: colour, bg: 'black' });
    }
  });

  return cells;
}

/**
 * Update the text of a contiguous run of cells in a single row.
 * Used by clock.js and navigator.js for in-place header updates.
 *
 * @param {Element} gridEl
 * @param {number}  row
 * @param {number}  startCol
 * @param {string}  text
 * @param {string}  [fg]
 * @param {string}  [bg]
 */
export function patchRowText(gridEl, row, startCol, text, fg, bg) {
  const rowEl = gridEl.children[row];
  if (!rowEl) return;
  for (let i = 0; i < text.length; i++) {
    const span = rowEl.children[startCol + i];
    if (!span) break;
    span.textContent = text[i];
    if (fg) span.dataset.fg = safeColour(fg, 'white');
    if (bg) span.dataset.bg = safeColour(bg, 'black');
  }
}
