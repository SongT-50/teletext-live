/**
 * Round 5 (2026-12-03): the Kiro Power and the spec audit.
 * REQ-223 layout and manifest, REQ-224 copies equal their sources, REQ-225 install is documented,
 * REQ-226 audit report, REQ-227 citation integrity over all four specs, REQ-228 LOG entry.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const POWER = ['powers', 'teletext-page-author'];
const SPECS = ['teletext-live', 'lost-broadcast', 'page-from-api', 'authentic-display'];

describe('REQ-223: the Power has the documented layout and manifest', () => {
  const m = JSON.parse(read(...POWER, 'plugin.json'));

  test('plugin.json has the required fields', () => {
    assert.equal(m.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
    assert.match(m.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(m.name, 'teletext-page-author');
    assert.match(m.version, /^\d+\.\d+\.\d+$/);
    assert.ok(m.description.length > 20);
    assert.ok(m.author && typeof m.author.name === 'string' && m.author.name.length > 0);
    assert.ok(Array.isArray(m.keywords) && m.keywords.length >= 3);
    assert.ok(m.keywords.every(k => typeof k === 'string' && k === k.toLowerCase()));
    assert.equal(m.license, 'MIT');
    assert.match(m.repository, /^https:\/\/github\.com\/SongT-50\/teletext-live$/);
  });

  test('skills, mcp.json, INSTRUCTIONS.md and the steering files exist', () => {
    for (const f of [['skills', 'add-teletext-page', 'SKILL.md'], ['mcp.json'], ['dev.kiro', 'INSTRUCTIONS.md'],
      ['dev.kiro', 'steering', 'product.md'], ['dev.kiro', 'steering', 'structure.md'], ['dev.kiro', 'steering', 'tech.md']]) {
      assert.ok(existsSync(join(ROOT, ...POWER, ...f)), f.join('/'));
    }
  });

  test('the skill front matter name equals its directory', () => {
    assert.match(read(...POWER, 'skills', 'add-teletext-page', 'SKILL.md'), /^---\nname: add-teletext-page\n/);
  });

  test('INSTRUCTIONS.md is short, points to the skill and says it works inside a clone', () => {
    const t = read(...POWER, 'dev.kiro', 'INSTRUCTIONS.md');
    assert.ok(t.length < 2500, `${t.length} characters`);
    assert.ok(t.includes('add-teletext-page'));
    assert.ok(t.includes('tools/mcp/teletext-screen.mjs'));
    assert.match(t, /clone/);
  });

  test('structure.md lists powers/ so the root rule stays true', () => {
    const s = read('.kiro', 'steering', 'structure.md');
    assert.match(s, /powers\/teletext-page-author/);
    assert.match(s, /`powers\/`/);
  });
});

describe('REQ-224: the Power does not fork the source of truth', () => {
  const pairs = [
    [[...POWER, 'skills', 'add-teletext-page', 'SKILL.md'], ['.kiro', 'skills', 'add-teletext-page', 'SKILL.md']],
    [[...POWER, 'dev.kiro', 'steering', 'product.md'], ['.kiro', 'steering', 'product.md']],
    [[...POWER, 'dev.kiro', 'steering', 'structure.md'], ['.kiro', 'steering', 'structure.md']],
    [[...POWER, 'dev.kiro', 'steering', 'tech.md'], ['.kiro', 'steering', 'tech.md']],
  ];
  for (const [copy, source] of pairs) {
    test(`${copy.join('/')} equals ${source.join('/')}`, () => {
      assert.equal(readFileSync(join(ROOT, ...copy)).equals(readFileSync(join(ROOT, ...source))), true,
        `${copy.join('/')} differs from ${source.join('/')}: copy it again`);
    });
  }

  test('mcp.json repeats the command and args of the workspace registration, with no secrets', () => {
    const power = JSON.parse(read(...POWER, 'mcp.json')).mcpServers['teletext-screen'];
    const ws = JSON.parse(read('.kiro', 'settings', 'mcp.json')).mcpServers['teletext-screen'];
    assert.equal(power.type, 'stdio');
    assert.equal(power.command, ws.command);
    assert.deepEqual(power.args, ws.args);
    assert.equal(power.env, undefined);
    assert.ok(!/key|token|secret|password/i.test(read(...POWER, 'mcp.json').replace('teletext-screen', '')));
  });

  test('no other file of the Power carries rules', () => {
    const t = read(...POWER, 'dev.kiro', 'INSTRUCTIONS.md');
    assert.ok(!/40 columns|exactly 24 rows|eight colours/i.test(t), 'rules belong in the skill and the steering');
  });
});

describe('REQ-225: the install command is documented and its result recorded', () => {
  test('README has the section with the documented command', () => {
    const r = read('README.md');
    assert.match(r, /^## Use it in your own Kiro$/m);
    assert.match(r, /kiro-cli powers install \S*powers[\\/]teletext-page-author/);
    assert.match(r, /kiro-cli powers uninstall teletext-page-author/);
  });

  test('LOG.md records the real install output or the manual step', () => {
    const log = read('docs', 'kiro-sessions', 'LOG.md');
    assert.match(log, /kiro-cli powers install/);
    assert.match(log, /Manual step left:/);
  });
});

describe('REQ-226 and REQ-228: the audit report and the LOG entry say what ran', () => {
  const rep = read('docs', 'kiro-sessions', 'AUDIT-2026-12-03.md');

  test('one section per spec with checks, findings and fixes', () => {
    for (const s of SPECS) assert.ok(rep.includes(`## ${s}`), s);
    assert.equal((rep.match(/^\*\*Checked:\*\*/gm) || []).length, 4);
    assert.equal((rep.match(/^\*\*Findings:\*\*/gm) || []).length, 4);
    assert.equal((rep.match(/^\*\*Fixed:\*\*/gm) || []).length, 4);
  });

  test('it states whether the audits ran in parallel or one after another', () => {
    assert.match(rep, /^\*\*Execution:\*\* /m);
    assert.match(rep, /one after another|in parallel/);
  });

  test('README does not claim parallel sub-agents ran', () => {
    const r = read('README.md');
    assert.ok(!/ran (the )?(four )?(audits? )?(as )?(parallel )?sub-?agents/i.test(r));
  });

  test('LOG.md has the Round 5 entry in the five-line form', () => {
    const log = read('docs', 'kiro-sessions', 'LOG.md');
    const i = log.lastIndexOf('- Date: 2026-12-03\n- Prompt: Package');
    assert.ok(i >= 0, 'Round 5 entry');
    const e = log.slice(i).split('\n');
    assert.deepEqual(e.slice(0, 5).map(l => l.split(':')[0]), ['- Date', '- Prompt', '- API', '- Files', '- Tests']);
    assert.match(log.slice(i), /sub-?agent/i);
  });
});

describe('REQ-227: every requirement leads to a task and every task cites real requirements', () => {
  const noFences = s => s.replace(/```[\s\S]*?```/g, '');
  const expand = text => {
    const ids = new Set();
    for (const m of text.matchAll(/REQ-(\d+)\s*(?:to|-|\u2013|\u2014)\s*(?:REQ-)?(\d+)/g)) {
      const a = Number(m[1]), b = Number(m[2]);
      if (b >= a && b - a < 200) for (let i = a; i <= b; i++) ids.add(i);
    }
    for (const m of text.matchAll(/REQ-(\d+)/g)) ids.add(Number(m[1]));
    return ids;
  };
  const defined = new Set();
  const cited = new Set();
  const problems = [];
  for (const s of SPECS) {
    for (const m of noFences(read('.kiro', 'specs', s, 'requirements.md')).matchAll(/^\*\*REQ-(\d+)\*\*/gm)) defined.add(Number(m[1]));
  }
  const taskLines = [];
  for (const s of SPECS) {
    for (const line of noFences(read('.kiro', 'specs', s, 'tasks.md')).split('\n')) {
      const m = line.match(/^- \[[ x]\] \*\*T-(\d+)\*\*/);
      if (m) taskLines.push({ spec: s, t: Number(m[1]), ids: expand(line) });
    }
  }
  for (const t of taskLines) for (const n of t.ids) cited.add(n);

  test('every REQ id is cited by at least one task', () => {
    const uncited = [...defined].filter(n => !cited.has(n)).sort((a, b) => a - b);
    assert.deepEqual(uncited, [], `uncited: ${uncited.map(n => 'REQ-' + String(n).padStart(3, '0')).join(', ')}`);
  });

  test('every task cites at least one REQ id on its first line', () => {
    const none = taskLines.filter(t => t.ids.size === 0).map(t => `${t.spec} T-${t.t}`);
    assert.deepEqual(none, []);
  });

  test('no task cites an undefined REQ id', () => {
    for (const t of taskLines) {
      const bad = [...t.ids].filter(n => !defined.has(n));
      if (bad.length) problems.push(`${t.spec} T-${t.t}: ${bad.map(n => 'REQ-' + n).join(', ')}`);
    }
    assert.deepEqual(problems, []);
  });

  test('T-18, T-29 and T-30 of the first spec cite ids, not words', () => {
    const text = read('.kiro', 'specs', 'teletext-live', 'tasks.md');
    const line = n => text.split('\n').find(l => l.startsWith(`- [x] **T-${n}**`));
    assert.match(line(18), /REQ-032/);
    assert.match(line(29), /REQ-040 to REQ-046/);
    assert.ok(!/design test strategy|all REQ\b/.test(text));
  });
});
