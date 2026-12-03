/**
 * Rules round 3 (2026-12-03), REQ-239 and REQ-240: the scheduled workflow and the docs that state this round.
 * Pure file checks: no network, no key.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const WF = read('.github', 'workflows', 'auction.yml');
const lines = WF.split('\n');

describe('REQ-239: .github/workflows/auction.yml', () => {
  test('three schedules at about 07:00, 12:00 and 18:00 Korea time (UTC cron), and workflow_dispatch', () => {
    const crons = [...WF.matchAll(/^\s*- cron: '([^']+)'/gm)].map((m) => m[1]);
    assert.deepEqual(crons, ['0 22 * * *', '0 3 * * *', '0 9 * * *']);
    // UTC hour + 9 = Korea hour
    assert.deepEqual(crons.map((c) => (Number(c.split(' ')[1]) + 9) % 24), [7, 12, 18]);
    assert.match(WF, /^\s*workflow_dispatch:/m);
  });

  test('permissions contents: write, Node 22, only checkout and setup-node at v4', () => {
    assert.match(WF, /^permissions:\s*\n\s+contents: write\s*$/m);
    assert.match(WF, /node-version: 22/);
    const uses = [...WF.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
    assert.deepEqual(uses.sort(), ['actions/checkout@v4', 'actions/setup-node@v4']);
  });

  test('the secret is DATA_GO_KR_API_KEY, passed as an environment variable and never on a command line', () => {
    assert.match(WF, /DATA_GO_KR_API_KEY: \$\{\{ secrets\.DATA_GO_KR_API_KEY \}\}/);
    assert.equal([...WF.matchAll(/secrets\./g)].length, 3, 'the secret appears for the check step, the fetch step and the verification step only');
    for (const l of lines.filter((x) => /node tools\/fetch-auction/.test(x))) assert.ok(!/secrets\./.test(l), 'not on the command line');
  });

  test('a missing secret fails with a clear message before the tool runs', () => {
    const check = WF.indexOf('-z "$DATA_GO_KR_API_KEY"');
    const run = WF.indexOf('node tools/fetch-auction.mjs');
    assert.ok(check > 0 && run > check, 'the secret is checked before the tool');
    assert.match(WF, /::error::[^\n]*DATA_GO_KR_API_KEY/);
    assert.match(WF.slice(check, run), /exit 1/);
  });

  test('exit code 2 is a notice, any other failure fails the job', () => {
    assert.match(WF, /::notice::/);
    assert.match(WF, /\[ "\$code" -eq 2 \]/);
    assert.match(WF, /exit "\$code"/);
  });

  test('commits only data/auction/latest.json, only when it changed, with a bot identity, then pushes', () => {
    assert.match(WF, /git status --porcelain -- data\/auction\/latest\.json/);
    assert.match(WF, /git config user\.name "[^"]*bot[^"]*"/i);
    assert.match(WF, /git config user\.email "[^"]+"/);
    assert.match(WF, /git add data\/auction\/latest\.json/);
    assert.ok(!/git add (-A|\.|--all)/.test(WF));
    assert.match(WF, /git pull --rebase/);
    assert.match(WF, /git push/);
    assert.ok(!/--force|-f\b/.test(WF.split('\n').filter((l) => /git push/.test(l)).join('\n')));
  });

  test('the workflow echoes no URL and no key', () => {
    assert.ok(!/echo[^\n]*\$\{?DATA_GO_KR_API_KEY/.test(WF));
    assert.ok(!/echo[^\n]*https?:/i.test(WF));
    assert.ok(!/set -x|xtrace/.test(WF));
    assert.ok(!/apis\.data\.go\.kr/.test(WF));
  });

  test('test.yml still runs the validator and the one test command, unchanged in scope', () => {
    const t = read('.github', 'workflows', 'test.yml');
    assert.match(t, /node tools\/validate-pages\.mjs/);
    assert.match(t, /node --test "test\/\*\.test\.js" test\/grid-invariant\.js/);
  });
});

describe('REQ-245: the verification run (input "date")', () => {
  const step = (name) => {
    const i = WF.indexOf(`- name: ${name}`);
    assert.ok(i > 0, `step ${name}`);
    const next = WF.indexOf('\n      - ', i + 5);
    return WF.slice(i, next === -1 ? undefined : next);
  };
  const NORMAL = 'github.event_name != \'workflow_dispatch\' || inputs.date == \'\'';

  test('workflow_dispatch has an optional string input called date', () => {
    const m = /workflow_dispatch:\s*\n\s+inputs:\s*\n\s+date:\s*\n([\s\S]*?)\n\npermissions:/.exec(WF);
    assert.ok(m, 'inputs.date under workflow_dispatch');
    assert.match(m[1], /description:[^\n]*YYYY-MM-DD/);
    assert.match(m[1], /required: false/);
    assert.match(m[1], /type: string/);
  });

  test('with a date the job runs the tool with --date, the value passes through an environment variable', () => {
    const s = step('Verify one day');
    assert.match(s, /if: inputs\.date != ''/);
    assert.match(s, /AUCTION_DATE: \$\{\{ inputs\.date \}\}/);
    assert.match(s, /node tools\/fetch-auction\.mjs --date "\$AUCTION_DATE"/);
    assert.match(s, /DATA_GO_KR_API_KEY: \$\{\{ secrets\.DATA_GO_KR_API_KEY \}\}/);
    assert.ok(!/run:[^\n]*\$\{\{/.test(s) && !/--date[^\n]*\$\{\{/.test(s), 'no expression inside the command');
    assert.match(s, /GITHUB_STEP_SUMMARY/, 'the table goes to the job summary');
    assert.match(s, /tee /, 'and to the job log');
    assert.ok(!/git (add|commit|push)/.test(s));
    assert.ok(s.indexOf('${{ inputs.date }}') < s.indexOf('run:'), 'the expression is in env, before run');
  });

  test('the normal fetch step and the commit step do not run when a date is given', () => {
    assert.ok(step('Fetch settled prices').includes(`if: ${NORMAL}`));
    assert.ok(step('Commit the file when it changed').includes(`if: ${NORMAL}`));
  });

  test('the date step comes after the secret check and before nothing that writes', () => {
    assert.ok(WF.indexOf('- name: Check the secret') < WF.indexOf('- name: Verify one day'));
    assert.ok(WF.indexOf('- name: Verify one day') < WF.indexOf('- name: Commit the file when it changed'));
  });
});

describe('REQ-240: docs, steering, agent and skill state the round', () => {
  const readme = read('README.md');
  const prompt = JSON.parse(read('.kiro', 'agents', 'page-maker.json')).prompt;
  const skill = read('.kiro', 'skills', 'add-teletext-page', 'SKILL.md');

  test('README: pages table, sources and licences, "Sources that need a key", names note', () => {
    assert.match(readme, /\|\s*620\s*\|[^\n]*DAEJEON AUCTION/i);
    assert.match(readme, /\|\s*621\s*\|[^\n]*AUCTION MOVERS/i);
    assert.match(readme, /Sources that need a key/);
    assert.match(readme, /DATA_GO_KR_API_KEY/);
    assert.match(readme, /data\/auction\/latest\.json/);
    assert.match(readme, /data\.go\.kr/);
    assert.match(readme, /not verified/i);
    assert.match(readme, /settled/i);
  });

  test('the page-maker prompt refuses to put a key in the browser', () => {
    assert.match(prompt, /never (put|place|write)[^.]*key[^.]*(browser|page|adapter|fixture|log)/i);
    assert.match(prompt, /pre-fetch/i);
    assert.match(prompt, /data\/<name>\/latest\.json|static file/i);
    assert.match(prompt, /REFUSE|refuse/);
  });

  test('the skill carries the same rule', () => {
    assert.match(skill, /needs a key/i);
    assert.match(skill, /pre-fetch/i);
    assert.match(skill, /never[^.]*key[^.]*browser/i);
  });

  test('steering states the static file, the tool and the allowed recorded file', () => {
    for (const f of ['structure.md', 'tech.md']) {
      const t = read('.kiro', 'steering', f);
      assert.match(t, /data\/auction\/latest\.json/, f);
      assert.match(t, /fetch-auction/, f);
    }
    assert.match(read('.kiro', 'steering', 'structure.md'), /sources\/auction\.js/);
    assert.match(read('.kiro', 'steering', 'product.md'), /\|\s*620\s*\|/);
  });

  test('the Power carries byte-for-byte copies of the skill and steering (also checked in power-audit.test.js)', () => {
    assert.equal(read('powers', 'teletext-page-author', 'skills', 'add-teletext-page', 'SKILL.md'), skill);
    for (const f of ['product.md', 'structure.md', 'tech.md']) {
      assert.equal(read('powers', 'teletext-page-author', 'dev.kiro', 'steering', f), read('.kiro', 'steering', f), f);
    }
  });

  test('LOG.md has an entry for this request and docs/kiro-sessions/README.md mentions keyed sources', () => {
    const log = read('docs', 'kiro-sessions', 'LOG.md');
    assert.match(log, /Put the auction prices of my market on it/);
    assert.match(log, /DATA_GO_KR_API_KEY/);
    assert.match(read('docs', 'kiro-sessions', 'README.md'), /needs a key|keyed/i);
  });

  test('the spec section exists with the new ids, all ticked with a result', () => {
    const req = read('.kiro', 'specs', 'page-from-api', 'requirements.md');
    const tasks = read('.kiro', 'specs', 'page-from-api', 'tasks.md');
    assert.match(req, /## Rules round 3 \(2026-12-03\): a source that needs a key/);
    for (let n = 229; n <= 242; n++) assert.match(req, new RegExp(`^\\*\\*REQ-${n}\\*\\*`, 'm'), `REQ-${n}`);
    for (let n = 197; n <= 208; n++) assert.match(tasks, new RegExp(`^- \\[x\\] \\*\\*T-${n}\\*\\*`, 'm'), `T-${n} ticked`);
    assert.ok(existsSync(join(ROOT, 'data', 'auction', 'names.json')));
  });

  test('amendment 1 (2026-12-04): REQ-243 to REQ-248 and T-209 to T-216, all ticked with a result', () => {
    const req = read('.kiro', 'specs', 'page-from-api', 'requirements.md');
    const tasks = read('.kiro', 'specs', 'page-from-api', 'tasks.md');
    assert.match(req, /## Rules round 3, amendment 1 \(2026-12-04\)/);
    for (let n = 243; n <= 248; n++) assert.match(req, new RegExp(`^\\*\\*REQ-${n}\\*\\*`, 'm'), `REQ-${n}`);
    for (let n = 209; n <= 216; n++) assert.match(tasks, new RegExp(`^- \\[x\\] \\*\\*T-${n}\\*\\*[^\\n]*\\n\\s+Result 2026-12-0[45]`, 'm'), `T-${n} ticked with a result`);
    assert.match(req, /Amended by REQ-243/);
  });

  test('the README and the session notes carry the amendment and the two findings from the screen', () => {
    const readme = read('README.md');
    assert.match(readme, /25000301/);
    assert.match(readme, /workflow_dispatch[^\n]*date|date[^\n]*workflow_dispatch|Verify one day|--date/);
    const notes = read('docs', 'kiro-sessions', 'README.md');
    assert.match(notes, /## What a person at the screen found/);
    assert.match(notes, /F5/);
    assert.match(notes, /Fetched: 2026-12-03T08:26:38Z/);
    assert.match(notes, /local time/i);
  });
});
