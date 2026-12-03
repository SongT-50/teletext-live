/**
 * Records round (2026-12-03), authentic-display REQ-197 to REQ-206.
 * Transcripts, the refusal record, CI wording, hook numbers, page 910 scope, API body sizes,
 * the loading placeholder, the credit line size and the wording of pages and README.
 * No network: adapters run on a mocked globalThis.fetch.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { classifyFirings } from '../tools/count-facts.mjs';
import { PLACEHOLDER, resolveBindings, resolveTemplate } from '../engine/renderer.js';
import { createKioskLog } from '../engine/kiosk-log.js';
import { kioskLogBindings } from '../engine/kiosk-log-view.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const TDIR = join(ROOT, 'docs', 'kiro-sessions', 'transcripts');

// ── REQ-197, REQ-198 ────────────────────────────────────────────────────────

describe('REQ-197: the transcripts are in the repository', () => {
  const names = existsSync(TDIR) ? readdirSync(TDIR) : [];
  const data = names.filter(n => n !== 'README.md');

  test('prompts for sessions 01 to 23, the logs, and the six timed files are there', () => {
    for (let n = 1; n <= 23; n++) {
      const id = String(n).padStart(2, '0');
      assert.ok(data.some(f => f.startsWith(`${id}_`) && f.endsWith('.md')) || data.some(f => f.startsWith(`${id}`)), `session ${id}`);
    }
    assert.equal(data.filter(f => f.endsWith('.md')).length, 25);
    assert.equal(data.filter(f => f.endsWith('.log')).length, 22);
    assert.deepEqual(data.filter(f => f.endsWith('.jsonl')).sort(), ['08_page610.timed.jsonl', '08b_page610.timed.jsonl', '17_tryit-default.timed.jsonl', '21_power-subagents.timed.jsonl', '22_auction.timed.jsonl', '23_auction-fix.timed.jsonl']);
  });

  test('every line of the timed files is JSON with t, wall and line', () => {
    for (const f of ['08_page610.timed.jsonl', '08b_page610.timed.jsonl', '17_tryit-default.timed.jsonl', '21_power-subagents.timed.jsonl', '22_auction.timed.jsonl', '23_auction-fix.timed.jsonl']) {
      const lines = read('docs', 'kiro-sessions', 'transcripts', f).split(/\r?\n/).filter(Boolean);
      assert.ok(lines.length > 40, f);
      let last = -1;
      for (const l of lines) {
        const o = JSON.parse(l);
        assert.equal(typeof o.t, 'number'); assert.match(o.wall, /^\d\d:\d\d:\d\d$/); assert.equal(typeof o.line, 'string');
        assert.ok(o.t >= last, 'time does not go back'); last = o.t;
      }
    }
  });

  test('no home-directory path, e-mail address or token in any transcript', () => {
    const bad = [
      [/[A-Za-z]:[\\/]+Users[\\/]/i, 'Windows home path'], [/\/Users\/|\/home\/[a-z]/, 'unix home path'], [/AppData/i, 'AppData'],
      [/[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'e-mail address'], [/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{12,}|Bearer [A-Za-z0-9._-]{20,}/, 'token'],
    ];
    for (const f of data) {
      const t = read('docs', 'kiro-sessions', 'transcripts', f);
      for (const [re, what] of bad) assert.doesNotMatch(t, re, `${f}: ${what}`);
    }
  });

  test('.gitattributes keeps the CRLF jsonl files byte for byte, and the rule for all other text stays', () => {
    const lines = read('.gitattributes').split('\n').map(l => l.trim());
    assert.ok(lines.includes('docs/kiro-sessions/transcripts/*.jsonl -text'));
    assert.ok(lines.includes('* text=auto eol=lf'));
  });
});

describe('REQ-198: the transcript index is honest', () => {
  const readme = existsSync(join(TDIR, 'README.md')) ? read('docs', 'kiro-sessions', 'transcripts', 'README.md') : '';

  test('it names every data file', () => {
    for (const f of readdirSync(TDIR).filter(n => n !== 'README.md')) {
      const stem = f.replace(/\.(md|log|timed\.jsonl)$/, '');
      assert.ok(readme.includes(stem) || readme.includes(f), `${f} is in the index`);
    }
    for (const id of ['01', '02', '03', '04', '05', '06', '06b', '07a', '07', '08', '08a', '08b', '09', '09b', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23']) {
      assert.match(readme, new RegExp(`^\\| ${id} \\| 2026-12-03 \\|`, 'm'), `row ${id}`);
    }
    for (const col of ['No.', 'Date', 'Agent', 'Purpose', 'Outcome']) assert.ok(readme.includes(col));
  });

  test('it says what is not recorded, what was resumed, who drafted the prompts, and what the video replays', () => {
    assert.match(readme, /first seven \(2026-12-01\), were not recorded/);
    assert.match(readme, /`06b`/); assert.match(readme, /`09b`/);
    assert.match(readme, /resumed/); assert.match(readme, /dropped|interrupted/);
    assert.match(readme, /drafted with the help of another AI assistant/);
    assert.match(readme, /terminal scene of the demo video is a \*\*replay of `08b_page610\.timed\.jsonl`\*\*/);
    assert.match(readme, /unknown|inferred/);
  });

  test('sessions 12 to 23: the index names both groups that are not recorded and the one edit made to the copies', () => {
    assert.match(readme, /Session 24, .*is not recorded here either; it can only be added by a later commit/);
    assert.match(readme, /holds sessions 01 to 23 and no others/);
    assert.match(readme, /No sentence in this repository says that all prompts and outputs are recorded/);
    assert.match(readme, /`<temp>\/transcripts`/);
    assert.match(readme, /`12_records-and-polish\.md` \(one path shortened\)/);
    assert.doesNotMatch(readme, /have not been edited/);
    assert.match(readme, /The six `\.timed\.jsonl` files keep/);
  });

  test('no document in the repository claims that every prompt or output is recorded', () => {
    const files = [['README.md'], ['docs', 'kiro-sessions', 'README.md'], ['docs', 'kiro-sessions', 'LOG.md'], ['docs', 'kiro-sessions', 'transcripts', 'README.md']];
    for (const f of files) {
      const text = read(...f).replace(/No sentence in this repository says that all prompts and outputs are recorded\./g, '');
      assert.doesNotMatch(text, /\b(every|all) (the )?(prompts?|sessions?|outputs?)\b[^.\n]{0,40}\b(recorded|saved|included|in the repo)/i, f.join('/'));
    }
  });

  test('session 12 prompt: the temp path is shortened, and no user name is left in sessions 12 to 17', () => {
    const p = read('docs', 'kiro-sessions', 'transcripts', '12_records-and-polish.md');
    assert.match(p, /folder <temp>\/transcripts holds the prompts/);
    for (const f of readdirSync(TDIR).filter(n => /^(1[2-9]|2[0-3])_/.test(n))) {
      assert.doesNotMatch(read('docs', 'kiro-sessions', 'transcripts', f), /samsung|AppData|[A-Za-z]:[\\/]+Users/i, f);
    }
  });
});

// ── REQ-199, REQ-200 ────────────────────────────────────────────────────────

describe('REQ-199: refusal wording', () => {
  test('REQ-153, the page-maker prompt and the docs allow a refusal after probing', () => {
    const req = read('.kiro', 'specs', 'page-from-api', 'requirements.md');
    const r153 = req.split('**REQ-153**')[1].split('**REQ-154**')[0];
    assert.match(r153, /after (probing|`probe_api`)|may come after/);
    assert.match(r153, /before the first file is written/);
    assert.doesNotMatch(r153, /before step 1/);
    const prompt = JSON.parse(read('.kiro', 'agents', 'page-maker.json')).prompt;
    assert.match(prompt, /names the URLs probed and their verdicts/);
    assert.match(prompt, /"none probed" only if no probe ran/);
    assert.match(read('docs', 'kiro-sessions', 'README.md'), /after probing/);
  });

  test('no record says the Daejeon request was refused before step 1 or that a person made the changes', () => {
    for (const f of [['docs', 'kiro-sessions', 'LOG.md'], ['docs', 'kiro-sessions', 'README.md'], ['README.md'], ['.kiro', 'specs', 'page-from-api', 'requirements.md'], ['.kiro', 'specs', 'page-from-api', 'tasks.md']]) {
      const t = read(...f);
      assert.doesNotMatch(t, /refused before step 1|none probed \(refused|made by a person after the refusal/i, f.join('/'));
    }
  });
});

describe('REQ-200: CI wording', () => {
  test('the README says the workflow ran and passed on both systems, and keeps the badge', () => {
    const r = read('README.md');
    assert.match(r, /first run, on commit `1837e66`, passed on `ubuntu-latest` and `windows-latest`/);
    assert.doesNotMatch(r, /not been seen running|has not been seen/);
    assert.match(r, /actions\/workflows\/test\.yml\/badge\.svg/);
    assert.doesNotMatch(read('.kiro', 'steering', 'tech.md'), /Not yet seen running/);
  });
});

// ── REQ-201 ─────────────────────────────────────────────────────────────────

describe('REQ-201: honest hook numbers', () => {
  const log = [
    '2026-12-03T01:00:00.000Z | session-context | SessionStart | exit=0 | branch main',
    '2026-12-03T01:00:01.000Z | check-after-write | PostToolUse fs_write README.md | exit=0 | skipped: README.md is not under pages/, engine/, sources/ or test/',
    '2026-12-03T01:00:02.000Z | check-after-write | PostToolUse fs_write pages/1.json | exit=0 | validate-pages OK: fine',
    '2026-12-03T01:00:03.000Z | check-after-write | PostToolUse fs_write test/a.js | exit=1 | node --test FAILED: 1/2 pass',
    '2026-12-03T01:00:04.000Z | check-after-write | PostToolUse fs_write test/b.js | exit=0 | node --test OK: 2/2',
    '2026-12-03T01:00:05.000Z | check-after-write | PostToolUse fs_write x | exit=1 | script error: boom',
    '2026-12-03T01:00:06.000Z | turn-summary | Stop | exit=1 | FAIL | validate-pages exit 0: ok | node --test exit 1: no',
    '2026-12-03T01:00:07.000Z | turn-summary | Stop | exit=0 | OK | validate-pages exit 0: ok | node --test exit 0: ok',
    '',
  ].join('\n');

  test('classifyFirings counts each class once and the classes add up', () => {
    assert.deepEqual(classifyFirings(log), { total: 8, sessionStarts: 1, writeChecks: 3, writeSkipped: 1, failingChecks: 3, stopRuns: 2, other: 1 });
    assert.deepEqual(classifyFirings(''), { total: 0, sessionStarts: 0, writeChecks: 0, writeSkipped: 0, failingChecks: 0, stopRuns: 0, other: 0 });
  });

  test('the real FIRINGS.log adds up, and skipped lines are not counted as checks', () => {
    const c = classifyFirings(read('.kiro', 'hooks', 'FIRINGS.log'));
    assert.equal(c.sessionStarts + c.writeChecks + c.writeSkipped + c.stopRuns + c.other, c.total);
    assert.equal(c.other, 0, 'every line of the real log is classified');
    assert.ok(c.writeSkipped > 0 && c.writeChecks > 0);
  });

  test('the README explains the classes in words', () => {
    const r = read('README.md');
    for (const k of ['sessionStarts', 'writeChecks', 'writeSkipped', 'stopRuns', 'failingChecks']) assert.ok(r.includes(k), k);
    assert.match(r, /A skipped line is not a check/);
    assert.match(r, /lines that start with `skipped:`/);
  });
});

// ── REQ-202, REQ-203 ────────────────────────────────────────────────────────

const OWN = 'https://example.test';
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const json = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const bytes = s => Buffer.byteLength(s, 'utf8');

async function withFetch(impl, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await fn(); } finally { globalThis.fetch = original; }
}

describe('REQ-203: adapters report the byte length of the JSON bodies they received', () => {
  const air = JSON.parse(read('test', 'fixtures', 'airquality.json'));
  const dj = JSON.parse(read('test', 'fixtures', 'daejeon.json'));
  const accent = '\u00e9\u00e8'; // two characters, four UTF-8 bytes

  const cases = [
    ['weather', () => json([{ current: { temperature_2m: 5, weathercode: 1 }, note: accent }]), 1],
    ['earthquakes', () => json({ features: [], note: accent }), 1],
    ['iss', () => json({ latitude: 1, longitude: 2, altitude: 3, velocity: 4, note: accent }), 1],
    ['currency', () => json({ rates: { EUR: 1 }, date: '2026-01-01', note: accent }), 2],
    ['airquality', () => json(air), 1],
  ];

  for (const [name, make, n] of cases) {
    test(`${name}: bodyBytes is the UTF-8 length of the body text${n > 1 ? ` times ${n}` : ''}`, async () => {
      const body = await make().text();
      const mod = await import(`../sources/${name}.js`);
      const r = await withFetch(async () => make(), () => mod.fetch());
      assert.equal(r.error, undefined);
      assert.equal(r.bodyBytes, bytes(body) * n);
      assert.ok(Number.isInteger(r.bodyBytes) && r.bodyBytes > 0);
    });
  }

  test('weather counts bytes, not characters: the accented text is longer in bytes', async () => {
    const mod = await import('../sources/weather.js');
    const text = JSON.stringify([{ current: { temperature_2m: 5, weathercode: 1 }, note: accent }]);
    assert.ok(bytes(text) > text.length);
    const r = await withFetch(async () => new Response(text), () => mod.fetch());
    assert.equal(r.bodyBytes, bytes(text));
  });

  test('daejeon: the sum of both live bodies; an endpoint that failed adds nothing', async () => {
    const mod = await import('../sources/daejeon.js');
    const list = dj.__responses;
    const impl = failMatch => async url => {
      if (failMatch && String(url).includes(failMatch)) throw new Error('down');
      return json((list.find(x => String(url).includes(x.match)) ?? list[0]).body);
    };
    const both = await withFetch(impl(null), () => mod.fetch());
    const sizes = list.map(x => bytes(JSON.stringify(x.body)));
    assert.equal(both.bodyBytes, sizes[0] + sizes[1]);
    const one = await withFetch(impl(list[1].match), () => mod.fetch());
    assert.equal(one.bodyBytes, sizes[0]);
  });

  test('a response with json() only still works and reports 0 bytes; a failed fetch has no bodyBytes', async () => {
    const mod = await import('../sources/iss.js');
    const r = await withFetch(async () => ({ ok: true, status: 200, json: async () => ({ latitude: 1, longitude: 2, altitude: 3, velocity: 4 }) }), () => mod.fetch());
    assert.equal(r.error, undefined);
    assert.equal(r.bodyBytes, 0);
    const bad = await withFetch(async () => { throw new Error('down'); }, () => mod.fetch());
    assert.ok(bad.error);
    assert.equal(bad.bodyBytes, undefined);
  });

  test('main.js passes bodyBytes to the kiosk log; the log adds it and never mixes it with the site files', () => {
    assert.match(read('engine', 'main.js'), /_log\.fetchResult\(name, !\(result && result\.error\), result\?\.error, result\?\.bodyBytes\)/);
    const t = { n: Date.parse('2026-12-03T00:00:00Z') };
    const log = createKioskLog({ storage: mem(), now: () => t.n });
    log.start();
    log.fetchResult('weather', true, undefined, 1500);
    log.fetchResult('iss', true, undefined, 480);
    log.fetchResult('iss', false, 'HTTP 500');
    log.fetchResult('iss', true, undefined, -5);
    log.fetchResult('iss', true, undefined, 'x');
    const s = log.read();
    assert.equal(s.apiBodies, 1980);
    assert.deepEqual(s.bytes, { page: 0, script: 0, font: 0, api: 0 });
    log.addResource({ name: `${OWN}/engine/main.js`, transferSize: 7000 }, OWN);
    assert.equal(log.read().apiBodies, 1980);
  });

  test('a stored log from before this round reads as 0 API bodies', () => {
    const storage = mem();
    storage.setItem('ttl.kiosklog.v1', JSON.stringify({ startedAt: '2026-12-01T00:00:00Z', bytes: { page: 1, script: 2, font: 3, api: 4 } }));
    const log = createKioskLog({ storage, now: () => 0 });
    assert.equal(log.read().apiBodies, 0);
  });
});

describe('REQ-202: page 910 and the README say what the byte figure covers', () => {
  const def = JSON.parse(read('pages', '910.json'));
  const state = {
    startedAt: '2026-12-01T00:30:00Z', visibleMs: 3600000, gapsIgnored: 0, turns: 5, fetches: { iss: { attempts: 3, failures: 0 } }, lastFailure: null,
    bytes: { page: 5000, script: 70000, font: 52000, api: 1900000 }, apiBodies: 18400, unmeasured: 3, reloads: 0, pauses: 0,
  };
  const rows = b => resolveBindings(def, b).rows.map(r => r.cells.map(c => c.ch).join(''));

  test('the total is site files only; API bodies are a separate, labelled row', () => {
    const t = rows(kioskLogBindings(state, Date.parse('2026-12-03T00:00:00Z'), { tzOffsetMin: 0 }));
    assert.match(t[10], /^ SITE FILES 127\.0 kB\s*$/);
    assert.match(t[12], /^ API BODIES 18\.4 kB\s*$/);
    assert.ok(!t.some(l => /DATA|1\.90 MB/.test(l)), 'the api transfer class is not in any total');
    const all = t.join('\n');
    assert.match(all, /SITE FILES: own page, js, font, JSON/);
    assert.match(all, /API BODIES: JSON text, uncompressed,\s+measured in script\. API sizes hidden\./);
  });

  test('the README says the same, and why the API transfers are unmeasured', () => {
    const r = read('README.md');
    assert.match(r, /"SITE FILES"/);
    assert.match(r, /the site's own files: the page, the scripts, the font and the page JSON/);
    assert.match(r, /API response sizes are not included/);
    assert.match(r, /Timing-Allow-Origin/);
    assert.match(r, /API bodies \(uncompressed, measured in script\)/);
  });
});

// ── REQ-204 ─────────────────────────────────────────────────────────────────

describe('REQ-204: calm placeholder', () => {
  test('an unresolved binding is four dim dots, the row stays 40 cells, and no ???? is drawn', () => {
    const page = { rows: [
      { fg: 'green', bg: 'black', cells: '  Seoul          {{Seoul_temp}} {{Seoul_cond}}' },
      { fg: 'white', bg: 'blue', cells: '{{a}}' },
      { fg: 'white', bg: 'black', cells: '  Seoul          {{Seoul_temp}}' },
    ] };
    const out = resolveBindings(page, { Seoul_temp: ' 12C' });
    for (const r of out.rows) assert.equal(r.cells.length, 40);
    const r0 = out.rows[0].cells;
    assert.equal(r0.map(c => c.ch).join('').slice(17, 21), ' 12C');
    const dots = r0.filter(c => c.ch === '\u00b7');
    assert.equal(dots.length, 4);
    assert.ok(dots.every(c => c.fg === 'blue' && c.bg === 'black'));
    assert.ok(out.rows[1].cells.filter(c => c.ch === '\u00b7').every(c => c.fg === 'cyan' && c.bg === 'blue'));
    assert.ok(out.rows[2].cells.every(c => c.fg === 'white'), 'a fully resolved row is not dimmed');
    assert.ok(!out.rows.some(r => r.cells.some(c => c.ch === '?')));
    assert.equal(resolveTemplate('{{x}}', {}), PLACEHOLDER);
  });

  test('every live page, loaded with no data, shows dots and no question marks', () => {
    for (const f of readdirSync(join(ROOT, 'pages')).filter(n => n.endsWith('.json'))) {
      const def = JSON.parse(read('pages', f));
      if (!def.source || def.source === 'meta') continue;
      const out = resolveBindings(def, {});
      const text = out.rows.map(r => r.cells.map(c => c.ch).join('')).join('\n');
      assert.doesNotMatch(text, /\?\?\?\?/, f);
      assert.ok(text.includes(PLACEHOLDER), `${f} shows the placeholder`);
      for (const r of out.rows) assert.equal(r.cells.length, 40);
    }
  });

  test('main.js and the MCP server use the exported placeholder, not a literal', () => {
    assert.doesNotMatch(read('engine', 'main.js'), /'\?\?\?\?'/);
    assert.doesNotMatch(read('engine', 'renderer.js').replace(/\/\*[\s\S]*?\*\//g, ''), /'\?\?\?\?'/);
    assert.match(read('tools', 'mcp', 'teletext-screen.mjs'), /fetchTime \? formatLocalTime\(fetchTime, \{ tzOffsetMin \}\) : PLACEHOLDER/);
  });
});

// ── REQ-205 ─────────────────────────────────────────────────────────────────

describe('REQ-205: credit line legible', () => {
  const css = read('style.css');
  const block = css.match(/#tt-credit\s*\{[^}]*\}/)[0];
  const lum = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  test('at least 15 px, text and link colours with at least 7:1 contrast on the page background', () => {
    const px = Number(/font-size:\s*(\d+(?:\.\d+)?)px/.exec(block)?.[1]);
    assert.ok(px >= 15, `font size ${px}px`);
    const text = /color:\s*(#[0-9a-f]{6})/i.exec(block)[1];
    const bg = /html, body \{[^}]*background:\s*(#[0-9a-f]{6})/.exec(css)[1];
    assert.ok(contrast(text, bg) >= 7, `text ${text} on ${bg}`);
    const cyan = /--tt-cyan:\s*(#[0-9a-f]{6})/i.exec(css)[1];
    assert.ok(contrast(cyan, bg) >= 7, `link ${cyan} on ${bg}`);
  });

  test('the reserved height holds two lines of that size, in the picture budget, in kiosk mode too', () => {
    const px = Number(/font-size:\s*(\d+(?:\.\d+)?)px/.exec(block)[1]);
    const lh = Number(/line-height:\s*([\d.]+)/.exec(block)[1]);
    const pad = [...block.matchAll(/padding:\s*([\d.]+)rem[^;]*?([\d.]+)rem;/g)][0];
    const reserved = Number(/--tt-credit-h:\s*([\d.]+)rem/.exec(css)[1]) * 16;
    assert.ok(reserved >= 2 * px * lh + (pad ? (Number(pad[1]) + Number(pad[2])) * 16 : 0) - 1, `reserved ${reserved}px`);
    assert.match(css, /body\.tt-kiosk #tt-bezel[^}]*var\(--tt-credit-h\)/);
    assert.ok(!/#tt-credit[^}]*(position:\s*(fixed|absolute)|overflow:\s*hidden)/.test(block), 'in the flow, never cut off');
  });
});

// ── REQ-206 ─────────────────────────────────────────────────────────────────

describe('REQ-206: wording', () => {
  test('page 300 and the README say world, M4.5 and above, not every earthquake', () => {
    const p = read('pages', '300.json');
    assert.match(p, /WORLD EARTHQUAKES M4\.5\+ 24H/);
    assert.match(p, /events worldwide, M4\.5\+/);
    assert.doesNotMatch(p, /events recorded/);
    const r = read('README.md');
    assert.match(r, /earthquakes of magnitude 4\.5 and above \(last 24 hours\)/);
    assert.doesNotMatch(r, /every earthquake|all earthquakes/i);
  });

  test('a live page is a page JSON plus an adapter; no sentence calls it one file', () => {
    const r = read('README.md');
    assert.match(r, /A static page is one JSON file in `pages\/`\. A live page is a page JSON plus a small adapter module in `sources\/`/);
    for (const [f, t] of [['README.md', r], ['SKILL.md', read('.kiro', 'skills', 'add-teletext-page', 'SKILL.md')], ['docs README', read('docs', 'kiro-sessions', 'README.md')]]) {
      for (const line of t.split('\n')) {
        if (/live page/i.test(line) && /\bone file\b|\bsingle file\b/i.test(line) && !/never one file/.test(line)) assert.fail(`${f}: ${line.slice(0, 120)}`);
      }
    }
  });
});

// ── Spec, counts ────────────────────────────────────────────────────────────

describe('the Records round is written spec-first', () => {
  const req = read('.kiro', 'specs', 'authentic-display', 'requirements.md');
  const tasks = read('.kiro', 'specs', 'authentic-display', 'tasks.md');

  test('REQ-197 to REQ-206 and T-155 to T-165 exist, and every task is ticked and cites defined requirements', () => {
    assert.match(req, /^## Records round \(2026-12-03\)/m);
    for (let n = 197; n <= 206; n++) assert.match(req, new RegExp(`^\\*\\*REQ-${n}\\*\\*`, 'm'), `REQ-${n}`);
    assert.match(tasks, /^## Records round \(2026-12-03\)/m);
    for (let n = 155; n <= 165; n++) assert.match(tasks, new RegExp(`^- \\[x\\] \\*\\*T-${n}\\*\\*`, 'm'), `T-${n}`);
  });
});
