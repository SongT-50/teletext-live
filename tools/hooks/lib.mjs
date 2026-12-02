// Shared helpers for the Kiro CLI agent hooks (.kiro/agents/teletext-dev.json).
// Node only, no dependencies. Works on Windows and Linux: no shell, no globs.

import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// TTL_HOOK_LOG lets a test redirect the log so it never pollutes the real record.
export const LOG_FILE = process.env.TTL_HOOK_LOG || join(ROOT, '.kiro', 'hooks', 'FIRINGS.log');

/** Parse the hook event JSON from STDIN. Returns {} when STDIN is empty, a TTY, or not JSON. */
export function readEvent() {
  if (process.stdin.isTTY) return {};
  try {
    const raw = readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 240);

/** Append exactly one line: ISO timestamp | hook | trigger | exit code | result. */
export function logFiring(hook, trigger, exit, result) {
  const line = [new Date().toISOString(), hook, oneLine(trigger) || '-', `exit=${exit}`, oneLine(result)].join(' | ');
  try {
    mkdirSync(dirname(LOG_FILE), { recursive: true });
    appendFileSync(LOG_FILE, line + '\n');
  } catch (err) {
    process.stderr.write(`hook log write failed: ${err.message}\n`);
  }
}

/** Run a command without a shell. Returns { code, out } with stdout and stderr merged. */
export function run(cmd, args, timeoutMs = 120_000) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', timeout: timeoutMs, windowsHide: true });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.error) return { code: r.error.code === 'ETIMEDOUT' ? 124 : 127, out: `${out}${r.error.message}` };
  return { code: r.status ?? 1, out };
}

/** Test files, as explicit paths: test/*.test.js plus test/grid-invariant.js. */
export function testFiles() {
  const names = readdirSync(join(ROOT, 'test'))
    .filter((n) => n.endsWith('.test.js') || n === 'grid-invariant.js')
    .sort();
  return names.map((n) => `test/${n}`);
}

export const runValidator = () => run(process.execPath, ['tools/validate-pages.mjs']);

/** Run the node test command with the TAP reporter so the totals are easy to parse. */
export function runTests() {
  const r = run(process.execPath, ['--test', '--test-reporter=tap', ...testFiles()], 300_000);
  const n = (k) => Number(new RegExp(`^# ${k} (\\d+)`, 'm').exec(r.out)?.[1] ?? NaN);
  return { ...r, tests: n('tests'), pass: n('pass'), fail: n('fail') };
}

export const testSummary = (t) =>
  Number.isNaN(t.tests) ? `no test totals (exit ${t.code})` : `${t.pass}/${t.tests} pass, ${t.fail} fail`;

export const validatorSummary = (v) => {
  const lines = v.out.trim().split(/\r?\n/).filter(Boolean);
  return lines.length ? lines[lines.length - 1] : `no output (exit ${v.code})`;
};

/** Last lines of a failing run, for the agent to read. */
export const tail = (out, n = 25) => out.trim().split(/\r?\n/).slice(-n).join('\n');

/**
 * Find the file path a write tool touched. Looks at the usual key names first, then at any short
 * string value. Returns a repo-relative path with forward slashes, or null.
 */
export function writtenPath(event) {
  const input = event.tool_input ?? {};
  const keys = ['path', 'file_path', 'filePath', 'file', 'filename', 'target', 'target_file'];
  const candidates = keys.map((k) => input[k]).filter((v) => typeof v === 'string');
  if (!candidates.length) {
    for (const v of Object.values(input)) if (typeof v === 'string' && v.length < 260 && !/[\r\n]/.test(v)) candidates.push(v);
  }
  for (const c of candidates) {
    const abs = resolve(event.cwd || ROOT, c);
    const rel = relative(ROOT, abs);
    if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return rel.split(sep).join('/');
  }
  return null;
}
