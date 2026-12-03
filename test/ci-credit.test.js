/**
 * ci-credit.test.js
 * REQ-192 to REQ-196: the CI workflow, the README badge and test command, the
 * credit line under the picture and the `credit` field of live pages.
 * No network, no packages.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const mod = f => import(pathToFileURL(join(ROOT, f)).href);

const TEST_COMMAND = 'node --test "test/*.test.js" test/grid-invariant.js';
const pageFiles = () => readdirSync(join(ROOT, 'pages')).filter(f => f.endsWith('.json')).sort();
const pages = () => new Map(pageFiles().map(f => { const j = JSON.parse(read('pages', f)); return [j.page, j]; }));

// ── REQ-192 / REQ-193 / REQ-194: workflow and README ─────────────────────────

describe('REQ-192: .github/workflows/test.yml', () => {
  const wf = () => read('.github', 'workflows', 'test.yml');

  test('runs on push and pull_request, on ubuntu and windows, with Node 22', () => {
    const t = wf();
    assert.match(t, /^on:\n {2}push:\n {2}pull_request:/m);
    assert.match(t, /os: \[ubuntu-latest, windows-latest\]/);
    assert.match(t, /node-version: 22\b/);
  });

  test('uses only actions/checkout and actions/setup-node, pinned to a major version', () => {
    const uses = [...wf().matchAll(/^\s*- uses: (\S+)/gm)].map(m => m[1]);
    assert.deepEqual(uses, ['actions/checkout@v4', 'actions/setup-node@v4']);
    assert.equal([...wf().matchAll(/\buses:/g)].length, 2, 'no other uses: line');
  });

  test('runs the validator first, then the one test command, with read-only permissions', () => {
    const runs = [...wf().matchAll(/^\s*run: (.+)$/gm)].map(m => m[1].trim());
    assert.deepEqual(runs, ['node tools/validate-pages.mjs', TEST_COMMAND]);
    assert.match(wf(), /permissions:\n {2}contents: read/);
    assert.match(wf(), /shell: bash/);
  });
});

describe('REQ-193: tests and workflow need no network, secret or install', () => {
  test('no secret, token or npm install anywhere in the workflow', () => {
    const t = read('.github', 'workflows', 'test.yml');
    assert.ok(!/secrets\.|GITHUB_TOKEN|npm (install|ci)\b|\bnpx\b|\byarn\b|\bpnpm\b/.test(t));
  });

  test('no test file reads a secret or installs a package', () => {
    const own = 'ci-credit.test.js';
    for (const f of readdirSync(join(ROOT, 'test')).filter(n => /\.(js|mjs)$/.test(n) && n !== own)) {
      const t = read('test', f);
      assert.ok(!/process\.env\.(\w*TOKEN|\w*SECRET|\w*API_?KEY)/i.test(t), `${f} reads a secret`);
      assert.ok(!/\bnpm (install|ci)\b/.test(t), `${f} installs a package`);
    }
  });
});

describe('REQ-194: README badge and test command', () => {
  test('the first lines of the README hold the badge of this workflow', () => {
    const head = read('README.md').split('\n').slice(0, 6).join('\n');
    const img = 'https://github.com/SongT-50/teletext-live/actions/workflows/test.yml/badge.svg';
    const link = 'https://github.com/SongT-50/teletext-live/actions/workflows/test.yml';
    assert.ok(head.includes(`[![test](${img})](${link})`), 'badge markdown');
  });

  test('the workflow test command equals every test command in the README', () => {
    const wfCmd = [...read('.github', 'workflows', 'test.yml').matchAll(/^\s*run: (node --test .+)$/gm)].map(m => m[1].trim());
    assert.equal(wfCmd.length, 1);
    const readmeCmds = read('README.md').split('\n').filter(l => /^node --test /.test(l)).map(l => l.trim());
    assert.ok(readmeCmds.length >= 1, 'README has the command in a code block');
    for (const c of readmeCmds) assert.equal(c, wfCmd[0]);
    assert.equal(wfCmd[0], TEST_COMMAND);
  });
});

// ── REQ-195: engine/credit.js ────────────────────────────────────────────────

const OM = { name: 'Open-Meteo', url: 'https://open-meteo.com/', licence: 'CC BY 4.0', licenceUrl: 'https://open-meteo.com/en/licence' };
const PLAIN = { name: 'Frankfurter', url: 'https://frankfurter.dev/' };

/** Smallest DOM that renderCredit needs. */
function fakeDoc() {
  const node = tag => ({
    tag, attrs: {}, children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    removeAttribute(k) { delete this.attrs[k]; },
    append(...c) { this.children.push(...c); },
    replaceChildren(...c) { this.children = c; },
  });
  return { createElement: node, createTextNode: text => ({ text }), node };
}
const textOf = n => (n.text !== undefined ? n.text : n.children.map(textOf).join(''));
const find = (n, tag) => (n.children ?? []).flatMap(c => [...(c.tag === tag ? [c] : []), ...find(c, tag)]);

describe('REQ-195: engine/credit.js', () => {
  test('imports nothing and touches no global DOM', () => {
    const src = read('engine', 'credit.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/^\s*import\b/m.test(src));
    assert.ok(!/\b(window|localStorage)\b/.test(src));
    assert.ok(!/\bdocument\./.test(src), 'document is passed in');
  });

  test('creditErrors accepts valid credits and names every kind of fault', async () => {
    const { creditErrors } = await mod('engine/credit.js');
    assert.deepEqual(creditErrors([OM, PLAIN]), []);
    assert.ok(creditErrors(undefined).length);
    assert.ok(creditErrors([]).length, 'empty list');
    assert.ok(creditErrors([OM, PLAIN, { ...PLAIN, url: 'https://a.example.org/' }, { ...PLAIN, url: 'https://b.example.org/' }, { ...PLAIN, url: 'https://c.example.org/' }]).length, 'more than four');
    assert.ok(creditErrors([{ ...OM, url: 'http://open-meteo.com/' }]).some(e => /https/.test(e)));
    assert.ok(creditErrors([{ ...OM, url: 'javascript:alert(1)' }]).length);
    assert.ok(creditErrors([{ ...OM, licenceUrl: 'ftp://x.example.org/' }]).length);
    assert.ok(creditErrors([{ name: 'X', url: 'https://x.example.org/', licenceUrl: 'https://x.example.org/l' }]).some(e => /needs a licence/.test(e)));
    assert.ok(creditErrors([{ ...OM, extra: 1 }]).some(e => /unknown key/.test(e)));
    assert.ok(creditErrors([{ ...OM, name: '' }]).length);
    assert.ok(creditErrors([{ ...OM, name: 'x'.repeat(41) }]).length);
    assert.ok(creditErrors([OM, OM]).some(e => /twice/.test(e)));
    assert.ok(creditErrors(['x']).length);
  });

  test('creditText and creditKey', async () => {
    const { creditText, creditKey, normalizeCredit } = await mod('engine/credit.js');
    assert.equal(creditText([OM, PLAIN]), 'Data: Open-Meteo (CC BY 4.0), Frankfurter');
    assert.equal(creditText(undefined), '');
    assert.equal(normalizeCredit([{ name: '' }]), null);
    assert.equal(creditKey(undefined), '');
    assert.equal(creditKey([OM]), creditKey(JSON.parse(JSON.stringify([OM]))));
    assert.notEqual(creditKey([OM]), creditKey([PLAIN]));
  });

  test('renderCredit builds real links, hidden hints and an empty state', async () => {
    const { renderCredit } = await mod('engine/credit.js');
    const doc = fakeDoc();
    const root = doc.node('footer');
    renderCredit(root, [OM, PLAIN], doc);
    assert.equal(root.attrs['data-empty'], undefined);
    const links = find(root, 'a');
    assert.equal(links.length, 3, 'name, licence, name');
    for (const a of links) {
      assert.match(a.attrs.href, /^https:\/\//);
      assert.equal(a.attrs.target, '_blank');
      assert.equal(a.attrs.rel, 'noopener noreferrer');
      assert.match(textOf(a), /\(opens in a new tab\)$/);
      assert.ok(find(a, 'span').some(s => s.attrs.class === 'tt-sr-only'), 'hint is visually hidden');
    }
    assert.equal(links[0].attrs.href, OM.url);
    assert.equal(links[1].attrs.href, OM.licenceUrl);
    assert.match(textOf(links[1]), /^licence CC BY 4\.0/);
    assert.equal(links[2].attrs.href, PLAIN.url);
    assert.match(textOf(root), /^Data: Open-Meteo.*\(.*CC BY 4\.0.*\), Frankfurter/);

    renderCredit(root, undefined, doc);
    assert.equal(root.attrs['data-empty'], 'true');
    assert.equal(root.children.length, 0);
    renderCredit(root, [{ ...OM, url: 'http://insecure.example.org/' }], doc);
    assert.equal(root.attrs['data-empty'], 'true', 'an invalid credit is never shown');
  });

  test('licence without a link is plain text', async () => {
    const { renderCredit } = await mod('engine/credit.js');
    const doc = fakeDoc();
    const root = doc.node('footer');
    renderCredit(root, [{ name: 'X', url: 'https://x.example.org/', licence: 'PD' }], doc);
    assert.equal(find(root, 'a').length, 1);
    assert.match(textOf(root), /X.*\(PD\)/);
  });
});

describe('REQ-195: footer markup, CSS and wiring', () => {
  test('index.html: the footer follows the frame, so it comes after the keys in focus order', () => {
    const html = read('index.html');
    const footer = html.indexOf('<footer id="tt-credit"');
    assert.ok(footer > html.indexOf('id="tt-controls"'), 'after the remote');
    assert.ok(footer > html.lastIndexOf('id="fastext-cyan"'));
    assert.match(html, /<footer id="tt-credit"[^>]*aria-label="Data source credit"/);
    assert.match(html, /<footer id="tt-credit"[^>]*data-empty="true"/);
    assert.ok(!/tabindex="[1-9]/.test(html), 'no positive tabindex');
    assert.ok(!/<script(?![^>]*src=)/.test(html), 'no inline script');
  });

  test('style.css: the picture budget reserves the footer height, in kiosk mode too', () => {
    const css = read('style.css');
    assert.match(css, /--tt-credit-h: 3\.5rem/);
    const budgets = css.match(/--tt-pw: [^;]+;/g).map(s => s.replace(/\s+/g, ' '));
    assert.ok(budgets.length >= 6);
    // Every viewport-height term of every picture width subtracts the footer.
    for (const b of budgets) {
      for (const m of b.matchAll(/\(100d?vh - ([^)]*?)\)/g)) {
        assert.ok(m[1].includes('--tt-credit-h'), `no credit height in: ${b}`);
      }
    }
    assert.ok(!/body\.tt-kiosk #tt-credit\s*\{[^}]*display:\s*none/.test(css), 'kiosk keeps the credit visible');
    assert.match(css, /#tt-credit\[data-empty="true"\]\s*\{\s*visibility: hidden;/);
    assert.match(css, /#tt-credit a:focus-visible\s*\{[^}]*outline: 2px solid/);
    assert.match(css, /#tt-credit\s*\{[^}]*min-height: var\(--tt-credit-h\)/);
  });

  test('main.js sets the credit from the page; lost-view.js decides for 777', () => {
    const main = read('engine', 'main.js');
    assert.match(main, /import \{ renderCredit, creditKey \} from '\.\/credit\.js'/);
    assert.match(main, /setCredit\(pageDef\.credit\)/);
    assert.match(main, /onCredit: on =>/);
    assert.match(main, /if \(key === _creditKey\) return;/, 'same page does not rebuild the footer');
  });

  test('lost-view: credit shows only once the signal is restored', async () => {
    const { createLostView } = await mod('engine/lost-view.js');
    const mk = state => {
      const calls = [];
      const game = {
        getState: () => state, progress: () => ({ count: 0, total: 4, missing: [200, 300, 400, 500], collected: [] }),
        getRestoredAt: () => '2026-12-03T00:00:00Z', reset() {}, finishRestore() {},
      };
      const view = createLostView({
        game, render() {}, onCredit: v => calls.push(v), registerTimer: id => id, releaseTimer() {},
        loadSources: async () => ({}), rng: () => 0.5, reducedMotion: () => true,
      });
      return { view, calls };
    };
    const locked = mk('LOCKED');
    locked.view.show(777);
    assert.deepEqual(locked.calls, [false]);
    locked.view.leave();
    const restored = mk('RESTORED');
    restored.view.show(777);
    assert.deepEqual(restored.calls, [false, true]);
    restored.view.leave();
    const reset = mk('RESTORED');
    reset.view.show(778);
    assert.deepEqual(reset.calls, [false], '778 shows no credit');
    reset.view.leave();
  });
});

// ── REQ-196: credit on every live page, validator ────────────────────────────

describe('REQ-196: credit field and validator', () => {
  test('every page with a live source, and 777, has a valid credit', async () => {
    const { creditErrors } = await mod('engine/credit.js');
    const live = [...pages().values()].filter(p => (typeof p.source === 'string' && p.source !== 'meta') || p.page === 777);
    assert.deepEqual(live.map(p => p.page).sort(), [200, 300, 400, 500, 600, 610, 620, 621, 777]);
    for (const p of live) assert.deepEqual(creditErrors(p.credit), [], `page ${p.page}`);
  });

  test('static pages carry no credit; Open-Meteo pages name CC BY 4.0 with its licence link', () => {
    const all = pages();
    for (const n of [100, 101, 778, 900, 910]) assert.equal(all.get(n).credit, undefined, `page ${n}`);
    for (const n of [200, 600, 610]) {
      const c = all.get(n).credit;
      assert.equal(c.length, 1);
      assert.deepEqual([c[0].name, c[0].licence, c[0].licenceUrl], ['Open-Meteo', 'CC BY 4.0', 'https://open-meteo.com/en/licence']);
    }
    for (const n of [300, 400, 500]) {
      assert.equal(all.get(n).credit[0].licence, undefined, `page ${n}: licence not verified, none shown`);
    }
  });

  test('validatePage fails a live page without credit and a bad credit', async () => {
    const { validatePage } = await mod('tools/validate-pages.mjs');
    const base = JSON.parse(read('pages', '400.json'));
    assert.deepEqual(validatePage('400.json', base), []);
    const { credit, ...bare } = base;
    assert.ok(validatePage('400.json', bare).some(e => /no "credit"/.test(e)));
    assert.ok(validatePage('400.json', { ...base, credit: [{ name: 'x', url: 'http://x.example.org/' }] }).some(e => /https/.test(e)));
    const { source, ...noSource } = bare;
    assert.deepEqual(validatePage('400.json', noSource), [], 'a page without a live source needs none');
    assert.deepEqual(validatePage('900.json', { ...noSource, source: 'meta' }), []);
    const lost = JSON.parse(read('pages', '777.json'));
    assert.ok(validatePage('777.json', { ...lost, credit: undefined }).some(e => /no "credit"/.test(e)));
  });

  test('validateCredits: 777 must cover the credits of 200, 300, 400 and 500', async () => {
    const { validateCredits } = await mod('tools/validate-pages.mjs');
    const all = pages();
    assert.deepEqual(validateCredits(all), []);
    const broken = new Map(all);
    broken.set(777, { ...all.get(777), credit: all.get(777).credit.filter(c => c.name !== 'Where The ISS At') });
    assert.deepEqual(validateCredits(broken), ['777.json: "credit" lacks https://wheretheiss.at/ credited on page 500']);
  });

  test('the validator CLI prints no credit error for the repo', () => {
    assert.ok(existsSync(join(ROOT, 'tools', 'validate-pages.mjs')));
    const t = read('tools', 'validate-pages.mjs');
    assert.match(t, /validateCredits\(parsedPages\)/);
  });

  test('page-maker prompt, skill and README name the credit field; the old known gap is gone', () => {
    assert.match(read('.kiro', 'agents', 'page-maker.json'), /\\"credit\\"/);
    assert.match(read('.kiro', 'skills', 'add-teletext-page', 'SKILL.md'), /"credit"/);
    const readme = read('README.md');
    assert.ok(!/Known gap: the pages show the provider's host name/.test(readme));
    assert.match(readme, /Credit line: a footer under the picture/);
  });
});
