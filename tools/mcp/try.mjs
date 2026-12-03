#!/usr/bin/env node
// Try the teletext-screen MCP server without Kiro (REQ-218). Dev-only, Node built-ins only.
//
//   node tools/mcp/try.mjs 610            print page 610 as the agent's render_page tool returns it
//   node tools/mcp/try.mjs 610 --verbose  also print the JSON-RPC request that was sent (stderr)
//   node tools/mcp/try.mjs 610 --fetch    ask the tool to call the live adapter (needs the network)
//
// It starts tools/mcp/teletext-screen.mjs, performs the real initialize + notifications/initialized +
// tools/call exchange over stdio, and writes the first content block of the answer to stdout: 24 lines
// of 40 characters, nothing else. Errors go to stderr and the exit code is 1.

import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const SERVER = join(dirname(fileURLToPath(import.meta.url)), 'teletext-screen.mjs');
const TIMEOUT_MS = 20_000;
const USAGE = 'usage: node tools/mcp/try.mjs <page 100-999> [--verbose] [--fetch]';

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const unknown = [...flags].filter((f) => f !== '--verbose' && f !== '--fetch');
const positional = args.filter((a) => !a.startsWith('--'));
if (unknown.length || positional.length !== 1 || !/^\d{3}$/.test(positional[0])) fail(USAGE);
const page = Number(positional[0]);

const toolArgs = { page, ...(flags.has('--fetch') ? { fetch: true } : {}) };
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
    process.stdout.write(first + '\n', () => process.exit(0)); // exit only after the picture is flushed
  }
});

child.stdin.write(JSON.stringify(messages[0]) + '\n');
