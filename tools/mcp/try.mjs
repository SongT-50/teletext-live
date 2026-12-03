#!/usr/bin/env node
// Try the teletext-screen MCP server without Kiro (REQ-218). Dev-only, Node built-ins only.
//
//   node tools/mcp/try.mjs 610            page 610 drawn from the bundled snapshot of its source (no network)
//   node tools/mcp/try.mjs 610 --fetch    ask the tool to call the live adapter (needs the network)
//   node tools/mcp/try.mjs 610 --raw      no bindings: the placeholder picture (cannot combine with --fetch)
//   node tools/mcp/try.mjs 610 --tz +09:00  draw the Fetched time in that UTC offset (default +00:00: the tool has no browser zone)
//   node tools/mcp/try.mjs 610 --verbose  also print the JSON-RPC request that was sent (stderr)
//
// It starts tools/mcp/teletext-screen.mjs, performs the real initialize + notifications/initialized +
// tools/call exchange over stdio, and writes the first content block of the answer to stdout: 24 lines
// of 40 characters. By default one line above the picture says which bindings were used. Errors go to
// stderr and the exit code is 1.

import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const SERVER = join(HERE, 'teletext-screen.mjs');
const TIMEOUT_MS = 20_000;
const USAGE = 'usage: node tools/mcp/try.mjs <page 100-999> [--fetch | --raw] [--tz +hh:mm] [--verbose]';

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const args = process.argv.slice(2);
const tzAt = args.indexOf('--tz');
const tz = tzAt === -1 ? undefined : args[tzAt + 1];
if (tzAt !== -1 && !/^([+-]\d\d:\d\d|Z)$/.test(tz ?? '')) fail(USAGE);
const rest = tzAt === -1 ? args : args.filter((_, i) => i !== tzAt && i !== tzAt + 1);
const flags = new Set(rest.filter((a) => a.startsWith('--')));
const unknown = [...flags].filter((f) => !['--verbose', '--fetch', '--raw'].includes(f));
const positional = rest.filter((a) => !a.startsWith('--'));
if (unknown.length || positional.length !== 1 || !/^\d{3}$/.test(positional[0]) || (flags.has('--fetch') && flags.has('--raw'))) fail(USAGE);
const page = Number(positional[0]);

/**
 * The bundled last-good snapshot of the page's source, as render_page bindings (REQ-218).
 * Built-ins only, so the checks are the minimum the engine's parseSnapshot makes.
 * @returns {{ bindings?:Object, line:string|null }}
 */
function snapshotBindings() {
  let source;
  try { source = JSON.parse(readFileSync(join(ROOT, 'pages', `${page}.json`), 'utf8')).source; } catch { return { line: null }; }
  if (typeof source !== 'string' || !/^[a-z0-9]+$/.test(source)) return { line: null }; // static page: nothing to bind
  try {
    const snap = JSON.parse(readFileSync(join(ROOT, 'data', 'snapshots', `${source}.json`), 'utf8'));
    const b = snap?.result?.bindings;
    if (snap?.source !== source || !/^\d{4}-\d{2}-\d{2}T/.test(String(snap.recordedAt)) || snap.result.error || !b || typeof b !== 'object' || Array.isArray(b)) throw new Error('bad snapshot');
    return {
      bindings: { ...b, fetchTime: snap.recordedAt },
      line: `bindings: bundled snapshot of ${snap.recordedAt.slice(0, 10)}; add --fetch for live data`,
    };
  } catch {
    return { line: `bindings: none, no bundled snapshot for source "${source}"; add --fetch for live data` };
  }
}

let toolArgs = { page };
let bindingsLine = null;
if (flags.has('--fetch')) toolArgs = { page, fetch: true };
else if (!flags.has('--raw')) {
  const s = snapshotBindings();
  bindingsLine = s.line;
  if (s.bindings) toolArgs = { page, bindings: s.bindings };
}
if (tz !== undefined) toolArgs = { ...toolArgs, tz };
const messages = [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'try.mjs', version: '1' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'render_page', arguments: toolArgs } },
];

const child = spawn(process.execPath, [SERVER], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
const stop = () => { try { child.kill(); } catch { /* already gone */ } };
const timer = setTimeout(() => { stop(); fail(`teletext-screen did not answer within ${TIMEOUT_MS / 1000} s`); }, TIMEOUT_MS);
child.on('error', (err) => { clearTimeout(timer); fail(`cannot start teletext-screen: ${err.message}`); });

let sentCall = false;
const sendCall = () => {
  if (sentCall) return;
  sentCall = true;
  const request = messages[2];
  if (flags.has('--verbose')) process.stderr.write(`request: ${JSON.stringify(request)}\n`);
  child.stdin.write(JSON.stringify(messages[1]) + '\n' + JSON.stringify(request) + '\n');
};

createInterface({ input: child.stdout }).on('line', (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  if (m.id === 1) {
    if (m.error) { stop(); clearTimeout(timer); fail(`initialize failed: ${m.error.message}`); }
    sendCall();
  } else if (m.id === 2) {
    clearTimeout(timer);
    stop();
    if (m.error) fail(`tools/call failed: ${m.error.message}`);
    const first = m.result?.content?.[0]?.text;
    if (m.result?.isError || typeof first !== 'string') fail(first ?? 'the tool returned no text');
    process.stdout.write((bindingsLine ? `${bindingsLine}\n` : '') + first + '\n', () => process.exit(0)); // exit only after the picture is flushed
  }
});

child.stdin.write(JSON.stringify(messages[0]) + '\n');
