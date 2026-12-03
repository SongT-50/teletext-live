/**
 * tools/validate-pages.mjs
 * Validate all files in /pages/ against the page schema and the 40×24 rule.
 *
 * Rules checked:
 *   1. File is valid JSON.
 *   2. Has required fields: page (integer 100–999), title (string ≤20), rows (array).
 *   3. rows.length === 24.
 *   4. Every row has fg, bg fields that are valid teletext colours (or missing = OK, defaults apply).
 *   5. For rows where cells is a plain string (no bindings), string length is exactly 40.
 *      Rows with {{bindings}} or the special "__rows__" value are skipped for length check
 *      (they are resolved at runtime).
 *   6. For rows where cells is an array, array length is exactly 40.
 *
 * Also exports validatePage() and validateLost() for tools/mcp/teletext-screen.mjs.
 *
 * Usage:
 *   node tools/validate-pages.mjs
 *
 * Exit code 0 = all valid. Exit code 1 = one or more errors.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', 'pages');
const { FRAGMENTS, CODE, fragmentText } = await import(
  pathToFileURL(join(__dirname, '..', 'engine', 'lost.js')).href
);

const { creditErrors } = await import(
  pathToFileURL(join(__dirname, '..', 'engine', 'credit.js')).href
);

const VALID_COLOURS = new Set([
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'
]);

const COLS = 40;
const ROWS = 24;

function containsBinding(str) {
  return /\{\{[^}]+\}\}/.test(str) || str.trim() === '__rows__';
}

export function validatePage(filename, json) {
  const errors = [];

  // Required fields
  if (typeof json.page !== 'number' || !Number.isInteger(json.page) || json.page < 100 || json.page > 999) {
    errors.push(`"page" must be an integer 100–999, got: ${JSON.stringify(json.page)}`);
  }
  if (typeof json.title !== 'string') {
    errors.push('"title" must be a string');
  } else if (json.title.length > 20) {
    errors.push(`"title" must be ≤20 chars, got ${json.title.length}: "${json.title}"`);
  }
  if (!Array.isArray(json.rows)) {
    errors.push('"rows" must be an array');
    return errors;
  }

  // Credit line (REQ-196): every page with a live source, and the restored
  // bulletin (777), must name its provider.
  if (json.credit !== undefined) {
    creditErrors(json.credit).forEach(e => errors.push(e));
  } else if ((typeof json.source === 'string' && json.source !== 'meta') || json.page === 777) {
    errors.push('live page has no "credit" (array of { name, url, licence?, licenceUrl? }; see REQ-196)');
  }

  // Row count
  if (json.rows.length !== ROWS) {
    errors.push(`rows.length must be ${ROWS}, got ${json.rows.length}`);
  }

  // Per-row checks
  json.rows.forEach((row, i) => {
    if (typeof row !== 'object' || row === null) {
      errors.push(`row[${i}] is not an object`);
      return;
    }

    // Colour checks
    if (row.fg !== undefined && !VALID_COLOURS.has(row.fg)) {
      errors.push(`row[${i}].fg "${row.fg}" is not a valid teletext colour`);
    }
    if (row.bg !== undefined && !VALID_COLOURS.has(row.bg)) {
      errors.push(`row[${i}].bg "${row.bg}" is not a valid teletext colour`);
    }

    const cells = row.cells;

    if (typeof cells === 'string') {
      // Skip length check if row contains bindings or is the __rows__ injection slot
      if (!containsBinding(cells)) {
        // Count Unicode code points (not UTF-16 code units) for emoji/block chars
        const codePoints = [...cells].length;
        if (codePoints !== COLS) {
          errors.push(`row[${i}].cells string is ${codePoints} chars, expected ${COLS}: "${cells.slice(0, 50)}"`);
        }
      }
    } else if (Array.isArray(cells)) {
      if (cells.length !== COLS) {
        errors.push(`row[${i}].cells array has ${cells.length} elements, expected ${COLS}`);
      }
      cells.forEach((cell, c) => {
        if (typeof cell !== 'object' || cell === null) {
          errors.push(`row[${i}].cells[${c}] is not an object`);
        }
      });
    } else if (cells !== undefined) {
      errors.push(`row[${i}].cells must be a string or array, got ${typeof cells}`);
    }
  });

  return errors;
}

/**
 * Cross-check "The Lost Broadcast" fragments against engine/lost.js (the single
 * source of truth for the restore code) and the hidden-channel pages.
 * @param {Map<number, Object>} pages  parsed page JSON keyed by page number
 * @returns {string[]} error messages
 */
export function validateLost(pages) {
  const errors = [];
  const defined = new Set(FRAGMENTS.map(f => f.page));

  if (!/^\d{4}$/.test(CODE)) errors.push(`lost.js CODE must be 4 digits, got "${CODE}"`);
  const idx = FRAGMENTS.map(f => f.index).sort((a, b) => a - b).join(',');
  if (idx !== '1,2,3,4') errors.push(`lost.js fragment indexes must be 1,2,3,4, got ${idx}`);

  for (const def of FRAGMENTS) {
    const label = `${def.page}.json`;
    const page = pages.get(def.page);
    const fr = page?.fragment;
    if (!fr) { errors.push(`${label}: missing "fragment" (lost.js defines one for page ${def.page})`); continue; }
    if (fr.index !== def.index) errors.push(`${label}: fragment.index ${fr.index} != lost.js ${def.index}`);
    if (fr.row !== def.row) errors.push(`${label}: fragment.row ${fr.row} != lost.js ${def.row}`);
    if (fr.col !== def.col) errors.push(`${label}: fragment.col ${fr.col} != lost.js ${def.col}`);
    const expected = fragmentText(def);
    if (fr.text !== expected) errors.push(`${label}: fragment.text "${fr.text}" != lost.js "${expected}"`);

    // Placement: inside the grid, on a static blank stretch (no live data overlap).
    if (!Number.isInteger(fr.row) || fr.row < 1 || fr.row > 22) {
      errors.push(`${label}: fragment.row must be 1..22`);
      continue;
    }
    const len = typeof fr.text === 'string' ? [...fr.text].length : 0;
    if (!Number.isInteger(fr.col) || fr.col < 0 || fr.col + len > COLS) {
      errors.push(`${label}: fragment does not fit in ${COLS} columns (col ${fr.col}, ${len} chars)`);
      continue;
    }
    const cells = page.rows?.[fr.row]?.cells;
    if (typeof cells !== 'string' || containsBinding(cells)) {
      errors.push(`${label}: fragment row ${fr.row} must be a static string row (no bindings)`);
    } else if (cells.slice(fr.col, fr.col + len).trim() !== '') {
      errors.push(`${label}: fragment overlaps text on row ${fr.row}`);
    }
  }

  for (const [num, page] of pages) {
    if (page.fragment && !defined.has(num)) {
      errors.push(`${num}.json: has a "fragment" but lost.js defines none for page ${num}`);
    }
  }

  for (const num of [777, 778]) {
    const page = pages.get(num);
    if (!page) errors.push(`${num}.json: missing`);
    else if (page.view !== 'lost') errors.push(`${num}.json: "view" must be "lost"`);
  }

  const idxPage = pages.get(100);
  if (!idxPage || !Number.isInteger(idxPage.lostLine) || idxPage.lostLine < 1 || idxPage.lostLine > 22) {
    errors.push('100.json: "lostLine" must be a row number 1..22');
  } else if (!/P777/.test(String(idxPage.rows?.[idxPage.lostLine]?.cells ?? ''))) {
    errors.push(`100.json: row ${idxPage.lostLine} must contain the P777 line`);
  }

  return errors;
}

/**
 * Check the kiosk rotation list in pages/100.json (REQ-147): an array of page
 * numbers that exist, never the hidden channel (777, 778) or the kiosk log (910).
 * @param {Map<number, Object>} pages  parsed page JSON keyed by page number
 * @returns {string[]} error messages
 */
export function validateKiosk(pages) {
  const errors = [];
  const idx = pages.get(100);
  if (!idx || idx.kiosk === undefined) return errors; // optional: engine falls back to the default list
  const list = idx.kiosk;
  if (!Array.isArray(list) || list.length === 0) {
    errors.push('100.json: "kiosk" must be a non-empty array of page numbers');
    return errors;
  }
  const seen = new Set();
  for (const n of list) {
    if (!Number.isInteger(n)) { errors.push(`100.json: kiosk entry ${JSON.stringify(n)} is not a page number`); continue; }
    if (n === 777 || n === 778) errors.push(`100.json: kiosk must not include hidden page ${n}`);
    else if (n === 910) errors.push('100.json: kiosk must not include page 910 (the kiosk log never rotates)');
    else if (n === 920) errors.push('100.json: kiosk must not include page 920 (the build status never rotates)');
    else if (!pages.has(n)) errors.push(`100.json: kiosk page ${n} has no page file`);
    if (seen.has(n)) errors.push(`100.json: kiosk page ${n} is listed twice`);
    seen.add(n);
  }
  return errors;
}

/**
 * Check the two-column page list on page 100 (REQ-158, REQ-159).
 * `listRows: [first, last]` names the rows that hold the list. Each row is 40 characters:
 * two 20-character entries, each blank or " NNN Title" (title 1..15 characters).
 * Every page file except the hidden 777 and 778 is listed exactly once, no entry names a
 * missing page, empty slots come only after the last entry, and the Lost Broadcast row
 * (`lostLine`) is outside the list.
 * @param {Map<number, Object>} pages  parsed page JSON keyed by page number
 * @returns {string[]} error messages
 */
export function validateIndex(pages) {
  const errors = [];
  const idx = pages.get(100);
  if (!idx) return errors; // a missing page 100 is reported elsewhere
  const range = idx.listRows;
  if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isInteger)
      || range[0] < 1 || range[1] > 22 || range[0] > range[1]) {
    errors.push('100.json: "listRows" must be [first, last] with 1 <= first <= last <= 22');
    return errors;
  }
  const [first, last] = range;
  if (Number.isInteger(idx.lostLine) && idx.lostLine >= first && idx.lostLine <= last) {
    errors.push(`100.json: "lostLine" (${idx.lostLine}) must be outside "listRows" [${first}, ${last}]`);
  }
  const listed = [];
  let sawBlank = false;
  for (let r = first; r <= last; r++) {
    const cells = idx.rows?.[r]?.cells;
    if (typeof cells !== 'string' || [...cells].length !== 40) {
      errors.push(`100.json: list row ${r} must be 40 characters`);
      continue;
    }
    for (const slot of [cells.slice(0, 20), cells.slice(20, 40)]) {
      if (slot.trim() === '') { sawBlank = true; continue; }
      const m = /^ (\d{3}) (\S.{0,14})$/.exec(slot.trimEnd());
      if (!m) { errors.push(`100.json: list row ${r} has a malformed entry "${slot.trimEnd()}" (want " NNN Title", title at most 15 characters)`); continue; }
      if (sawBlank) errors.push(`100.json: list row ${r} has an entry after an empty slot (empty slot before ${m[1]}; fill slots in order)`);
      listed.push(Number(m[1]));
    }
  }
  const seen = new Set();
  for (const n of listed) {
    if (n === 777 || n === 778) errors.push(`100.json: the index must not list hidden page ${n}`);
    else if (!pages.has(n)) errors.push(`100.json: index entry ${n} has no page file`);
    if (seen.has(n)) errors.push(`100.json: page ${n} is listed twice in the index`);
    seen.add(n);
  }
  for (const n of [...pages.keys()].sort((a, b) => a - b)) {
    if (n !== 777 && n !== 778 && !seen.has(n)) errors.push(`100.json: page ${n} is not listed in the index`);
  }
  return errors;
}

/**
 * The restored bulletin (777) shows data from pages 200, 300, 400 and 500, so
 * its credits must cover the URLs credited on those pages (REQ-196).
 * @param {Map<number, Object>} pages  parsed page JSON keyed by page number
 * @returns {string[]} error messages
 */
export function validateCredits(pages) {
  const errors = [];
  const lost = pages.get(777);
  if (!lost || !Array.isArray(lost.credit)) return errors; // reported by validatePage
  const have = new Set(lost.credit.map(c => c?.url));
  for (const n of [200, 300, 400, 500]) {
    const list = pages.get(n)?.credit;
    if (!Array.isArray(list)) continue;
    for (const c of list) {
      if (!have.has(c?.url)) errors.push(`777.json: "credit" lacks ${c?.url} credited on page ${n}`);
    }
  }
  return errors;
}

async function main() {
  let files;
  try {
    files = await readdir(PAGES_DIR);
  } catch (err) {
    console.error(`Cannot read pages directory: ${err.message}`);
    process.exit(1);
  }

  const jsonFiles = files.filter(f => f.endsWith('.json'));
  if (jsonFiles.length === 0) {
    console.error('No .json files found in pages/');
    process.exit(1);
  }

  let totalErrors = 0;
  const parsedPages = new Map();

  for (const filename of jsonFiles.sort()) {
    const filepath = join(PAGES_DIR, filename);
    let raw, json;

    try {
      raw = await readFile(filepath, 'utf8');
    } catch (err) {
      console.error(`${filename}: Cannot read file: ${err.message}`);
      totalErrors++;
      continue;
    }

    try {
      json = JSON.parse(raw);
    } catch (err) {
      console.error(`${filename}: Invalid JSON: ${err.message}`);
      totalErrors++;
      continue;
    }

    const errors = validatePage(filename, json);
    if (typeof json?.page === 'number') parsedPages.set(json.page, json);
    if (errors.length === 0) {
      console.log(`${filename}: OK (page ${json.page}, ${json.rows.length} rows)`);
    } else {
      errors.forEach(e => console.error(`${filename}: ERROR — ${e}`));
      totalErrors += errors.length;
    }
  }

  const lostErrors = validateLost(parsedPages);
  lostErrors.forEach(e => console.error(`lost-broadcast: ERROR — ${e}`));
  totalErrors += lostErrors.length;

  const kioskErrors = validateKiosk(parsedPages);
  kioskErrors.forEach(e => console.error(`kiosk: ERROR — ${e}`));
  totalErrors += kioskErrors.length;

  const indexErrors = validateIndex(parsedPages);
  indexErrors.forEach(e => console.error(`index: ERROR — ${e}`));
  totalErrors += indexErrors.length;

  const creditCrossErrors = validateCredits(parsedPages);
  creditCrossErrors.forEach(e => console.error(`credit: ERROR — ${e}`));
  totalErrors += creditCrossErrors.length;

  console.log('');
  if (totalErrors === 0) {
    console.log(`All ${jsonFiles.length} page file(s) are valid.`);
    process.exit(0);
  } else {
    console.error(`${totalErrors} error(s) found across ${jsonFiles.length} page file(s).`);
    process.exit(1);
  }
}

// Run the CLI only when invoked directly; importing (tools/mcp/teletext-screen.mjs) has no side effects.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
