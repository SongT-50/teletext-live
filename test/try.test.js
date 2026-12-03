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
function directAnswer(page) {
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'render_page', arguments: { page } } },
  ];
  const r = spawnSync(process.execPath, [SERVER], { cwd: ROOT, input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8', timeout: 30_000, windowsHide: true });
  const reply = r.stdout.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2);
  return reply.result.content[0].text;
}

describe('REQ-218: try.mjs prints what the render_page tool returns', () => {
  for (const page of [100, 610, 920]) {
    test(`page ${page}: stdout is the tool's text plus one newline, 24 lines of 40 characters`, () => {
      const r = tryRun(String(page));
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
      assert.equal(r.stdout, directAnswer(page) + '\n');
      const lines = r.stdout.replace(/\n$/, '').split('\n');
      assert.equal(lines.length, 24);
      for (const l of lines) assert.equal(Array.from(l).length, 40, JSON.stringify(l));
    });
  }

  test('REQ-219: every one of the 960 cells equals the renderer cell, character for character', () => {
    for (const page of [100, 610]) {
      const def = JSON.parse(readFileSync(join(ROOT, 'pages', `${page}.json`), 'utf8'));
      const expected = resolveBindings(def, { fetchTime: PLACEHOLDER }).rows.map((row) => row.cells.map((c) => c.ch).join(''));
      const got = tryRun(String(page)).stdout.replace(/\n$/, '').split('\n');
      assert.equal(got.length * Array.from(got[0]).length, 960);
      assert.deepEqual(got, expected);
    }
  });

  test('--verbose prints the JSON-RPC tools/call request to stderr and keeps stdout the picture', () => {
    const r = tryRun('610', '--verbose');
    assert.equal(r.status, 0, r.stderr);
    const line = r.stderr.split('\n').find((l) => l.startsWith('request: '));
    assert.ok(line, r.stderr);
    assert.deepEqual(JSON.parse(line.slice('request: '.length)), {
      jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'render_page', arguments: { page: 610 } },
    });
    assert.equal(r.stdout, tryRun('610').stdout);
  });

  test('--fetch adds fetch: true to the arguments; a page without a source ignores it, offline', () => {
    const r = tryRun('100', '--fetch', '--verbose');
    assert.equal(r.status, 0, r.stderr);
    const req = JSON.parse(r.stderr.split('\n').find((l) => l.startsWith('request: ')).slice(9));
    assert.deepEqual(req.params.arguments, { page: 100, fetch: true });
    assert.equal(r.stdout.split('\n').length, 25); // 24 lines and the final newline
  });

  test('errors: a missing page, a bad argument and no argument print one line to stderr and exit 1', () => {
    for (const args of [['999'], ['abc'], [], ['610', '--nope'], ['610', '611']]) {
      const r = tryRun(...args);
      assert.equal(r.status, 1, JSON.stringify(args));
      assert.equal(r.stdout, '');
      assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
    }
    assert.match(tryRun('999').stderr, /999/);
    assert.match(tryRun().stderr, /usage: node tools\/mcp\/try\.mjs/);
  });

  test('try.mjs uses Node built-ins only and starts the real server file', () => {
    const src = readFileSync(TRY, 'utf8');
    for (const m of src.matchAll(/^import .* from '([^']+)'/gm)) assert.match(m[1], /^node:/, m[1]);
    assert.match(src, /teletext-screen\.mjs/);
    assert.match(src, /tools\/call/);
    assert.match(src, /render_page/);
  });
});
