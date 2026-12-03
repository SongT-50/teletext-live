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
    assert.equal([...WF.matchAll(/secrets\./g)].length, 2, 'the secret appears for the check step and the fetch step only');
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
});
