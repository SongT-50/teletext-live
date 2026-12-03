/**
 * Trial round (2026-12-03), authentic-display REQ-249 to REQ-251 and the amendments to REQ-197 and REQ-198.
 * World earthquakes wording, fullscreen guidance, docs/TRIAL.md, transcripts of sessions 18 to 23.
 * No network.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const page = n => JSON.parse(read('pages', `${n}.json`));
const COLOURS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

function assertGrid(p) {
  assert.equal(p.rows.length, 24);
  for (const [i, r] of p.rows.entries()) {
    if (r.cells === '__rows__') continue; // the data slot, expanded by the engine
    assert.equal(Array.from(r.cells).length, 40, `row ${i}`);
    assert.ok(COLOURS.includes(r.fg) && COLOURS.includes(r.bg), `colours row ${i}`);
  }
}

describe('REQ-249: the earthquakes are the world\'s, and the board says so', () => {
  const p = page(300);

  test('title, double-height row and count row say world / worldwide; 40 x 24', () => {
    assert.equal(p.title, 'WORLD EARTHQUAKES');
    assert.equal(p.rows[1].doubleHeight, true);
    assert.match(p.rows[1].cells, /^ {3}WORLD EARTHQUAKES M4\.5\+ 24H {10}$/);
    assert.match(p.rows[2].cells, /\{\{count\}\} events worldwide, M4\.5\+ {4}$/);
    assert.doesNotMatch(JSON.stringify(p), /LAST 24H/);
    assertGrid(p);
  });

  test('the data slot, fragment, credit and source are unchanged', () => {
    assert.equal(p.source, 'earthquakes');
    assert.ok(p.rows.some(r => r.cells.trim() === '__rows__'));
    assert.equal(p.fragment.text, 'FRAGMENT 2/4: 9');
    assert.equal(p.credit[0].url, 'https://earthquake.usgs.gov/');
  });

  test('index: "300 World quakes" in slot 4, no slot moved', () => {
    const idx = page(100);
    const flat = idx.rows.slice(idx.listRows[0], idx.listRows[1] + 1).flatMap(r => [r.cells.slice(0, 20), r.cells.slice(20, 40)]);
    assert.equal(flat[3], '300 World quakes    '.replace(/^/, ' ').slice(0, 20).padEnd(20));
    assert.deepEqual(flat.filter(s => s.trim()).map(s => s.trim().slice(0, 3)),
      ['100', '101', '200', '300', '400', '500', '600', '900', '610', '910', '110', '920', '620', '621']);
    assert.doesNotMatch(JSON.stringify(idx), /300 Earthquakes/);
    assertGrid(idx);
  });

  test('the fallback index in engine/main.js and the README page table say the same', () => {
    assert.match(read('engine', 'main.js'), /'\s+300 World quakes\s+'/);
    assert.match(read('README.md'), /\| 300 \| World earthquakes M4\.5\+, last 24 h \|/);
  });
});

describe('REQ-250: use the browser\'s own fullscreen for a display that runs for days', () => {
  test('page 101: a fullscreen block, 40 x 24, old facts kept, no F5 or F6', () => {
    const p = page(101);
    assertGrid(p);
    const t = p.rows.map(r => r.cells).join('\n');
    assert.match(t, /F11/);
    assert.match(t, /Ctrl\+Cmd\+F/);
    assert.match(t, /FULLSCREEN/);
    assert.match(t, /reload/i);
    assert.match(t, /HOLD\s+\(key: h\)/);
    assert.match(t, /REVEAL\s+\(key: r\)/);
    assert.match(t, /F1-F4/);
    assert.match(t, /\?kiosk=1/);
    assert.match(t, /910 = log \(x x resets\)/);
    assert.match(t, /REVEAL also hides something else/);
    assert.doesNotMatch(t, /\bF[56]\b/);
    assert.ok(!t.includes('777'));
  });

  test('page 110: one fullscreen line, rows short enough, nothing else lost', () => {
    const p = page(110);
    assertGrid(p);
    const t = p.rows.map(r => r.cells).join('\n');
    assert.match(t, /Fullscreen: F11, Mac Ctrl\+Cmd\+F/);
    for (const [i, r] of p.rows.entries()) {
      if (i && !/[\u{1FB00}-\u{1FB3B}\u258C\u2590\u2588]/u.test(r.cells)) assert.ok(r.cells.trimEnd().length <= 38, `row ${i}`);
    }
    assert.match(t, /Can you bring it back\? See page 777/);
    assert.equal(p.rows[23].cells.trim(), '');
  });

  test('README kiosk section: the reason (user gesture), F11, Ctrl+Cmd+F, survives reloads', () => {
    const sec = read('README.md').split(/^## /m).find(s => s.startsWith('Kiosk mode')) ?? '';
    assert.match(sec, /F11/);
    assert.match(sec, /Ctrl\+Cmd\+F/);
    assert.match(sec, /user gesture/);
    assert.match(sec, /survives (a )?reload/);
  });

  test('the f key handler stays and the caption is not an operator help text', () => {
    assert.match(read('engine', 'main.js'), /requestFullscreen/);
    assert.doesNotMatch(read('engine', 'caption.js'), /F11/);
  });
});

describe('REQ-251: docs/TRIAL.md', () => {
  const t = existsSync(join(ROOT, 'docs', 'TRIAL.md')) ? read('docs', 'TRIAL.md') : '';

  test('it says what it is: one screen, one office in Daejeon, 3 to 4 December, not a deployment', () => {
    assert.match(t, /one screen/i);
    assert.match(t, /one office in Daejeon/);
    assert.match(t, /3 to 4 December/);
    assert.match(t, /not a deployment/i);
  });

  test('the five issues, each with a requirement id', () => {
    const sections = t.split(/^### /m).slice(1);
    assert.equal(sections.length, 5);
    const need = [[/F5/, /REQ-166/], [/2026-12-03T08:26:38Z/, /REQ-247/], [/local/i, /REQ-249/], [/fullscreen/i, /REQ-250/], [/auction/i, /REQ-229/]];
    for (const [i, [topic, id]] of need.entries()) {
      assert.match(sections[i], topic, `section ${i + 1} topic`);
      assert.match(sections[i], id, `section ${i + 1} id`);
      assert.match(sections[i], /Changed:/, `section ${i + 1} says what changed`);
    }
  });

  test('the reaction is quoted as reported, with its limits', () => {
    assert.match(t, /warm and old-fashioned/);
    assert.match(t, /"not like something an AI made, more like a game from childhood"/);
    assert.match(t, /one remark/i);
    assert.match(t, /not a survey/i);
  });

  test('no measured figure and no placeholder for one', () => {
    assert.match(t, /page 910/);
    assert.doesNotMatch(t, /TBD|TODO|XXX|FIXME|<fill|\[\s*\]|\?\?\?|placeholder/i);
    assert.doesNotMatch(t, /\b\d[\d,.]*\s*(hours?|page turns?|fetches|visitors|people)\b/i);
  });

  test('every requirement id it cites is defined in a requirements.md', () => {
    const defined = new Set();
    for (const s of readdirSync(join(ROOT, '.kiro', 'specs'))) {
      for (const m of read('.kiro', 'specs', s, 'requirements.md').matchAll(/\*\*REQ-(\d+)\*\*/g)) defined.add(Number(m[1]));
    }
    const ids = [...t.matchAll(/REQ-(\d+)/g)].map(m => Number(m[1]));
    assert.ok(ids.length >= 5);
    for (const id of ids) assert.ok(defined.has(id), `REQ-${id}`);
  });

  test('the notes section of docs/kiro-sessions/README.md points to it', () => {
    assert.match(read('docs', 'kiro-sessions', 'README.md'), /\[docs\/TRIAL\.md\]\(\.\.\/TRIAL\.md\)/);
  });
});

describe('REQ-197 and REQ-198 amended: sessions 18 to 23', () => {
  const TD = join(ROOT, 'docs', 'kiro-sessions', 'transcripts');
  const names = existsSync(TD) ? readdirSync(TD) : [];
  const idx = existsSync(TD) ? read('docs', 'kiro-sessions', 'transcripts', 'README.md') : '';
  const FILES = ['18_clock-transcripts.md', '18_clock-transcripts.log', '19_hook-matcher.md', '19_hook-matcher.log',
    '20_ide-record.md', '20_ide-record.log', '21_power-subagents.md', '21_power-subagents.timed.jsonl',
    '22_auction.md', '22_auction.timed.jsonl', '23_auction-fix.md', '23_auction-fix.timed.jsonl'];

  test('the twelve files are there and are named in the index', () => {
    for (const f of FILES) {
      assert.ok(names.includes(f), f);
      assert.ok(idx.includes(f.replace(/\.(md|log|timed\.jsonl)$/, '')), `${f} in index`);
    }
  });

  test('no personal name, e-mail, home path or token; the shortened paths are placeholders', () => {
    for (const f of FILES) {
      const x = read('docs', 'kiro-sessions', 'transcripts', f);
      assert.doesNotMatch(x, /samsung|AppData|[A-Za-z]:[\\/]+Users|[\w.+-]+@[\w-]+\.[a-z]{2,}/i, f);
    }
    assert.match(read('docs', 'kiro-sessions', 'transcripts', '18_clock-transcripts.md'), /<temp>\/transcripts2/);
  });

  test('the timed files are JSON lines with t, wall and line', () => {
    for (const f of FILES.filter(f => f.endsWith('.jsonl'))) {
      const lines = read('docs', 'kiro-sessions', 'transcripts', f).split(/\r?\n/).filter(Boolean);
      assert.ok(lines.length > 40, f);
      for (const l of lines) { const o = JSON.parse(l); assert.equal(typeof o.t, 'number'); assert.equal(typeof o.line, 'string'); assert.match(o.wall, /^\d\d:\d\d:\d\d$/); }
    }
  });

  test('index rows 18 to 23 and a truthful statement of what is not recorded', () => {
    for (const id of ['18', '19', '20', '21', '22', '23']) assert.match(idx, new RegExp(`^\\| ${id} \\| 2026-12-03 \\|`, 'm'), `row ${id}`);
    assert.match(idx, /first seven \(2026-12-01\), were not recorded/);
    assert.match(idx, /Session 24, .*is not recorded here either; it can only be added by a later commit/);
    assert.match(idx, /holds sessions 01 to 23 and no others/);
    assert.match(idx, /No sentence in this repository says that all prompts and outputs are recorded/);
    assert.doesNotMatch(idx, /Session 18, .*is not recorded/);
    assert.match(idx, /`<home>`/);
    assert.match(idx, /The six `\.timed\.jsonl` files keep/);
  });
});
