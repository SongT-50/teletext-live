/**
 * Consistency round (2026-12-03): the records must match the repo.
 * REQ-182 line endings, REQ-183 task boxes, REQ-184 counts, REQ-187 remote keys,
 * REQ-188 hook claim, REQ-189 steering and IDE hooks, REQ-191 data sources.
 * (REQ-185, REQ-186 and REQ-190 are checked in round2.test.js and
 * pages-from-api.test.js, next to the code and the log they concern.)
 * No network. The count-facts test runs the whole suite once more in a child process.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8', windowsHide: true });
// Files that .gitattributes marks -text or binary are records kept byte for byte (REQ-182 amendment, REQ-198).
const exemptFiles = (files) => {
  const r = spawnSync('git', ['check-attr', '-z', '--stdin', 'text'], { cwd: ROOT, encoding: 'utf8', input: files.join('\0') + '\0', windowsHide: true });
  const parts = (r.stdout || '').split('\0');
  const out = new Set();
  for (let i = 0; i + 2 < parts.length; i += 3) if (parts[i + 2] === 'unset') out.add(parts[i]);
  return out;
};
const inGitRepo = () => { const r = git('rev-parse', '--is-inside-work-tree'); return r.status === 0 && r.stdout.trim() === 'true'; };

// ── REQ-182 ─────────────────────────────────────────────────────────────────

describe('REQ-182: LF line endings everywhere', () => {
  test('.gitattributes forces LF for text and marks fonts and images binary', () => {
    const t = read('.gitattributes');
    const lines = t.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
    assert.ok(lines.includes('* text=auto eol=lf'));
    for (const ext of ['woff2', 'woff', 'otf', 'ttf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico']) {
      assert.ok(lines.includes(`*.${ext} binary`), `*.${ext} binary`);
    }
  });

  test('the index and the working tree agree: no text file is CRLF or mixed', { skip: !inGitRepo() && 'not a git checkout' }, () => {
    const r = git('ls-files', '--eol');
    assert.equal(r.status, 0);
    const lines = r.stdout.split(/\r?\n/).filter(Boolean);
    const exempt = exemptFiles(lines.map(l => l.split('\t')[1]));
    const bad = lines.filter(l => /\bi\/(crlf|mixed)\b|\bw\/(crlf|mixed)\b/.test(l) && !exempt.has(l.split('\t')[1]));
    assert.deepEqual(bad, []);
  });

  test('no tracked text file contains a carriage return', { skip: !inGitRepo() && 'not a git checkout' }, () => {
    const r = git('ls-files', '--eol');
    const files = r.stdout.split(/\r?\n/).filter(l => l && !/\bi\/-text\b|\bi\/none\b/.test(l)).map(l => l.split('\t')[1]);
    assert.ok(files.length > 50, 'the listing is read');
    const exempt = exemptFiles(files.filter(Boolean));
    const withCr = files.filter(f => f && !exempt.has(f) && existsSync(join(ROOT, f)) && readFileSync(join(ROOT, f), 'utf8').includes('\r'));
    assert.deepEqual(withCr, []);
  });
});

// ── REQ-183 ─────────────────────────────────────────────────────────────────

describe('REQ-183: task boxes match the repo', () => {
  const tasks = read('.kiro', 'specs', 'page-from-api', 'tasks.md').replace(/```[\s\S]*?```/g, '');

  test('every task of page-from-api is ticked, and T-121 to T-125 each carry a dated result', () => {
    const boxes = [...tasks.matchAll(/^- \[([ x])\] \*\*T-(\d+)\*\*/gm)];
    assert.equal(boxes.length, 48);
    assert.deepEqual(boxes.filter(m => m[1] !== 'x').map(m => m[2]), []);
    for (const id of [121, 122, 123, 124, 125]) {
      const block = tasks.split(`**T-${id}**`)[1].split(/\n- \[/)[0];
      assert.match(block, /Result 2026-12-03/, `T-${id}`);
    }
  });

  test('the files and pages named by T-121 to T-124 exist', () => {
    for (const f of ['sources/daejeon.js', 'pages/610.json', 'test/fixtures/daejeon.json']) assert.ok(existsSync(join(ROOT, f)), f);
    const idx = JSON.parse(read('pages', '100.json'));
    assert.ok(idx.kiosk.includes(610));
    assert.ok(idx.rows.slice(idx.listRows[0], idx.listRows[1] + 1).some(r => /\b610 Daejeon today/.test(r.cells)));
    assert.match(read('README.md'), /^\| 610 \| Daejeon today/m);
    assert.match(read('.kiro', 'steering', 'structure.md'), /610\.json/);
  });

  test('the per-page entries section no longer says that no page was added', () => {
    assert.ok(!/No data page has been added yet/.test(tasks));
  });
});

// ── REQ-184 ─────────────────────────────────────────────────────────────────

describe('REQ-184: the README numbers equal tools/count-facts.mjs', () => {
  const readme = read('README.md');
  const nested = !!process.env.TTL_COUNT_FACTS;

  test('the script prints the facts as JSON (without running the tests)', () => {
    const r = spawnSync(process.execPath, ['tools/count-facts.mjs', '--no-tests'], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    const f = JSON.parse(r.stdout);
    for (const k of ['specs', 'specDetail', 'requirements', 'tasks', 'tests', 'pages', 'indexSlots', 'ideHooks', 'cliAgentHooks', 'agents', 'mcpTools', 'skills', 'firings', 'commits']) {
      assert.ok(k in f, k);
    }
    assert.equal(f.tests, null);
    assert.equal(f.specs, 4);
    assert.equal(f.pages, readdirSync(join(ROOT, 'pages')).filter(n => n.endsWith('.json')).length);
    assert.equal(f.mcpTools, 4);
    const fi = f.firings;
    assert.equal(fi.sessionStarts + fi.writeChecks + fi.writeSkipped + fi.stopRuns + fi.other, fi.total, 'the classes add up');
    assert.ok(fi.failingChecks <= fi.total);
    assert.ok(f.tasks.ticked <= f.tasks.total);
  });

  test('the Facts table in the README equals the script output, tests included', { skip: nested && 'inside the child run of count-facts' }, () => {
    const r = spawnSync(process.execPath, ['tools/count-facts.mjs'], { cwd: ROOT, encoding: 'utf8', timeout: 600_000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    assert.equal(r.status, 0, r.stderr);
    const f = JSON.parse(r.stdout);
    const section = readme.split(/^## /m).find(s => s.startsWith('Facts')) ?? '';
    const rows = new Map([...section.matchAll(/^\| (.+?) \| (\d+) \|$/gm)].map(m => [m[1], Number(m[2])]));
    const expected = new Map([
      ['Specs', f.specs],
      ['Requirements defined', f.requirements],
      ['Tasks defined', f.tasks.total],
      ['Tasks ticked', f.tasks.ticked],
      ['Tests (full `node --test` run)', f.tests.total],
      ['Pages', f.pages],
      ['Index slots used', f.indexSlots.used],
      ['Index slots in total', f.indexSlots.total],
      ['Kiro IDE hooks (registered, enabled)', f.ideHooks],
      ['Kiro CLI agent hooks', f.cliAgentHooks],
      ['Agents', f.agents],
      ['MCP tools', f.mcpTools],
      ['Skills', f.skills],
    ]);
    assert.deepEqual([...rows.keys()], [...expected.keys()], 'the table has exactly these rows, in this order');
    for (const [k, v] of expected) assert.equal(rows.get(k), v, k);
    assert.equal(f.tests.fail, 0);
    assert.equal(f.tests.total, f.tests.pass + f.tests.skipped, 'the child run: every test passed or was skipped');
  });

  test('numbers stated in README prose agree with the files', () => {
    const r = spawnSync(process.execPath, ['tools/count-facts.mjs', '--no-tests'], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
    const f = JSON.parse(r.stdout);
    const d = f.specDetail;
    const head = readme.split('\n').slice(0, 12).join('\n');
    assert.match(head, new RegExp(`\\b${d['teletext-live'].requirements} in \`\\.kiro/specs/teletext-live\``));
    assert.match(head, new RegExp(`${d['lost-broadcast'].requirements} in \`\\.kiro/specs/lost-broadcast\``));
    assert.match(head, new RegExp(`${d['page-from-api'].requirements} more in \`\\.kiro/specs/page-from-api\``));
    assert.match(head, new RegExp(`${d['authentic-display'].requirements} in \`\\.kiro/specs/authentic-display\``));
    assert.match(head, new RegExp(`${f.requirements} in total`));
    assert.match(readme, new RegExp(`${f.indexSlots.total} slots, ${f.indexSlots.used} used`));
    // the kiosk sentence lists the real rotation
    const idx = JSON.parse(read('pages', '100.json'));
    assert.match(readme, new RegExp(`\\(${idx.kiosk.join(', ')};`));
    // every page file has a row in the page table
    for (const n of readdirSync(join(ROOT, 'pages')).filter(x => x.endsWith('.json')).map(x => x.slice(0, 3))) {
      assert.match(readme, new RegExp(`^\\| ${n} \\|`, 'm'), `page ${n} has a row in the README table`);
    }
    assert.ok(!/No page has been added with it yet/.test(readme));
    // the count lines of the specs
    for (const [name, v] of Object.entries(d)) {
      const req = read('.kiro', 'specs', name, 'requirements.md').split('\n').slice(0, 8).join('\n');
      assert.match(req, new RegExp(`defines ${v.requirements} requirements`), `${name} requirements count line`);
      if (name === 'page-from-api' || name === 'authentic-display') {
        assert.match(req, new RegExp(`so ${f.requirements} requirements are defined`), `${name} total`);
      }
    }
  });
});

// ── REQ-187 ─────────────────────────────────────────────────────────────────

describe('REQ-187: the remote keys are comfortable on wide screens', () => {
  const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const px = (block, prop = 'min-height') => Number(new RegExp(`${prop}:\\s*(\\d+)px`).exec(block)?.[1]);
  const wide = /@media \(min-width: 1201px\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';

  test('above 1200 px the digit, button and fastext keys are 56 px high', () => {
    assert.ok(wide, 'a min-width: 1201px block exists');
    const rule = sel => new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(wide)?.[1] ?? '';
    assert.equal(px(rule('.tt-btn')), 56);
    assert.equal(px(rule('.tt-fastext-key')), 56);
  });

  test('below that no key is under 44 px', () => {
    const base = sel => new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';
    assert.ok(px(base('.tt-btn')) >= 44);
    assert.ok(px(base('.tt-fastext-key')) >= 44);
    for (const m of css.matchAll(/min-height:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 44 || /vh|%/.test(m[0]), m[0]);
  });

  test('the remote column and the picture width formula are unchanged, so the picture still fills the height', () => {
    assert.match(css, /--tt-remote-w:\s*240px/);
    assert.match(css, /#tt-controls\s*\{[^}]*width:\s*240px/);
    assert.match(css, /--tt-pw:\s*min\(calc\(\(100dvh - var\(--tt-credit-h\) - 2 \* var\(--tt-gap\) - 2 \* var\(--tt-bezel\)\) \* 4 \/ 3\)/);
    assert.ok(!/--tt-remote-w/.test(wide) && !/#tt-controls\s*\{[^}]*width/.test(wide), 'the wide block does not change the remote width');
    // 56 px keys in a 240 px remote: three keys and two gaps fit in the padded column
    assert.ok(3 * 56 + 2 * 8 <= 240 - 2 * 12);
  });
});

// ── REQ-188 ─────────────────────────────────────────────────────────────────

describe('REQ-188: the hook claim says exactly what the hook sees', () => {
  const must = [
    [/only for files the agent writes with its write tools|only for files written with the write tool|only files written with the agent's write tools/i, 'the PostToolUse scope'],
    [/shell command/i, 'files made through shell commands'],
    [/600\.json/, 'the pages/600.json example'],
    [/safety net/i, 'the Stop hook as safety net'],
  ];
  for (const f of ['README.md', 'docs/kiro-sessions/README.md']) {
    test(`${f} states the scope, the example and the safety net`, () => {
      const t = read(...f.split('/'));
      for (const [re, what] of must) assert.match(t, re, `${f}: ${what}`);
      assert.match(t, /no line (in|for it)|leaves no line|has no line/i, `${f}: no FIRINGS.log line`);
    });
  }

  test('the hook scripts, both agents and the steering say the same', () => {
    assert.match(read('tools', 'hooks', 'stop.mjs'), /safety net/);
    assert.match(read('tools', 'hooks', 'post-write.mjs'), /shell command/);
    for (const a of ['teletext-dev', 'page-maker']) {
      const hooks = JSON.parse(read('.kiro', 'agents', `${a}.json`)).hooks;
      assert.match(hooks.find(h => h.name === 'check-after-write').description, /shell commands are not seen/);
      assert.match(hooks.find(h => h.name === 'turn-summary').description, /Safety net/);
    }
    assert.match(read('.kiro', 'steering', 'tech.md'), /files created through shell commands are not seen/i);
    assert.match(read('.kiro', 'steering', 'structure.md'), /not seen and has no line/);
  });

  test('FIRINGS.log really has no pre-write line for pages/600.json (the claim is evidence-based)', () => {
    const log = read('.kiro', 'hooks', 'FIRINGS.log');
    assert.ok(!/check-after-write \| PostToolUse \S+ pages\/600\.json/.test(log));
    assert.match(log, /check-after-write \| PostToolUse \S+ pages\/610\.json/);
  });
});

// ── REQ-189 ─────────────────────────────────────────────────────────────────

describe('IDE record (2026-12-03): docs, images and claims agree', () => {
  const doc = read('docs', 'kiro-sessions', 'IDE.md');
  const png = [0x89, 0x50, 0x4e, 0x47];

  test('IDE.md embeds both images, which exist as PNG files, and the excerpt', () => {
    for (const f of ['ide-hook-fired.png', 'ide-hooks-mcp-steering.png']) {
      assert.ok(doc.includes(`](img/${f})`), f);
      const b = readFileSync(join(ROOT, 'docs', 'kiro-sessions', 'img', f));
      assert.deepEqual([...b.subarray(0, 4)], png, `${f} is a PNG`);
    }
    assert.ok(doc.includes('3 tool calls') && doc.includes('1 hook triggered') && doc.includes('All 14 page file(s) are valid.'));
    assert.ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(doc), 'no email address in IDE.md');
  });

  test('one IDE firing: validate-pages only; the other two are said to be unfired', () => {
    assert.match(doc, /`validate-pages` fired once in the IDE/);
    assert.match(doc, /Neither has been fired in the IDE/);
    const hook = n => JSON.parse(read('.kiro', 'hooks', `${n}.json`)).hooks[0].description;
    assert.match(hook('validate-pages'), /Fired once/);
    assert.match(hook('run-tests-on-engine-save'), /Not yet fired in the IDE/);
    assert.match(hook('spec-sync-on-task-change'), /Not yet fired in the IDE/);
    const readme = read('README.md');
    assert.ok(readme.includes('fired once in the IDE on 2026-12-03') && readme.includes('CLI vs IDE: what I used each for'));
    for (const f of [readme, read('.kiro', 'steering', 'tech.md'), read('.kiro', 'steering', 'structure.md'), read('docs', 'kiro-sessions', 'README.md')]) {
      assert.ok(!/recorded separately|never (been )?fired|never enabled/.test(f), 'no stale IDE claim');
    }
  });
});
describe('REQ-189: steering and the IDE hook prompts are current', () => {
  const product = read('.kiro', 'steering', 'product.md');
  const structure = read('.kiro', 'steering', 'structure.md');
  const tech = read('.kiro', 'steering', 'tech.md');

  test('product.md lists every page file and describes kiosk, snapshots and new pages', () => {
    for (const n of readdirSync(join(ROOT, 'pages')).filter(x => x.endsWith('.json')).map(x => x.slice(0, 3))) {
      assert.match(product, new RegExp(`^\\| ${n}\\s+\\|`, 'm'), `page ${n}`);
    }
    for (const s of ['?kiosk=1', 'snapshot', 'page-maker', 'Data sources and licences', 'count-facts']) assert.ok(product.includes(s), s);
  });

  test('structure.md lists the new files and the line-ending, counts and hook rules', () => {
    for (const s of ['.gitattributes', 'count-facts.mjs', 'consistency.test.js', 'validate-pages, run-tests-on-engine-save, spec-sync-on-task-change', 'Line endings.', 'Counts come from one script', 'What the hooks see']) {
      assert.ok(structure.includes(s), s);
    }
  });

  test('tech.md covers the 600-799 numbering, air quality endpoints, LF, counts and hooks', () => {
    for (const s of ['600 to 799', 'air-quality-api.open-meteo.com', 'text files LF'.replace('text files ', ''), 'count-facts', 'PostToolUse', 'Data sources and licences', 'page-maker']) assert.ok(tech.includes(s), s);
  });

  const ide = name => JSON.parse(read('.kiro', 'hooks', `${name}.json`)).hooks[0];

  test('the IDE hooks parse, their matchers match the right paths, and they are LF JSON', () => {
    const v = ide('validate-pages'), t = ide('run-tests-on-engine-save'), s = ide('spec-sync-on-task-change');
    assert.ok(new RegExp(v.matcher).test('pages/610.json'));
    assert.ok(!new RegExp(v.matcher).test('pages/610.txt'));
    assert.ok(new RegExp(t.matcher).test('engine/kiosk-log-view.js') && new RegExp(t.matcher).test('test\\round2.test.js'));
    assert.ok(new RegExp(s.matcher).test('.kiro/specs/page-from-api/tasks.md'));
    for (const h of [v, t, s]) assert.equal(h.trigger, 'PostFileSave');
  });

  test('all three matchers accept Windows and POSIX, absolute and relative paths, and stay enabled', () => {
    const cases = {
      'validate-pages': {
        yes: ['pages/101.json', 'pages\\101.json', 'c:\\Users\\x\\teletext-live\\pages\\101.json', '/home/x/teletext-live/pages/101.json', 'C:/x/teletext-live/pages/610.json'],
        no: ['pages/101.txt', 'pages/10.json', 'mypages/101.json', 'pages\\sub\\101.json.bak'],
      },
      'run-tests-on-engine-save': {
        yes: ['engine/main.js', 'test\\round2.test.js', 'c:\\Users\\x\\teletext-live\\sources\\iss.js', '/home/x/teletext-live/engine/mosaic.js'],
        no: ['engine/main.css', 'tools/x.js', 'myengine/main.js'],
      },
      'spec-sync-on-task-change': {
        yes: ['.kiro/specs/page-from-api/tasks.md', '.kiro\\specs\\page-from-api\\tasks.md', 'c:\\Users\\x\\teletext-live\\.kiro\\specs\\lost-broadcast\\tasks.md', '/home/x/teletext-live/.kiro/specs/a/tasks.md'],
        no: ['.kiro/specs/a/design.md', '.kiro/specs/tasks.md'],
      },
    };
    for (const [name, c] of Object.entries(cases)) {
      const h = ide(name), re = new RegExp(h.matcher);
      assert.equal(h.enabled, true, `${name} stays enabled`);
      for (const p of c.yes) assert.ok(re.test(p), `${name} matches ${p}`);
      for (const p of c.no) assert.ok(!re.test(p), `${name} ignores ${p}`);
    }
  });

  test('validate-pages runs the real validator and knows 600-799, 910 and the index rules', () => {
    const p = ide('validate-pages').action.prompt;
    for (const s of ['node tools/validate-pages.mjs', '600-799', '910', 'listRows', 'kiosk', 'fragment']) assert.ok(p.includes(s), s);
  });

  test('run-tests-on-engine-save uses the one test command and the real adapter import rule', () => {
    const p = ide('run-tests-on-engine-save').action.prompt;
    assert.ok(p.includes('node --test "test/*.test.js" test/grid-invariant.js'));
    assert.ok(p.includes('../engine/mosaic.js'));
    assert.ok(!/sources\/ and pages\/ never import from engine\//.test(p), 'the old, wrong rule is gone');
  });

  test('spec-sync-on-task-change checks count lines and candidates to tick', () => {
    const p = ide('spec-sync-on-task-change').action.prompt;
    for (const s of ['page-from-api', 'count-facts', 'candidates to tick', 'Result']) assert.ok(p.includes(s) || s === 'Result', s);
    assert.match(p, /result and date/);
  });
});

// ── REQ-191 ─────────────────────────────────────────────────────────────────

describe('REQ-191: data sources and licences', () => {
  const readme = read('README.md');
  const section = readme.split(/^## /m).find(s => s.startsWith('Data sources and licences')) ?? '';

  test('the section exists and names every provider, its API URL and its terms', () => {
    assert.ok(section, 'section exists');
    for (const s of ['Open-Meteo', 'USGS', 'Frankfurter', 'Where The ISS At', 'CC BY 4.0', 'include a link to Open-Meteo', 'non-commercial']) assert.ok(section.includes(s), s);
    for (const u of [
      'https://api.open-meteo.com/v1/forecast',
      'https://air-quality-api.open-meteo.com/v1/air-quality',
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson',
      'https://api.frankfurter.dev/v1/latest',
      'https://api.wheretheiss.at/v1/satellites/25544',
    ]) assert.ok(section.includes(u), u);
    assert.ok(section.includes('https://open-meteo.com/en/licence'));
    assert.match(section, /2026-12-03/);
  });

  test('a provider whose terms were not read is marked "not verified", not given a guessed licence', () => {
    const usgs = section.split('\n').find(l => l.includes('USGS Earthquake')) ?? '';
    const iss = section.split('\n').find(l => l.includes('Where The ISS At')) ?? '';
    // USGS was read in consistency round 2 (REQ-255): the public-domain claim is allowed only with the quoted rule and its URL.
    assert.match(usgs, /"USGS-authored or produced data and information are considered to be in the U\.S\. Public Domain\."/);
    assert.ok(usgs.includes('https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits'));
    assert.match(iss, /not verified/i);
    assert.ok(!/public domain|CC0|CC BY/i.test(iss), 'no unchecked licence claim');
  });

  test('every host an adapter calls appears in the section', () => {
    const hosts = new Set();
    for (const n of readdirSync(join(ROOT, 'sources')).filter(x => x.endsWith('.js'))) {
      for (const m of read('sources', n).matchAll(/https:\/\/([a-z0-9.-]+)\//g)) hosts.add(m[1]);
    }
    assert.ok(hosts.size >= 5, [...hosts].join(','));
    for (const h of hosts) assert.ok(section.includes(h), `README names ${h}`);
  });
});

// ---- REQ-241: no user folder in the docs -----------------------------------

describe('REQ-241: docs carry no drive-letter user path', () => {
  const textFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return textFiles(p);
    return /\.(md|log|jsonl|json|txt)$/i.test(d.name) ? [p] : [];
  });
  const USER_PATH = /[A-Za-z]:[\\/]+(?:Users|Documents and Settings)[\\/]/i;

  test('the scanner finds a user path in both slash styles and ignores relative paths', () => {
    assert.ok(USER_PATH.test('install C:\\Users\\someone\\x'));
    assert.ok(USER_PATH.test('install d:/users/someone/x'));
    assert.ok(!USER_PATH.test('kiro-cli powers install powers/teletext-page-author'));
  });

  test('no text file under docs/ contains one', () => {
    const files = textFiles(join(ROOT, 'docs'));
    assert.ok(files.length > 10, 'the scan covers the docs tree');
    const hits = files.filter((f) => USER_PATH.test(readFileSync(f, 'utf8')));
    assert.deepEqual(hits.map((f) => f.slice(ROOT.length + 1)), []);
  });

  test('the Power entry of LOG.md uses the relative install command', () => {
    assert.match(read('docs', 'kiro-sessions', 'LOG.md'), /kiro-cli powers install powers\/teletext-page-author/);
  });
});
