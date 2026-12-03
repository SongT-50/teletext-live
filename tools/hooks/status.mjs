// Build-status record written by the three Kiro CLI hook scripts (REQ-214, REQ-215).
// Dev-only, Node built-ins only. Page 920 of the site reads data/build-status.json.
//
//   nextStatus(prev, run, opts)   pure: no clock, no file system, no environment
//   writeBuildStatus(opts)        reads the old file, calls nextStatus, writes the new one; never throws
//
// A hook must never fail because of this file: every error is swallowed, reported once on stderr
// (through `warn`) and returned as { ok: false }.

import * as nodeFs from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT } from './lib.mjs';

export const STATUS_VERSION = 1;
export const RECENT_MAX = 6;
export const STRIP_MAX = 24;
const TEXT_MAX = 120;

// TTL_BUILD_STATUS lets a test redirect the file so it never touches the committed record.
export const STATUS_FILE = process.env.TTL_BUILD_STATUS || join(ROOT, 'data', 'build-status.json');

const str = (v) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX) : null);
const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.trunc(v) : null);

function cleanValidator(v, at) {
  return v ? { ok: v.ok === true, summary: str(v.summary), at } : null;
}
function cleanTests(t, at) {
  return t ? { ok: t.ok === true, total: count(t.total), pass: count(t.pass), fail: count(t.fail), at } : null;
}

/** Keep a previous record only when it has the version-1 shape the writer made. */
function usablePrev(prev) {
  if (!prev || typeof prev !== 'object' || prev.v !== STATUS_VERSION) return null;
  const s = prev.session;
  if (!s || typeof s !== 'object' || !Number.isFinite(s.checks) || !Number.isFinite(s.failing)) return null;
  return prev;
}

/**
 * The record after one more hook run.
 * @param {Object|null} prev  the record read from the file, or null
 * @param {{hook:string, event?:string, tool?:string|null, file?:string|null, skipped?:boolean, skipReason?:string|null,
 *          validator?:{ok:boolean,summary?:string}|null, tests?:{ok:boolean,total?:number,pass?:number,fail?:number}|null}} run
 * @param {{at:string, sessionId?:string|null, newSession?:boolean}} opts  at: ISO UTC time of this run
 */
export function nextStatus(prev, run, { at, sessionId = null, newSession = false }) {
  const old = usablePrev(prev);
  const validator = cleanValidator(run.validator, at);
  const tests = cleanTests(run.tests, at);
  const skipped = run.skipped === true;
  const ran = (validator ? 1 : 0) + (tests ? 1 : 0);
  const failed = (validator && !validator.ok ? 1 : 0) + (tests && !tests.ok ? 1 : 0);

  const sid = str(sessionId);
  const fresh = newSession === true || !old || (sid !== null && old.session.id !== sid);
  const session = fresh
    ? { id: sid ?? `s-${at}`, since: at, checks: 0, failing: 0 }
    : { id: old.session.id, since: old.session.since, checks: old.session.checks, failing: old.session.failing };
  session.checks += ran;
  session.failing += failed;

  const last = {
    at,
    hook: str(run.hook) ?? 'unknown',
    event: str(run.event),
    tool: str(run.tool),
    file: str(run.file),
    skipped,
    skipReason: skipped ? str(run.skipReason) : null,
    validator,
    tests,
    ok: skipped || ran === 0 ? null : failed === 0,
  };

  const standing = {
    validator: validator ?? old?.standing?.validator ?? null,
    tests: tests ?? old?.standing?.tests ?? null,
  };

  let recent = Array.isArray(old?.recent) ? old.recent.slice(0, RECENT_MAX) : [];
  let strip = typeof old?.strip === 'string' ? old.strip.replace(/[^GR]/g, '').slice(0, STRIP_MAX) : '';
  if (ran > 0 && !skipped) {
    recent = [{
      at, hook: last.hook, event: last.event, tool: last.tool, file: last.file,
      what: validator && tests ? 'validator+tests' : validator ? 'validator' : 'tests',
      ok: failed === 0,
    }, ...recent].slice(0, RECENT_MAX);
    strip = ((failed === 0 ? 'G' : 'R') + strip).slice(0, STRIP_MAX);
  }

  return { v: STATUS_VERSION, updatedAt: at, last, standing, session, recent, strip };
}

/**
 * Record one hook run in the status file. Never throws.
 * @param {Object} o
 * @param {Object} o.run          see nextStatus
 * @param {string|null} [o.sessionId]
 * @param {boolean} [o.newSession]
 * @param {string} [o.file]       default STATUS_FILE
 * @param {Object} [o.fs]         readFileSync, writeFileSync, renameSync, unlinkSync, mkdirSync; default node:fs
 * @param {() => number} [o.now]  default Date.now
 * @param {(msg:string) => void} [o.warn]  default: one line on stderr
 * @returns {{ok:boolean, error?:string}}
 */
export function writeBuildStatus({
  run, sessionId = null, newSession = false, file = STATUS_FILE,
  fs = nodeFs, now = Date.now, warn = (m) => process.stderr.write(`${m}\n`),
}) {
  try {
    let prev = null;
    try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* no file or not JSON: start a new record */ }
    const next = nextStatus(prev, run, { at: new Date(now()).toISOString(), sessionId, newSession });
    const text = JSON.stringify(next, null, 2) + '\n';
    fs.mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    try {
      fs.writeFileSync(tmp, text);
      fs.renameSync(tmp, file);
    } catch {
      try { fs.unlinkSync(tmp); } catch { /* nothing to remove */ }
      fs.writeFileSync(file, text);
    }
    return { ok: true };
  } catch (err) {
    const message = String(err?.message ?? err);
    try { warn(`build-status write failed: ${message}`); } catch { /* even warning must not fail the hook */ }
    return { ok: false, error: message };
  }
}

/** Run record for a validator result as lib.mjs returns it ({ code, out }). */
export function validatorRun(v, summary) {
  return { ok: v.code === 0, summary };
}
/** Run record for a test result as lib.mjs returns it ({ code, tests, pass, fail }). */
export function testsRun(t) {
  return { ok: t.code === 0, total: t.tests, pass: t.pass, fail: t.fail };
}
