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
 * Usage:
 *   node tools/validate-pages.mjs
 *
 * Exit code 0 = all valid. Exit code 1 = one or more errors.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = join(__dirname, '..', 'pages');

const VALID_COLOURS = new Set([
  'black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'
]);

const COLS = 40;
const ROWS = 24;

function containsBinding(str) {
  return /\{\{[^}]+\}\}/.test(str) || str.trim() === '__rows__';
}

function validatePage(filename, json) {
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
    if (errors.length === 0) {
      console.log(`${filename}: OK (page ${json.page}, ${json.rows.length} rows)`);
    } else {
      errors.forEach(e => console.error(`${filename}: ERROR — ${e}`));
      totalErrors += errors.length;
    }
  }

  console.log('');
  if (totalErrors === 0) {
    console.log(`All ${jsonFiles.length} page file(s) are valid.`);
    process.exit(0);
  } else {
    console.error(`${totalErrors} error(s) found across ${jsonFiles.length} page file(s).`);
    process.exit(1);
  }
}

main();
