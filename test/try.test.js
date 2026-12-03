/**
 * Round 4 (2026-12-03): REQ-218 and REQ-219. tools/mcp/try.mjs runs the real MCP exchange over stdio
 * and prints the picture the render_page tool returned. No network: --fetch is only checked by the
 * request that is sent, on a page that has no source.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBindings, PLACEHOLDER } from '../engine/renderer.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TRY = join(ROOT, 'tools', 'mcp', 'try.mjs');
const SERVER = join(ROOT, 'tools', 'mcp', 'teletext-screen.mjs');

const tryRun = (...args) => spawnSync(process.execPath, [TRY, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 30_000, windowsHide: true });

/** The tool's own answer, asked directly over stdio, independent of try.mjs. */
function directAnswer(page, extra = {}) {
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'render_page', arguments: { page, ...extra } } },
  ];
  const r = spawnSync(process.execPath, [SERVER], { cwd: ROOT, input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8', timeout: 30_000, windowsHide: true });
  const reply = r.stdout.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2);
  return reply.result.content[0].text;
}

/** The bindings try.mjs must send by default: the bundled snapshot of the page's source. */
function snapshotArgs(page) {
  const def = JSON.parse(readFileSync(join(ROOT, 'pages', `${page}.json`), 'utf8'));
  const snap = JSON.parse(readFileSync(join(ROOT, 'data', 'snapshots', `${def.source}.json`), 'utf8'));
  return { snap, bindings: { ...snap.result.bindings, fetchTime: snap.recordedAt } };
}

describe('REQ-218: try.mjs prints what the render_page tool returns', () => {
  for (const page of [100, 920]) {
    test(`page ${page} (no source): stdout is the tool's text plus one newline, 24 lines of 40 characters`, () => {
      const r = tryRun(String(page));
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      assert.equal(r.stdout, directAnswer(page) + '\n');
      const lines = r.stdout.replace(/\n$/, '').split('\n');
      assert.equal(lines.length, 24);
      for (const l of lines) assert.equal(Array.from(l).length, 40, JSON.stringify(l));
    });
  }

  test('page 610 by default: one bindings line, then the picture drawn from the bundled snapshot, no placeholders, no __rows__', () => {
    const r = tryRun('610');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const { snap, bindings } = snapshotArgs(610);
    const date = snap.recordedAt.slice(0, 10);
    const [first, ...rest] = r.stdout.replace(/\n$/, '').split('\n');
    assert.equal(first, `bindings: bundled snapshot of ${date}; add --fetch for live data`);
    assert.equal(rest.length, 24);
    for (const l of rest) assert.equal(Array.from(l).length, 40, JSON.stringify(l));
    assert.equal(rest.join('\n'), directAnswer(610, { bindings }));
    const picture = rest.join('\n');
    assert.ok(!picture.includes(PLACEHOLDER), 'no placeholder dots');
    assert.ok(!picture.includes('__rows__'), 'no raw marker');
    assert.match(picture, /NOW {2}11C/);
    assert.match(picture, /AQI {2}44 {2}MODERATE/);
    assert.match(picture, /Fetched: 2026-12-03T03:00:00Z/);
  });

  test('every page with a snapshot is complete by default (no placeholder, no __rows__, 24 x 40) and says so', () => {
    for (const page of [200, 300, 400, 500, 600, 610]) {
      const r = tryRun(String(page));
      assert.equal(r.status, 0, `${page}: ${r.stderr}`);
      const [first, ...rest] = r.stdout.replace(/\n$/, '').split('\n');
      assert.match(first, /^bindings: bundled snapshot of \d{4}-\d{2}-\d{2}; add --fetch for live data$/, String(page));
      assert.equal(rest.length, 24, String(page));
      const picture = rest.join('\n');
      assert.ok(!picture.includes(PLACEHOLDER), `${page}: placeholder dots`);
      assert.ok(!picture.includes('__rows__'), `${page}: raw marker`);
    }
  });

  test('--raw keeps the placeholder picture, with no bindings line and no raw __rows__ marker', () => {
    const r = tryRun('610', '--raw');
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.replace(/\n$/, '').split('\n');
    assert.equal(lines.length, 24);
    assert.ok(r.stdout.includes(PLACEHOLDER));
    assert.ok(!r.stdout.includes('__rows__'));
    assert.equal(r.stdout, directAnswer(610) + '\n');
    assert.ok(!r.stdout.includes('bindings:'));
  });

  test('REQ-219: --raw prints every one of the 960 cells as the renderer draws it (the __rows__ slot as one placeholder row)', () => {
    for (const page of [100, 610]) {
      const def = JSON.parse(readFileSync(join(ROOT, 'pages', `${page}.json`), 'utf8'));
      def.rows = def.rows.map((row) => (row.cells.trim() === '__rows__' ? { ...row, cells: PLACEHOLDER } : row));
      const expected = resolveBindings(def, { fetchTime: PLACEHOLDER }).rows.map((row) => row.cells.map((c) => c.ch).join(''));
      const got = tryRun(String(page), '--raw').stdout.replace(/\n$/, '').split('\n');
      assert.equal(got.length * Array.from(got[0]).length, 960);
      assert.deepEqual(got, expected);
    }
  });

  test('--verbose prints the JSON-RPC tools/call request to stderr (snapshot bindings included) and keeps stdout the picture', () => {
    const r = tryRun('610', '--verbose');
    assert.equal(r.status, 0, r.stderr);
    const line = r.stderr.split('\n').find((l) => l.startsWith('request: '));
    assert.ok(line, r.stderr);
    assert.deepEqual(JSON.parse(line.slice('request: '.length)), {
      jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'render_page', arguments: { page: 610, bindings: snapshotArgs(610).bindings } },
    });
    assert.equal(r.stdout, tryRun('610').stdout);
    const raw = tryRun('610', '--raw', '--verbose');
    assert.deepEqual(JSON.parse(raw.stderr.split('\n').find((l) => l.startsWith('request: ')).slice(9)).params.arguments, { page: 610 });
  });

  test('--fetch adds fetch: true and no snapshot bindings; a page without a source ignores it, offline', () => {
    const r = tryRun('100', '--fetch', '--verbose');
    assert.equal(r.status, 0, r.stderr);
    const req = JSON.parse(r.stderr.split('\n').find((l) => l.startsWith('request: ')).slice(9));
    assert.deepEqual(req.params.arguments, { page: 100, fetch: true });
    assert.equal(r.stdout.split('\n').length, 25); // 24 lines and the final newline
  });

  test('errors: a missing page, a bad argument and no argument print one line to stderr and exit 1', () => {
    for (const args of [['999'], ['abc'], [], ['610', '--nope'], ['610', '611'], ['610', '--raw', '--fetch']]) {
      const r = tryRun(...args);
      assert.equal(r.status, 1, JSON.stringify(args));
      assert.equal(r.stdout, '');
      assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
    }
    assert.match(tryRun('999').stderr, /999/);
    assert.match(tryRun().stderr, /usage: node tools\/mcp\/try\.mjs .*--raw/);
  });

  test('try.mjs uses Node built-ins only and starts the real server file', () => {
    const src = readFileSync(TRY, 'utf8');
    for (const m of src.matchAll(/^import .* from '([^']+)'/gm)) assert.match(m[1], /^node:/, m[1]);
    assert.match(src, /teletext-screen\.mjs/);
    assert.match(src, /tools\/call/);
    assert.match(src, /render_page/);
  });
});
