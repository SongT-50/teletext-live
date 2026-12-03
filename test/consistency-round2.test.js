/**
 * Consistency round 2 (2026-12-03), REQ-252 to REQ-257: record and wording problems from a fifth outside review.
 * No network. Nothing here writes into the repository: the workflow guard runs in a scratch git repository.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { formatLocalTime } from '../engine/local-time.js';
import { buildStatusBindings, STRIP_COL } from '../engine/build-status-view.js';
import { nextStatus } from '../tools/hooks/status.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const exists = (...p) => existsSync(join(ROOT, ...p));

// ── REQ-252 ────────────────────────────────────────────────────────────────

describe('REQ-252: the session log says who built what, and on which day', () => {
  const LOG = read('docs', 'kiro-sessions', 'LOG.md');
  const dates = [...LOG.matchAll(/^- Date: (\d{4}-\d\d-\d\d)\s*$/gm)].map((m) => m[1]);
  const entries = LOG.split(/^(?=- Date: )/m).filter((e) => e.startsWith('- Date: '));

  test('every entry has a date', () => {
    assert.ok(dates.length >= 6);
    assert.equal(dates.length, entries.length);
  });

  test('no entry is dated after the newest commit', () => {
    const git = spawnSync('git', ['log', '-1', '--format=%cd', '--date=short'], { cwd: ROOT, encoding: 'utf8' });
    const newest = (git.stdout || '').trim();
    if (git.status !== 0 || !/^\d{4}-\d\d-\d\d$/.test(newest)) return; // a source archive: no history to compare with
    for (const d of dates) assert.ok(d <= newest, `LOG entry dated ${d} is after the newest commit (${newest})`);
  });

  test('no entry is dated after the newest date in the transcripts index', () => {
    const index = read('docs', 'kiro-sessions', 'transcripts', 'README.md');
    const found = [...index.matchAll(/^\|\s*\d+[a-z]?\s*\|\s*(\d{4}-\d\d-\d\d)\s*\|/gm)].map((m) => m[1]).sort();
    assert.ok(found.length >= 20, 'the index has a dated row per session');
    const newest = found[found.length - 1];
    for (const d of dates) assert.ok(d <= newest, `LOG entry dated ${d} is after the newest session in the transcripts index (${newest})`);
  });

  test('2026-12-04 appears in the records only as the submission deadline', () => {
    const files = ['README.md', join('docs', 'kiro-sessions', 'LOG.md'), join('docs', 'kiro-sessions', 'README.md'), join('docs', 'TRIAL.md'),
      ...['teletext-live', 'lost-broadcast', 'page-from-api', 'authentic-display'].flatMap((s) => ['requirements.md', 'design.md', 'tasks.md'].map((f) => join('.kiro', 'specs', s, f)))];
    for (const f of files) {
      read(...f.split(/[\\/]/)).split('\n').forEach((line, i) => {
        if (!line.includes('2026-12-04')) return;
        assert.match(line, /deadline|14:00 PT/i, `${f}:${i + 1} says 2026-12-04 and it is not the deadline`);
      });
    }
  });

  test('the pages 620 and 621 entry names the agent, the session and why page-maker was not used', () => {
    const e = entries.find((x) => x.includes('Put the auction prices of my market on it'));
    assert.ok(e, 'entry found');
    assert.doesNotMatch(e, /built by hand/i);
    assert.match(e, /`?teletext-dev`? agent/);
    assert.match(e, /session 22/);
    assert.match(e, /prompt written by a person/);
    assert.match(e, /`?page-maker`? agent was not used/);
    assert.match(e, /did not yet cover a keyed source/);
  });

  test('the first amendment entry (session 23) names the agent too, and no entry says built by hand', () => {
    const e = entries.find((x) => x.includes('The first real CI run of the auction fetch worked'));
    assert.ok(e, 'entry found');
    assert.match(e, /`?teletext-dev`? agent/);
    assert.match(e, /session 23/);
    assert.doesNotMatch(LOG, /built by hand/i);
  });

  test('docs/kiro-sessions/README.md does not say the auction pages were built by hand', () => {
    const r = read('docs', 'kiro-sessions', 'README.md');
    assert.doesNotMatch(r, /built by hand in Rules round 3/);
    assert.match(r, /pages 620 and 621\)[^\n]*`teletext-dev` agent/);
  });
});

// ── REQ-253 ────────────────────────────────────────────────────────────────

describe('REQ-253: page 920 cannot be read as contradicting itself', () => {
  const T0 = '2026-12-03T09:14:07.000Z';
  const okV = { ok: true, summary: 'all 16 page files valid' };
  const okT = { ok: true, total: 520, pass: 520, fail: 0 };
  const badT = { ok: false, total: 520, pass: 518, fail: 2 };
  const stop = (v, t) => ({ hook: 'turn-summary', event: 'Stop', skipped: false, validator: v, tests: t });
  const at = (m) => new Date(Date.parse(T0) + m * 60000).toISOString();

  test('green now after two failures earlier: the state says ALL GREEN and the session line says "failed earlier"', () => {
    let s = nextStatus(null, stop(okV, badT), { at: at(0), sessionId: 's' });
    s = nextStatus(s, stop(okV, badT), { at: at(1), sessionId: 's' });
    s = nextStatus(s, stop(okV, okT), { at: at(2), sessionId: 's' });
    const b = buildStatusBindings({ status: s }, Date.parse(at(3)), { tzOffsetMin: 0 });
    assert.match(b.state, /ALL GREEN 520\/520/);
    assert.equal(s.session.checks, 6);
    assert.equal(s.session.failing, 2);
    assert.equal(b.session.trimEnd(), ' Session: 6 checks, 2 failed earlier');
    assert.doesNotMatch(b.session, /failing/);
    assert.ok(b.session.length <= 40);
  });

  test('page 920 row 19 reads "Last 24 checks" and the 24 blocks end at column 39', () => {
    const p = JSON.parse(read('pages', '920.json'));
    const row = p.rows[19].cells;
    assert.equal(row.length, 40);
    assert.equal(row.slice(0, STRIP_COL).trim(), 'Last 24 checks');
    assert.equal(STRIP_COL, 16);
    assert.equal(row.slice(STRIP_COL).trim(), '', 'room for the 24 blocks and nothing else');
    assert.equal(STRIP_COL + 24, 40);
  });

  test('the design table and the requirement say the same', () => {
    const d = read('.kiro', 'specs', 'authentic-display', 'design.md');
    assert.match(d, /\| 10 \| `Session: <n> checks, <m> failed earlier`/);
    assert.match(d, /\| 19 \| `Last 24 checks <24 blocks>`/);
  });
});

// ── REQ-254 ────────────────────────────────────────────────────────────────

describe('REQ-254: render_page formats the fetch row with the formatter the site uses', () => {
  const SERVER = join(ROOT, 'tools', 'mcp', 'teletext-screen.mjs');

  function renderRow(args) {
    const lines = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'render_page', arguments: args } },
    ].map((m) => JSON.stringify(m)).join('\n') + '\n';
    const r = spawnSync(process.execPath, [SERVER], { input: lines, encoding: 'utf8', timeout: 20000 });
    const reply = r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2);
    assert.ok(reply && !reply.error && !reply.result.isError, r.stderr || r.stdout);
    return reply.result.content[0].text.split('\n').find((l) => l.includes('Fetched:'));
  }

  test('formatLocalTime takes an optional offset in minutes east of UTC and keeps its browser default', () => {
    assert.equal(formatLocalTime('2026-12-03T08:26:38Z', { tzOffsetMin: 540 }), '03Dec 17:26 +09:00');
    assert.equal(formatLocalTime('2026-12-03T08:26:38Z', { tzOffsetMin: 0 }), '03Dec 08:26 +00:00');
    assert.equal(formatLocalTime('2026-12-03T23:50:00Z', { tzOffsetMin: 60 }), '04Dec 00:50 +01:00');
    assert.equal(formatLocalTime('2026-12-03T01:00:00Z', { tzOffsetMin: -330 }), '02Dec 19:30 -05:30');
    assert.equal(formatLocalTime('----', { tzOffsetMin: 0 }), '----');
    assert.equal(formatLocalTime(null, { tzOffsetMin: 0 }), '');
    const saved = process.env.TZ;
    try {
      process.env.TZ = 'Asia/Seoul';
      assert.equal(formatLocalTime('2026-12-03T08:26:38Z'), '03Dec 17:26 +09:00');
    } finally { if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved; }
  });

  test('the tool imports the site formatter and has no month table of its own', () => {
    const src = read('tools', 'mcp', 'teletext-screen.mjs');
    assert.match(src, /import \{[^}]*\bformatLocalTime\b[^}]*\} from '\.\.\/\.\.\/engine\/local-time\.js'/);
    assert.doesNotMatch(src, /'Jan'\s*,\s*'Feb'/);
    assert.doesNotMatch(src, /getTimezoneOffset/);
  });

  test('a fetch time given to the tool is drawn as the site draws it, in +00:00 unless tz is passed', () => {
    const iso = '2026-12-03T08:26:38Z';
    const row = renderRow({ page: 610, bindings: { fetchTime: iso } });
    assert.ok(row.includes(`Fetched: ${formatLocalTime(iso, { tzOffsetMin: 0 })}`), row);
    assert.match(row, /Fetched: 03Dec 08:26 \+00:00/);
    const seoul = renderRow({ page: 610, bindings: { fetchTime: iso }, tz: '+09:00' });
    assert.match(seoul, /Fetched: 03Dec 17:26 \+09:00/);
    assert.ok(seoul.includes(`Fetched: ${formatLocalTime(iso, { tzOffsetMin: 540 })}`));
    const z = renderRow({ page: 610, bindings: { fetchTime: iso }, tz: 'Z' });
    assert.match(z, /\+00:00/);
  });

  test('a bad tz is refused with a message', () => {
    const lines = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'render_page', arguments: { page: 610, tz: 'Seoul' } } },
    ].map((m) => JSON.stringify(m)).join('\n') + '\n';
    const r = spawnSync(process.execPath, [SERVER], { input: lines, encoding: 'utf8', timeout: 20000 });
    const reply = r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2);
    assert.equal(reply.result.isError, true);
    assert.match(reply.result.content[0].text, /tz/);
  });

  test('try.mjs draws the bundled snapshot with a formatted Fetched row and takes --tz', () => {
    const run = (...a) => spawnSync(process.execPath, [join(ROOT, 'tools', 'mcp', 'try.mjs'), '610', ...a], { encoding: 'utf8', timeout: 30000 });
    const a = run();
    assert.equal(a.status, 0, a.stderr);
    assert.match(a.stdout, /Fetched: \d\d[A-Z][a-z]{2} \d\d:\d\d \+00:00/);
    assert.doesNotMatch(a.stdout, /Fetched: \d{4}-\d\d-\d\dT/);
    const b = run('--tz', '+09:00');
    assert.equal(b.status, 0, b.stderr);
    assert.match(b.stdout, /Fetched: \d\d[A-Z][a-z]{2} \d\d:\d\d \+09:00/);
    const bad = run('--tz', 'x');
    assert.notEqual(bad.status, 0);
  });

  test('the README box uses --fetch and states what is and is not the same', () => {
    const r = read('README.md');
    const box = r.slice(r.indexOf('## Try it in 60 seconds'), r.indexOf('## Facts'));
    assert.match(box, /node tools\/mcp\/try\.mjs 610 --fetch/);
    assert.doesNotMatch(box, /node tools\/mcp\/try\.mjs 610\n/, 'the default run is not the one to compare');
    assert.match(box, /rows 1 to 23/i);
    assert.match(box, /header clock/i);
    assert.match(box, /values move when the source updates/i);
    assert.match(box, /\+00:00/);
    assert.match(box, /--tz/);
    assert.doesNotMatch(box, /character for character/i, 'no promise of a character-for-character match with the live page');
  });
});

// ── REQ-255 ────────────────────────────────────────────────────────────────

describe('REQ-255: the licence table quotes what could be read', () => {
  const R = read('README.md');
  const sec = R.slice(R.indexOf('## Data sources and licences'), R.indexOf('## Sources that need a key'));
  const row = (name) => sec.split('\n').find((l) => l.startsWith('|') && l.includes(name));

  test('USGS: the public-domain statement is quoted with the URL of the page it is on', () => {
    const l = row('USGS Earthquake Hazards Program');
    assert.match(l, /U\.S\. Public Domain/);
    assert.match(l, /https:\/\/www\.usgs\.gov\/information-policies-and-instructions\/copyrights-and-credits/);
    assert.match(l, /Credit: U\.S\. Geological Survey/);
    assert.doesNotMatch(l, /time-outs/);
  });

  test('Korea Public Data Portal: the dataset page rule is quoted in Korean and English with its URL', () => {
    const l = row('Korea Public Data Portal');
    assert.match(l, /https:\/\/www\.data\.go\.kr\/data\/15141809\/openapi\.do/);
    assert.match(l, /이용허락범위 제한 없음/);
    assert.match(l, /no restriction/i);
    assert.match(l, /B552845\/katSale/);
    assert.doesNotMatch(l, /Read the "/, 'the to-do sentence is gone');
  });

  test('Where The ISS At: still "not verified", and says what was read and what was tried', () => {
    const l = row('Where The ISS At');
    assert.match(l, /not verified/i);
    assert.match(l, /Linzig, LLC/);
    assert.match(l, /https:\/\/wheretheiss\.at\/w\/developer/);
    assert.match(l, /https:\/\/wheretheiss\.at\/w\/about/);
  });

  test('the intro and the credit paragraph agree with the table', () => {
    assert.match(sec, /USGS and Korea Public Data Portal/);
    assert.doesNotMatch(sec, /USGS, Frankfurter and Where The ISS At show a link without a licence/);
  });

  test('the page JSON credit fields are not given a licence the page cannot show in full', () => {
    for (const n of [300, 500, 620, 621]) {
      const p = JSON.parse(read('pages', `${n}.json`));
      for (const c of p.credit ?? []) if (c.licence !== undefined) assert.ok(c.licenceUrl, `page ${n} credit with a licence has its URL`);
    }
  });
});

// ── REQ-256 ────────────────────────────────────────────────────────────────

describe('REQ-256: after the submission deadline only the data file may change', () => {
  const WF = read('.github', 'workflows', 'auction.yml');
  const steps = WF.split(/^ {6}- /m).slice(1).map((s) => s.trimEnd());
  const guard = steps.find((s) => /^name: Guard/.test(s));
  const commit = steps.find((s) => /^name: Commit/.test(s));

  test('README: the section, the tag, the deadline, the message and the guard', () => {
    const r = read('README.md');
    const i = r.indexOf('## After the submission deadline');
    assert.ok(i > 0, 'section present');
    const s = r.slice(i, r.indexOf('\n## ', i + 5) > 0 ? r.indexOf('\n## ', i + 5) : undefined);
    assert.match(s, /kiroween-2026-submission/);
    assert.match(s, /2026-12-04 14:00 PT/);
    assert.match(s, /Auction prices: settled day update \(bot\)/);
    assert.match(s, /data\/auction\/latest\.json/);
    assert.match(s, /git status --porcelain/);
    assert.match(s, /no code, no pages|no code and no pages/i);
    assert.match(s, /does not exist yet|not created|is created by the person who submits/i, 'says the tag is not made by this repository state');
    assert.equal(spawnSync('git', ['tag', '-l', 'kiroween-2026-submission'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim(), '', 'the tag is not created by this round');
  });

  test('the workflow has a guard step before the commit step, with the same condition', () => {
    assert.ok(guard, 'guard step');
    assert.ok(commit, 'commit step');
    assert.ok(steps.indexOf(guard) < steps.indexOf(commit), 'guard first');
    const cond = (s) => (s.match(/^\s+if: (.+)$/m) ?? [])[1];
    assert.equal(cond(guard), cond(commit));
    assert.match(guard, /git status --porcelain/);
    assert.match(guard, /exit 1/);
    assert.match(guard, /data\/auction\/latest\.json/);
  });

  test('the commit step adds the one file and uses the one message', () => {
    assert.match(commit, /git add data\/auction\/latest\.json\n/);
    assert.equal([...commit.matchAll(/git add /g)].length, 1);
    assert.doesNotMatch(commit, /git add (-A|--all|\.)/);
    assert.equal([...WF.matchAll(/git commit/g)].length, 1);
    assert.match(commit, /git commit -m "Auction prices: settled day update \(bot\)"/);
  });

  // The guard script runs for real, with bash, in a scratch repository.
  const bash = spawnSync('bash', ['-c', 'echo ok'], { encoding: 'utf8' });
  const hasBash = !bash.error && bash.status === 0;
  const hasGit = spawnSync('git', ['--version']).status === 0;
  const script = guard ? guard.split(/^ {8}run: \|\n/m)[1]?.split('\n').map((l) => l.replace(/^ {10}/, '')).join('\n') : null;

  function scratch(setup) {
    const dir = mkdtempSync(join(tmpdir(), 'ttl-guard-'));
    try {
      const sh = (cmd) => { const r = spawnSync('bash', ['-c', cmd], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, cmd + r.stderr); };
      sh('git init -q . && git config user.email a@b.c && git config user.name t && git config core.autocrlf false');
      mkdirSync(join(dir, 'data', 'auction'), { recursive: true });
      writeFileSync(join(dir, 'data', 'auction', 'latest.json'), '{"a":1}\n');
      writeFileSync(join(dir, 'README.md'), 'x\n');
      sh('git add -A && git commit -q -m init');
      setup(dir);
      return spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8' });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  const opts = { skip: !(hasBash && hasGit) && 'bash or git not available' };

  test('guard script: nothing changed passes', opts, () => {
    assert.equal(scratch(() => {}).status, 0);
  });
  test('guard script: only data/auction/latest.json changed passes', opts, () => {
    assert.equal(scratch((d) => writeFileSync(join(d, 'data', 'auction', 'latest.json'), '{"a":2}\n')).status, 0);
  });
  test('guard script: another tracked file changed fails and names it', opts, () => {
    const r = scratch((d) => { writeFileSync(join(d, 'data', 'auction', 'latest.json'), '{"a":2}\n'); writeFileSync(join(d, 'README.md'), 'y\n'); });
    assert.equal(r.status, 1);
    assert.match(r.stdout + r.stderr, /README\.md/);
  });
  test('guard script: a new untracked file fails', opts, () => {
    assert.equal(scratch((d) => writeFileSync(join(d, 'table.txt'), 'x\n')).status, 1);
  });
  test('guard script: a deleted data file fails (only a change of content is allowed)', opts, () => {
    assert.equal(scratch((d) => rmSync(join(d, 'data', 'auction', 'latest.json'))).status, 1);
  });
});

// ── REQ-257 ────────────────────────────────────────────────────────────────

describe('REQ-257: property-test counts in the docs equal the test files', () => {
  const loops = (file) => [...read('test', file).matchAll(/for \(let \w+ = [01]; \w+ (?:<|<=) (\d+)/g)].map((m) => Number(m[1]));
  const RUNS = Number((read('test', 'grid-invariant.js').match(/const RUNS = (\d+)/) ?? [])[1]);
  const props = new Set(loops('properties.test.js').filter((n) => n >= 100));

  test('properties.test.js draws 500 of everything it counts, and grid-invariant.js 1000 runs', () => {
    assert.ok(props.has(500));
    for (const n of props) assert.ok(n === 500 || n === 1000, `a loop of ${n} is not described anywhere`); // 1000: the generator-range check
    assert.equal(RUNS, 1000);
  });

  test('every "<n> random ..." sentence in the specs, README and docs matches', () => {
    const files = ['README.md', 'docs/TRIAL.md', 'docs/kiro-sessions/README.md', '.kiro/steering/product.md', '.kiro/steering/structure.md', '.kiro/steering/tech.md',
      ...['teletext-live', 'lost-broadcast', 'page-from-api', 'authentic-display'].flatMap((s) => ['requirements.md', 'design.md', 'tasks.md'].map((f) => `.kiro/specs/${s}/${f}`))];
    let seen = 0;
    for (const f of files) {
      if (!exists(...f.split('/'))) continue;
      read(...f.split('/')).split('\n').forEach((line, i) => {
        for (const m of line.matchAll(/\b(\d{1,2}(?:[ ,]\d{3})|\d{3,4}) (?:random|generated|seeded) (page definitions|page objects|latitudes|bitmaps|positions|inputs)/g)) {
          const n = Number(m[1].replace(/[ ,]/g, ''));
          seen++;
          const expected = m[2] === 'page objects' || m[2] === 'inputs' ? RUNS : 500;
          assert.equal(n, expected, `${f}:${i + 1}: "${m[0]}"`);
        }
        for (const m of line.matchAll(/\b(\d[\d ,]*) cases\b/g)) assert.fail(`${f}:${i + 1}: a sentence gives "${m[0]}" for property tests; name the real loop count instead`);
      });
    }
    assert.ok(seen >= 4, 'the sentences are found');
  });
});
