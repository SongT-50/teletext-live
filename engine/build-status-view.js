/**
 * engine/build-status-view.js
 * Page 920 BUILD STATUS (REQ-216, REQ-217): the model that turns data/build-status.json,
 * written by the Kiro CLI hook scripts (tools/hooks/status.mjs), into a 40 x 24 page.
 *
 * Pure: no DOM, no global, no timer. The clock and the zone offset are arguments, the
 * fetch function is injected. The page JSON stays static (white rows with {{bindings}});
 * the colours that depend on the data (state line, PASS and FAIL rows, the strip) are
 * set here, after resolveBindings(), so the validator can still read the JSON.
 */

import { resolveBindings } from './renderer.js';
import { localStamp, zoneOffset } from './kiosk-log-view.js';

export const STATUS_URL = 'data/build-status.json';
export const STATUS_REFRESH_MS = 3000;
export const STATUS_VERSION = 1;
export const STRIP_LEN = 24;
const COLS = 40;

/** Row numbers in pages/920.json that this module colours. A test checks the JSON agrees. */
export const ROWS = Object.freeze({ state: 3, validator: 8, tests: 9, results: [13, 14, 15, 16, 17, 18], strip: 19 });
/** Strip: first block cell. The legend ` Last 24 checks ` fills columns 0 to 15; the 24 blocks end at column 39. */
export const STRIP_COL = 16;

const text = (v, max = 60) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v) => (Number.isFinite(v) ? Math.trunc(v) : null);
const fit = (s) => Array.from(String(s)).slice(0, COLS).join('');

/** Last `n` characters; a leading ~ marks a cut. Paths are more useful at the end. */
function tail(s, n) {
  const a = Array.from(s);
  return a.length <= n ? s : '~' + a.slice(a.length - (n - 1)).join('');
}

/**
 * Parse the file's text. Returns { status } for a version-1 record and { malformed: true }
 * for anything else (not JSON, wrong shape). Missing files are handled by the caller.
 * @param {string} body
 * @returns {{status:Object}|{malformed:true}}
 */
export function parseBuildStatus(body) {
  let s;
  try { s = JSON.parse(body); } catch { return { malformed: true }; }
  const ok = s && typeof s === 'object' && !Array.isArray(s) && s.v === STATUS_VERSION
    && typeof s.updatedAt === 'string' && Number.isFinite(Date.parse(s.updatedAt))
    && s.last && typeof s.last === 'object' && typeof s.last.hook === 'string'
    && s.standing && typeof s.standing === 'object'
    && s.session && typeof s.session === 'object' && Number.isFinite(s.session.checks) && Number.isFinite(s.session.failing)
    && Array.isArray(s.recent) && typeof s.strip === 'string';
  return ok ? { status: s } : { malformed: true };
}

/**
 * Read the file through an injected fetch. A network error or an HTTP error is "missing"; the
 * caller keeps polling, so the page recovers when the file appears.
 * @param {(url:string, init:Object) => Promise<{ok:boolean, text:() => Promise<string>}>} fetchFn
 */
export async function loadBuildStatus(fetchFn) {
  try {
    const res = await fetchFn(STATUS_URL, { cache: 'no-store' });
    if (!res.ok) return { missing: true };
    return parseBuildStatus(await res.text());
  } catch {
    return { missing: true };
  }
}

/** The standing checks that have a result, in order: validator, tests. */
export function standingChecks(status) {
  const out = [];
  for (const name of ['validator', 'tests']) {
    const c = status?.standing?.[name];
    if (c && typeof c === 'object') out.push({ name, ok: c.ok === true, c });
  }
  return out;
}

/** @returns {'green'|'red'|'empty'|'missing'|'malformed'} */
export function stateOf(input) {
  if (input?.missing) return 'missing';
  if (!input?.status) return 'malformed';
  const checks = standingChecks(input.status);
  if (!checks.length) return 'empty';
  return checks.every((c) => c.ok) ? 'green' : 'red';
}

function ageText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

const WHAT = { validator: 'val', tests: 'test', 'validator+tests': 'v+t' };

/**
 * The big state line (REQ-216): the test count says what "green" means.
 * `ALL GREEN 564/564`, `3 FAILING 561/564` (failing tests), `VALIDATOR FAIL 564/564`.
 * Without usable test totals the numbers are left out rather than invented.
 */
function stateText(s, state, checks) {
  if (state !== 'green' && state !== 'red') return 'NO CHECKS YET';
  const t = s.standing.tests;
  const total = t && typeof t === 'object' ? int(t.total) : null;
  const pass = t && typeof t === 'object' ? int(t.pass) : null;
  const counts = total !== null && pass !== null ? ` ${pass}/${total}` : '';
  if (state === 'green') return `ALL GREEN${counts}`;
  const testsBad = checks.some((c) => c.name === 'tests' && !c.ok);
  if (!testsBad) return `VALIDATOR FAIL${counts}`;
  const fail = int(t.fail);
  return `${fail !== null ? fail : 'TESTS'} FAILING${counts}`;
}
const BLANK = ['hook', 'file', 'when', 'validator', 'tests', 'session', 'r0', 'r1', 'r2', 'r3', 'r4', 'r5'];

/**
 * {{binding}} values for pages/920.json. Every value is a short string; the renderer cuts to 40.
 * @param {{status?:Object, missing?:true, malformed?:true}} input
 * @param {number} nowMs
 * @param {{tzOffsetMin?:number}} [opts]  minutes east of UTC; default the browser zone
 */
export function buildStatusBindings(input, nowMs, { tzOffsetMin } = {}) {
  const b = Object.fromEntries(BLANK.map((k) => [k, '']));
  const state = stateOf(input);
  if (state === 'missing') {
    return { ...b, state: ' NO STATUS FILE', hook: ' data/build-status.json was not found.', file: ' The hooks in tools/hooks write it.' };
  }
  if (state === 'malformed') {
    return { ...b, state: ' STATUS FILE UNREADABLE', hook: ' data/build-status.json is not a valid', file: ' version 1 record. Next hook run fixes it.' };
  }
  const s = input.status;
  const checks = standingChecks(s);
  b.state = ` ${stateText(s, state, checks)}`;

  const last = s.last;
  const file = text(last.file, 120);
  b.hook = fit(` Hook  ${text(last.hook, 33)}`);
  b.file = file ? fit(` File  ${tail(file, 33)}`) : fit(` Event ${text(last.event, 33) || '-'}${last.skipped ? ' (no check)' : ''}`);
  const at = Date.parse(s.updatedAt);
  b.when = fit(` Run   ${localStamp(s.updatedAt, tzOffsetMin)} ${zoneOffset(s.updatedAt, tzOffsetMin)} (${ageText(nowMs - at)})`);

  const v = s.standing.validator;
  b.validator = v && typeof v === 'object'
    ? fit(` Validator ${v.ok === true ? 'PASS' : 'FAIL'} ${text(v.summary, 24)}`)
    : ' Validator not run yet';
  const t = s.standing.tests;
  if (t && typeof t === 'object') {
    const total = int(t.total), pass = int(t.pass), fail = int(t.fail);
    const detail = t.ok === true
      ? (pass !== null && total !== null ? `${pass}/${total}` : 'no totals')
      : (fail !== null && total !== null ? `${fail} of ${total} fail` : 'no totals');
    b.tests = fit(` Tests     ${t.ok === true ? 'PASS' : 'FAIL'} ${detail}`);
  } else {
    b.tests = ' Tests     not run yet';
  }

  b.session = fit(` Session: ${int(s.session.checks) ?? 0} checks, ${int(s.session.failing) ?? 0} failed earlier`);

  const recent = s.recent.filter((r) => r && typeof r === 'object').slice(0, 6);
  recent.forEach((r, i) => {
    const hm = localStamp(r.at, tzOffsetMin).slice(6);
    const where = text(r.file, 120) || text(r.event, 23) || text(r.hook, 23);
    b[`r${i}`] = fit(` ${hm} ${r.ok === true ? 'PASS' : 'FAIL'} ${(WHAT[r.what] ?? '?').padEnd(4)} ${tail(where, 23)}`);
  });
  if (!recent.length) b.r0 = ' no check has run yet';
  return b;
}

const recolour = (row, fg, flash = false) => ({
  ...row,
  fg,
  cells: row.cells.map((c) => ({ ...c, fg, flash })),
});

/**
 * Page 920 as 24 resolved rows: bindings resolved, then the data-dependent colours applied.
 * @param {Object} pageDef  pages/920.json
 * @param {{status?:Object, missing?:true, malformed?:true}} input
 * @param {number} nowMs
 * @param {{tzOffsetMin?:number}} [opts]
 */
export function buildStatusPage(pageDef, input, nowMs, opts = {}) {
  const page = resolveBindings(pageDef, buildStatusBindings(input, nowMs, opts));
  const rows = page.rows.slice();
  const state = stateOf(input);

  rows[ROWS.state] = recolour(rows[ROWS.state],
    state === 'green' ? 'green' : state === 'red' || state === 'malformed' ? 'red' : 'yellow',
    state === 'red');

  if (input?.status) {
    const s = input.status;
    ['validator', 'tests'].forEach((name) => {
      const c = s.standing?.[name];
      rows[ROWS[name]] = recolour(rows[ROWS[name]], c && typeof c === 'object' ? (c.ok === true ? 'green' : 'red') : 'white');
    });
    ROWS.results.forEach((row, i) => {
      const r = s.recent[i];
      if (r && typeof r === 'object') rows[row] = recolour(rows[row], r.ok === true ? 'green' : 'red');
    });
    // Strip: oldest at the left, newest at the right, ending at column 39. `strip` is newest first.
    const marks = Array.from(s.strip.replace(/[^GR]/g, '').slice(0, STRIP_LEN)).reverse();
    const cells = rows[ROWS.strip].cells.map((c) => ({ ...c }));
    marks.forEach((m, i) => {
      const col = STRIP_COL + (STRIP_LEN - marks.length) + i;
      cells[col] = { ...cells[col], ch: '\u2588', fg: m === 'G' ? 'green' : 'red' };
    });
    rows[ROWS.strip] = { ...rows[ROWS.strip], cells };
  }
  return { ...page, rows };
}
