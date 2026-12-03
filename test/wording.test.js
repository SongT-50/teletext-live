/**
 * Round 4 (2026-12-03): REQ-219 and REQ-220. The README try box and a wording sweep that stays swept:
 * no "only such" or "first of its kind" claim, "reads the grid as text" instead of "sees the screen",
 * no unqualified timing, no token, cost or energy saving claim, and the limits of the agent's view said once.
 * docs/kiro-sessions/transcripts/ is raw output and is never scanned or edited.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// Prose a visitor or judge reads: README, docs (not transcripts), steering, agents, skill, the MCP server's own header.
const PROSE = [
  'README.md', 'docs/kiro-sessions/README.md', 'docs/kiro-sessions/LOG.md',
  ...readdirSync(join(ROOT, '.kiro', 'steering')).map((f) => `.kiro/steering/${f}`),
  ...readdirSync(join(ROOT, '.kiro', 'agents')).map((f) => `.kiro/agents/${f}`),
  '.kiro/skills/add-teletext-page/SKILL.md',
  'tools/mcp/teletext-screen.mjs',
];
// Specs: the older ones are scanned too. The authentic-display spec quotes the banned phrases in REQ-220 itself.
const SPECS = ['teletext-live', 'lost-broadcast', 'page-from-api'].flatMap((d) => ['requirements.md', 'design.md', 'tasks.md'].map((f) => `.kiro/specs/${d}/${f}`));

const hits = (files, re) => files.flatMap((f) => read(f).split('\n').map((line, i) => ({ f, i: i + 1, line })).filter((x) => re.test(x.line)).map((x) => `${x.f}:${x.i}: ${x.line.trim().slice(0, 100)}`));

describe('REQ-220: wording claims no more than the repository shows', () => {
  test('nothing is called the only such screen, the first of its kind, or the world\'s first', () => {
    const re = /\bonly such\b|\bof its kind\b|\bworld['\u2019]s first\b|\bthe only\b[^.\n]{0,40}\b(teletext|screen|board|dashboard)\b|\bfirst (ever )?(teletext|live teletext)\b|\bno one else\b|\bunique\b/i;
    assert.deepEqual(hits([...PROSE, ...SPECS], re), []);
  });

  test('the agent reads the rendered grid as text; nothing says it "sees" or "SEE"s the screen', () => {
    const re = /\bSEE the\b|\b(agent|model)\b[^.\n]{0,12}\b(can )?sees?\b[^.\n]{0,24}\b(screen|picture|grid|page)\b|\bsee the 40\b|\bsees exactly 24\b/;
    assert.deepEqual(hits([...PROSE, ...SPECS], re), []);
    assert.match(read('.kiro/agents/page-maker.json'), /You read the rendered 40x24 grid as text/);
    assert.match(read('tools/mcp/teletext-screen.mjs'), /read the rendered 40 x 24 grid as text/);
    assert.match(read('.kiro/specs/page-from-api/requirements.md'), /the agent reads the rendered 40 .{1,3} 24 grid as text/);
  });

  test('what the agent cannot read is said once, in the README where the MCP server is described', () => {
    const sentence = /cannot see anything that exists only in the browser: the CRT overlay, the bezel, font rendering, or anything clipped outside the grid/;
    const all = [...PROSE, ...SPECS, '.kiro/specs/authentic-display/design.md'];
    const found = all.filter((f) => sentence.test(read(f)));
    assert.deepEqual(found, ['README.md']);
    const readme = read('README.md');
    assert.ok(readme.indexOf('MCP server `teletext-screen`') < readme.search(sentence));
    assert.ok(readme.search(sentence) - readme.indexOf('MCP server `teletext-screen`') < 600, 'the sentence is in the MCP server paragraph');
  });

  test('no timing without conditions: no "<n> ms" or "<n> milliseconds" in README, docs or steering', () => {
    const re = /\b\d+([.,]\d+)?\s?(ms|milliseconds?)\b/i;
    assert.deepEqual(hits(PROSE.filter((f) => !f.startsWith('.kiro/agents') && f !== 'tools/mcp/teletext-screen.mjs'), re), []);
    assert.doesNotMatch(read('README.md'), /\b6\s?ms\b/);
  });

  test('no token, cost or energy saving claim anywhere in the prose or the older specs', () => {
    const re = /\btokens?\b[^.\n]{0,40}\b(sav\w*|fewer|less|cheap\w*|reduc\w*)\b|\b(sav\w*|fewer|less|cheap\w*|reduc\w*)\b[^.\n]{0,40}\btokens?\b|\b(cost|energy|power|money)[- ]?(sav\w*|efficien\w*)\b|\bcheaper\b|\bsaves? (tokens|energy|money|cost)\b|\benergy\b|\b\d+ rows? cost\b|\bcost less\b/i;
    assert.deepEqual(hits([...PROSE, ...SPECS], re), []);
  });
});

describe('REQ-219: the README starts with "Try it in 60 seconds"', () => {
  const readme = read('README.md');
  const start = readme.indexOf('## Try it in 60 seconds');
  const box = readme.slice(start, readme.indexOf('\n## ', start + 5));

  test('the box is near the top, before Facts, with three commands in one code block', () => {
    assert.ok(start > 0 && start < 3000, `offset ${start}`);
    assert.ok(start < readme.indexOf('## Facts'));
    const block = /```bash\n([\s\S]*?)```/.exec(box)[1].trim().split('\n');
    assert.equal(block.length, 3);
    assert.match(block[0], /^git clone https:\/\/github\.com\/SongT-50\/teletext-live && cd teletext-live$/);
    assert.equal(block[1], 'node tools/mcp/try.mjs 610 --fetch');
    assert.match(block[2], /^kiro-cli chat --v3 --agent page-maker --no-interactive --require-mcp-startup --trust-all-tools ".+"$/);
  });

  test('one sentence says 960 characters, the same grid a person sees, and that a test pins every cell of the offline picture', () => {
    assert.match(box, /The whole screen is 960 characters \(40 x 24\), so the agent reads the same grid a person sees, and a test pins every cell of the offline picture/);
    assert.equal(40 * 24, 960);
    assert.ok(existsSync(join(ROOT, 'test', 'try.test.js')));
    assert.match(box, /Node 21 or newer, no install and no Kiro, and with `--fetch` it needs the network/);
  });

  test('README, docs and steering name try.mjs, page 920 and data/build-status.json', () => {
    for (const s of ['tools/mcp/try.mjs', 'data/build-status.json', '| 920 |', 'build-status-view']) assert.ok(readme.includes(s), s);
    assert.match(readme, /state at the last commit/);
    assert.match(read('docs/kiro-sessions/README.md'), /node tools\/mcp\/try\.mjs 610/);
    for (const f of ['product.md', 'structure.md', 'tech.md']) assert.match(read(`.kiro/steering/${f}`), /build-status|920/, f);
    assert.match(read('.kiro/steering/structure.md'), /try\.mjs/);
    assert.match(read('.kiro/steering/structure.md'), /exceptions to "no generated artefacts"[^\n]*data\/build-status\.json/);
  });
});

describe('REQ-221: the Round 4 records are complete', () => {
  const req = read('.kiro/specs/authentic-display/requirements.md');
  const tasks = read('.kiro/specs/authentic-display/tasks.md');

  test('REQ-214 to REQ-221 and T-176 to T-185 exist; every task is ticked with a result; every requirement is cited', () => {
    assert.match(req, /^# Round 4 \(2026-12-03\): the board shows the agent's own work/m);
    for (let n = 214; n <= 221; n++) assert.match(req, new RegExp(`^\\*\\*REQ-${n}\\*\\*`, 'm'), `REQ-${n}`);
    const section = tasks.split('## Round 4 (2026-12-03)')[1].split('\n## ')[0];
    const lines = section.split('\n').filter((l) => /^- \[[ x]\] \*\*T-/.test(l));
    assert.equal(lines.length, 10);
    for (let n = 176; n <= 185; n++) assert.match(section, new RegExp(`^- \\[x\\] \\*\\*T-${n}\\*\\*`, 'm'), `T-${n}`);
    assert.equal((section.match(/^\s+Result 2026-12-03:/gm) || []).length, 10, 'each task states a result');
    const cited = new Set();
    for (const x of section.matchAll(/REQ-(\d+)(?: to REQ-(\d+))?/g)) {
      for (let n = Number(x[1]); n <= Number(x[2] ?? x[1]); n++) cited.add(n);
    }
    for (let n = 214; n <= 221; n++) assert.ok(cited.has(n), `REQ-${n} cited`);
    for (const n of cited) assert.ok(new RegExp(`^\\*\\*REQ-${n}\\*\\*`, 'm').test(req), `cited REQ-${n} exists`);
  });

  test('the design has a Round 4 section and the steering names the new test files', () => {
    assert.match(read('.kiro/specs/authentic-display/design.md'), /^# Round 4 \(2026-12-03\): the board shows the agent's own work/m);
    const s = read('.kiro/steering/structure.md');
    for (const f of ['build-status.test.js', 'try.test.js', 'wording.test.js', 'build-status-view.js', 'status.mjs', 'try.mjs', '920.json']) assert.ok(s.includes(f), f);
    assert.match(read('.kiro/steering/product.md'), /^\| 920\s+\|/m);
  });
});