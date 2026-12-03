#!/usr/bin/env node
// Dev tool: print the countable facts of this repo as JSON, so the README, the write-up and the
// video quote one source. Node built-ins only. Nothing is written.
//
//   node tools/count-facts.mjs              run the full test suite once and include its totals
//   node tools/count-facts.mjs --no-tests   skip the run ("tests": null), for a quick look
//
// test/consistency.test.js compares the numbers in the README "Facts" table with this output.
// The suite runs inside that test, so the child run sets TTL_COUNT_FACTS=1 and the test skips itself
// there; the two runs list the same test files, so the totals are the same.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOG_FILE, ROOT, run, runTests } from './hooks/lib.mjs';

const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const noFences = (t) => t.replace(/```[\s\S]*?```/g, '');
const dirs = (...p) => readdirSync(join(ROOT, ...p), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const files = (ext, ...p) => readdirSync(join(ROOT, ...p)).filter((n) => n.endsWith(ext)).sort();

/** Requirements and tasks defined by each spec folder (unique ids, code fences ignored). */
export function specFacts() {
  const out = {};
  for (const name of dirs('.kiro', 'specs')) {
    const dir = join('.kiro', 'specs', name);
    const req = existsSync(join(ROOT, dir, 'requirements.md')) ? noFences(read(dir, 'requirements.md')) : '';
    const tasks = existsSync(join(ROOT, dir, 'tasks.md')) ? noFences(read(dir, 'tasks.md')) : '';
    const reqIds = new Set([...req.matchAll(/^\*\*REQ-(\d+)\*\*/gm)].map((m) => m[1]));
    const taskLines = [...tasks.matchAll(/^- \[([ x])\] \*\*T-(\d+)\*\*/gm)];
    out[name] = {
      requirements: reqIds.size,
      tasks: new Set(taskLines.map((m) => m[2])).size,
      ticked: new Set(taskLines.filter((m) => m[1] === 'x').map((m) => m[2])).size,
    };
  }
  return out;
}

function indexSlots() {
  const idx = JSON.parse(read('pages', '100.json'));
  const [a, b] = idx.listRows;
  let used = 0;
  for (let r = a; r <= b; r++) {
    const cells = String(idx.rows[r].cells).padEnd(40);
    for (const half of [cells.slice(0, 20), cells.slice(20, 40)]) if (/\d{3}/.test(half)) used++;
  }
  return { total: (b - a + 1) * 2, used };
}

function hookFacts() {
  const ide = files('.json', '.kiro', 'hooks').flatMap((f) => JSON.parse(read('.kiro', 'hooks', f)).hooks ?? []);
  const agents = files('.json', '.kiro', 'agents').map((f) => JSON.parse(read('.kiro', 'agents', f)));
  const cliNames = new Set(agents.flatMap((a) => (a.hooks ?? []).map((h) => h.name)));
  return { ide: ide.length, cli: cliNames.size, agents: agents.length };
}

/** Ask the MCP server for its tool list over stdio. */
function mcpTools() {
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'count-facts', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  ];
  const r = spawnSync(process.execPath, ['tools/mcp/teletext-screen.mjs'], {
    cwd: ROOT, input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8', timeout: 20_000, windowsHide: true,
  });
  for (const line of (r.stdout ?? '').split(/\r?\n/)) {
    try {
      const m = JSON.parse(line);
      if (m.id === 2) return m.result.tools.length;
    } catch { /* not a JSON line */ }
  }
  return null;
}

/**
 * Classify the lines of .kiro/hooks/FIRINGS.log (REQ-201). A line is
 * `timestamp | hook | trigger | exit=N | result`. The parts add up to `total`:
 *   sessionStarts  SessionStart lines
 *   writeChecks    write-hook lines that ran the validator or the tests
 *   writeSkipped   write-hook lines skipped (path outside pages/, engine/, sources/, test/)
 *   stopRuns       end-of-turn (Stop) lines
 *   other          anything else (a script error, an unknown hook)
 * failingChecks counts every line with a non-zero exit (a failing write check or a failing Stop run).
 */
export function classifyFirings(text) {
  const lines = String(text).split(/\r?\n/).filter(Boolean);
  const out = { total: lines.length, sessionStarts: 0, writeChecks: 0, writeSkipped: 0, failingChecks: 0, stopRuns: 0, other: 0 };
  for (const l of lines) {
    const [, hook = '', trigger = '', exit = '', ...rest] = l.split(' | ');
    const result = rest.join(' | ');
    const code = /^exit=(\d+)$/.exec(exit);
    if (code && Number(code[1]) !== 0) out.failingChecks++;
    if (hook === 'session-context' && trigger === 'SessionStart') out.sessionStarts++;
    else if (hook === 'turn-summary' && trigger === 'Stop') out.stopRuns++;
    else if (hook === 'check-after-write' && /^skipped:/.test(result)) out.writeSkipped++;
    else if (hook === 'check-after-write' && /^(validate-pages|node --test) (OK|FAILED)/.test(result)) out.writeChecks++;
    else out.other++;
  }
  return out;
}

function firings() {
  return classifyFirings(existsSync(LOG_FILE) ? readFileSync(LOG_FILE, 'utf8') : '');
}
function commits() {
  const r = run('git', ['rev-list', '--count', 'HEAD'], 10_000);
  const n = Number(r.out.trim());
  return r.code === 0 && Number.isInteger(n) ? n : null;
}

export function collectFacts({ withTests = true } = {}) {
  const specs = specFacts();
  const sum = (k) => Object.values(specs).reduce((n, s) => n + s[k], 0);
  const hooks = hookFacts();
  let tests = null;
  if (withTests) {
    // Inside `node --test` this variable makes a nested `node --test` print no totals.
    delete process.env.NODE_TEST_CONTEXT;
    const t = runTests();
    const n = (k) => Number(new RegExp(`^# ${k} (\\d+)`, 'm').exec(t.out)?.[1] ?? NaN);
    tests = { total: t.tests, pass: t.pass, fail: t.fail, skipped: n('skipped') };
  }
  const fire = firings();
  return {
    specs: Object.keys(specs).length,
    specDetail: specs,
    requirements: sum('requirements'),
    tasks: { total: sum('tasks'), ticked: sum('ticked') },
    tests,
    pages: files('.json', 'pages').length,
    indexSlots: indexSlots(),
    ideHooks: hooks.ide,
    cliAgentHooks: hooks.cli,
    agents: hooks.agents,
    mcpTools: mcpTools(),
    skills: dirs('.kiro', 'skills').filter((d) => existsSync(join(ROOT, '.kiro', 'skills', d, 'SKILL.md'))).length,
    firings: fire,
    commits: commits(),
  };
}

if (resolve(process.argv[1] ?? '') === resolve(dirname(fileURLToPath(import.meta.url)), 'count-facts.mjs')) {
  process.env.TTL_COUNT_FACTS = '1';
  console.log(JSON.stringify(collectFacts({ withTests: !process.argv.includes('--no-tests') }), null, 2));
}
