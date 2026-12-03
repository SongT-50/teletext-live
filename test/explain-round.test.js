/**
 * Round 3 (2026-12-03): the screen must explain itself. authentic-display REQ-207 to REQ-212.
 * Caption strip, ?caption sanitising, page 110, the next-page countdown, README and records.
 * No network.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { DEFAULT_CAPTION, CAPTION_MAX, parseCaption, nextLabel } from '../engine/caption.js';
import { createKiosk, DEFAULT_KIOSK_PAGES, normaliseKioskPages } from '../engine/kiosk.js';
import { parseDisplayOptions } from '../engine/display.js';
import { sextantsToBitmap } from '../engine/mosaic.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const q = v => '?kiosk=1&caption=' + v;

// ── REQ-208: parseCaption ──────────────────────────────────────────────────

describe('REQ-208: ?caption is decoded, cleaned and capped', () => {
  test('the default text is the agreed English sentence and is ASCII', () => {
    assert.equal(DEFAULT_CAPTION, 'Live public data, 1980s teletext style - pages turn by themselves - no login, no ads, no tracking');
    assert.match(DEFAULT_CAPTION, /^[\x20-\x7e]+$/);
    assert.equal(CAPTION_MAX, 120);
  });

  test('no parameter, an empty one and a blank one give the default', () => {
    assert.equal(parseCaption(''), DEFAULT_CAPTION);
    assert.equal(parseCaption('?kiosk=1'), DEFAULT_CAPTION);
    assert.equal(parseCaption('?caption='), DEFAULT_CAPTION);
    assert.equal(parseCaption('?caption=%20%20%09'), DEFAULT_CAPTION);
    assert.equal(parseCaption(undefined), DEFAULT_CAPTION);
    assert.equal(parseCaption(null), DEFAULT_CAPTION);
  });

  test('percent-encoded Korean is decoded and kept', () => {
    const ko = '실시간 공공 데이터 - 페이지는 저절로 넘어갑니다 - 로그인 없음, 광고 없음, 추적 없음';
    assert.equal(parseCaption(q(encodeURIComponent(ko))), ko);
    assert.equal(parseCaption('?caption=%EB%8C%80%EC%A0%84'), '대전');
  });

  test('control characters are removed', () => {
    assert.equal(parseCaption('?caption=a%00b%07c%1Bd%7Fe%C2%85f'), 'abcdef');
    assert.equal(parseCaption('?caption=line1%0Aline2%0D%0Aline3%09end'), 'line1line2line3end');
  });

  test('bidirectional override characters are removed', () => {
    const t = 'ab\u202Ecd\u2066ef\u2069\u200E\u200Fgh';
    assert.equal(parseCaption('?caption=' + encodeURIComponent(t)), 'abcdefgh');
  });

  test('runs of whitespace become one space and the ends are trimmed', () => {
    assert.equal(parseCaption('?caption=%20%20a%20%20%20b%20%20'), 'a b');
  });

  test('the cap is 120 code points, never inside a surrogate pair', () => {
    const long = 'x'.repeat(300);
    assert.equal(Array.from(parseCaption(q(long))).length, 120);
    const emoji = '😀'.repeat(130);
    const out = parseCaption(q(encodeURIComponent(emoji)));
    assert.equal(Array.from(out).length, 120);
    assert.equal(out, '😀'.repeat(120));
    const korean = '가'.repeat(150);
    assert.equal(parseCaption(q(encodeURIComponent(korean))), '가'.repeat(120));
    assert.equal(parseCaption(q('y'.repeat(120))).length, 120);
  });

  test('markup stays as plain characters (it is the caller\'s job to use textContent)', () => {
    const t = '<img src=x onerror=alert(1)>';
    assert.equal(parseCaption(q(encodeURIComponent(t))), t);
  });

  test('a malformed percent sequence does not throw', () => {
    assert.doesNotThrow(() => parseCaption('?caption=%E0%A4%A'));
    assert.equal(typeof parseCaption('?caption=%'), 'string');
  });

  test('the last of repeated parameters is not special: the first wins, as URLSearchParams.get does', () => {
    assert.equal(parseCaption('?caption=one&caption=two'), 'one');
  });
});

describe('REQ-210: nextLabel', () => {
  test('format, rounding up, floor at zero, upper-case title, missing title', () => {
    assert.equal(nextLabel({ page: 300, title: 'WORLD EARTHQUAKES', seconds: 12 }), 'next: 300 WORLD EARTHQUAKES in 12 s');
    assert.equal(nextLabel({ page: 300, title: 'world earthquakes', seconds: 11.2 }), 'next: 300 WORLD EARTHQUAKES in 12 s');
    assert.equal(nextLabel({ page: 400, title: 'CURRENCY RATES', seconds: -3 }), 'next: 400 CURRENCY RATES in 0 s');
    assert.equal(nextLabel({ page: 400, seconds: 5 }), 'next: 400 in 5 s');
    assert.equal(nextLabel({ page: 400, title: '', seconds: 5 }), 'next: 400 in 5 s');
    assert.equal(nextLabel({ page: 400, title: null, seconds: NaN }), 'next: 400 in 0 s');
  });

  test('a long title is cut to 24 code points', () => {
    const s = nextLabel({ page: 610, title: 'A'.repeat(60), seconds: 1 });
    assert.equal(s, 'next: 610 ' + 'A'.repeat(24) + ' in 1 s');
  });
});

// ── REQ-210: kiosk deadline and next page ─────────────────────────────────

describe('REQ-210: the kiosk exposes next() and dueAt()', () => {
  function make() {
    let t = 1_000_000;
    let cur = 100;
    const timers = [];
    const k = createKiosk({
      pages: [100, 110, 200], rotateMs: 20_000, pauseMs: 60_000,
      now: () => t, navigate: p => { cur = p; }, current: () => cur,
      registerTimer: id => id, setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: () => {},
    });
    return { k, advance: ms => { t += ms; }, set: p => { cur = p; } };
  }

  test('dueAt is null before arm, then now + rotateMs; next follows the list', () => {
    const { k, advance } = make();
    assert.equal(k.dueAt(), null);
    k.arm();
    assert.equal(k.dueAt(), 1_020_000);
    assert.equal(k.next(), 110);
    advance(5000);
    assert.equal(k.dueAt(), 1_020_000);
  });

  test('next wraps and handles a page that is not in the list', () => {
    const { k, set } = make();
    set(200);
    assert.equal(k.next(), 100);
    set(555);
    assert.equal(k.next(), 100);
  });

  test('interact moves the deadline to the end of the pause', () => {
    const { k, advance } = make();
    k.arm();
    advance(1000);
    k.interact();
    assert.equal(k.dueAt(), 1_061_000);
  });
});

// ── REQ-207: layout, class names, no animation ────────────────────────────

describe('REQ-207: caption strip layout', () => {
  const html = read('index.html');
  const css = read('style.css');

  test('index.html: the strip is after the frame, before the credit, outside the grid, with text and next elements', () => {
    const iFrameEnd = html.indexOf('<footer id="tt-credit"');
    const iCap = html.indexOf('id="tt-caption"');
    assert.ok(iCap > 0 && iCap < iFrameEnd, 'caption before credit');
    assert.ok(iCap > html.indexOf('id="tt-controls"'), 'caption after the frame content');
    assert.ok(iCap > html.indexOf('id="tt-grid"') + 40, 'caption not inside the grid element');
    assert.match(html, /id="tt-caption"[^>]*class="tt-caption"|class="tt-caption"[^>]*id="tt-caption"/);
    assert.match(html, /id="tt-caption-text"[^>]*class="tt-caption-text"|class="tt-caption-text"[^>]*id="tt-caption-text"/);
    assert.match(html, /id="tt-next"[^>]*class="tt-caption-next"|class="tt-caption-next"[^>]*id="tt-next"/);
    assert.match(html, /id="tt-next"[^>]*aria-live="off"|aria-live="off"[^>]*id="tt-next"/);
    assert.ok(!/<script(?![^>]*\bsrc=)/.test(html), 'no inline script');
  });

  test('index.html: the caption element has no text of its own (the default comes from engine/caption.js)', () => {
    const m = /<div id="tt-caption"[\s\S]*?<\/div>/.exec(html);
    assert.ok(m);
    assert.ok(!/Live public data/.test(m[0]));
  });

  const block = sel => {
    const re = new RegExp(sel.replace(/[.#]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'g');
    return [...css.matchAll(re)].map(m => m[1]).join('\n');
  };

  test('style.css: hidden outside kiosk, shown in kiosk, 28 px system font, high contrast', () => {
    assert.match(css, /--tt-caption-h:\s*0px/);
    assert.match(css, /body\.tt-kiosk\s*\{[^}]*--tt-caption-h:\s*108px/);
    assert.match(block('.tt-caption'), /display:\s*none/);
    assert.match(block('body.tt-kiosk .tt-caption'), /display:\s*block/);
    const text = block('.tt-caption-text');
    assert.match(text, /font-size:\s*28px/);
    assert.match(text, /font-family:\s*system-ui/);
    assert.match(text, /Malgun Gothic/);
    assert.ok(!/bedstead|--tt-font/i.test(text), 'not the teletext typeface');
    assert.match(text, /line-clamp:\s*2/);
    assert.match(block('.tt-caption'), /color:\s*#fff/i);
    assert.match(block('.tt-caption'), /background:\s*#000/i);
  });

  test('style.css: the picture budget and the kiosk frame subtract the caption height', () => {
    const kioskBezel = block('body.tt-kiosk #tt-bezel');
    assert.match(kioskBezel, /--tt-credit-h\)[^;]*\n?[^;]*--tt-caption-h|--tt-caption-h[^;]*--tt-credit-h/);
    assert.equal((kioskBezel.match(/--tt-caption-h/g) || []).length, 2, 'vh and dvh lines');
    assert.match(block('body.tt-kiosk #tt-frame'), /--tt-caption-h/);
    // the strip is not position:absolute or fixed, so it cannot overlap the picture
    assert.ok(!/position:\s*(absolute|fixed)/.test(block('.tt-caption') + block('.tt-caption-text') + block('.tt-caption-next')));
  });

  test('style.css: the caption strip declares no animation and no transition (prefers-reduced-motion needs no case)', () => {
    const all = block('.tt-caption') + block('.tt-caption-text') + block('.tt-caption-next') + block('body.tt-kiosk .tt-caption');
    assert.ok(!/animation|transition/.test(all));
  });

  test('the next-page line is at least 20 px and light on black', () => {
    const n = block('.tt-caption-next');
    const px = Number(/font-size:\s*(\d+)px/.exec(n)?.[1]);
    assert.ok(px >= 20, `font ${px}`);
    assert.match(n, /color:\s*#e8e8e8/i);
  });
});

// ── REQ-208: textContent only ─────────────────────────────────────────────

describe('REQ-208: the caption is written as plain text', () => {
  const main = read('engine', 'main.js');

  test('main.js writes caption and next line with textContent and reads the parameter only in kiosk mode', () => {
    assert.match(main, /tt-caption-text/);
    assert.match(main, /\.textContent\s*=\s*parseCaption\(/);
    assert.match(main, /\.textContent\s*=\s*/);
    assert.match(main, /if \(opts\.kiosk\) initKiosk\(\)/);
    assert.match(main, /parseCaption\(window\.location\.search\)/);
  });

  test('no engine file passes caption or next text to innerHTML, outerHTML or insertAdjacentHTML', () => {
    for (const f of readdirSync(join(ROOT, 'engine')).filter(n => n.endsWith('.js'))) {
      const src = read('engine', f);
      for (const line of src.split('\n')) {
        if (/caption|tt-next|nextLabel/i.test(line)) {
          assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(line), `${f}: ${line.trim()}`);
        }
      }
    }
    assert.ok(!/innerHTML|insertAdjacentHTML/.test(read('engine', 'caption.js')));
  });

  test('caption.js is pure: no imports, no DOM', () => {
    const src = read('engine', 'caption.js');
    assert.ok(!/^\s*import\b/m.test(src));
    assert.ok(!/\b(document|window|localStorage)\b/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')));
  });

  test('display options still parse kiosk from the same query string', () => {
    assert.equal(parseDisplayOptions('?kiosk=1&caption=%EB%8C%80').kiosk, true);
  });
});

// ── REQ-209: page 110 ─────────────────────────────────────────────────────

describe('REQ-209: page 110 WHAT IS THIS SCREEN?', () => {
  const page = JSON.parse(read('pages', '110.json'));
  const idx = JSON.parse(read('pages', '100.json'));
  const COLOURS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
  const text = page.rows.map(r => r.cells).join('\n');

  test('static, 24 rows of 40 characters, palette colours only', () => {
    assert.equal(page.page, 110);
    assert.equal(page.title, 'WHAT IS THIS SCREEN?');
    assert.equal(page.source, undefined);
    assert.equal(page.credit, undefined);
    assert.equal(page.rows.length, 24);
    for (const [i, r] of page.rows.entries()) {
      assert.equal(Array.from(r.cells).length, 40, `row ${i}`);
      assert.ok(COLOURS.includes(r.fg), `fg row ${i}`);
      assert.ok(COLOURS.includes(r.bg), `bg row ${i}`);
    }
  });

  test('it has the double-height title, the three statements, the address, the instruction and the dead-channel line', () => {
    assert.equal(page.rows[1].doubleHeight, true);
    assert.match(page.rows[1].cells, /WHAT IS THIS SCREEN\?/);
    assert.match(text, /It shows live public data\./);
    assert.match(text, /Public sources, named on every page\./);
    assert.match(text, /No login\. No ads\. No tracking\./);
    const addr = page.rows.find(r => /songt-50\.github\.io\/teletext-live/.test(r.cells));
    assert.ok(addr, 'site address');
    assert.equal(addr.doubleHeight, true);
    assert.match(text, /Type three digits to change page\./);
    assert.match(text, /One channel is off the air\./);
    assert.match(text, /Can you bring it back\? See page 777/);
  });

  test('lines are short enough to read from across a room (text rows at most 38 characters)', () => {
    for (const [i, r] of page.rows.entries()) {
      if (i === 0) continue;
      assert.ok(r.cells.trimEnd().length <= 38 || /[\u{1FB00}-\u{1FB3B}\u258C\u2590\u2588]/u.test(r.cells), `row ${i}: ${r.cells.trimEnd().length}`);
    }
  });

  test('the mosaic motif is made of sextant characters that round-trip through mosaic.js', () => {
    const rows = page.rows.filter(r => /[\u{1FB00}-\u{1FB3B}\u258C\u2590\u2588]/u.test(r.cells) && r.fg === 'magenta');
    assert.ok(rows.length >= 2 && rows.length <= 3, `${rows.length} motif rows`);
    const bmp = sextantsToBitmap(rows.map(r => r.cells));
    assert.equal(bmp.length, rows.length * 3);
    assert.ok(bmp.flat().some(Boolean));
  });

  test('it does not reveal the restore code or a fragment', () => {
    for (const w of ['restore code', 'fragment', 'RESTORE']) assert.ok(!text.includes(w), w);
  });

  test('index entry: first free slot, in the list rows, and the existing slots did not move', () => {
    const flat = idx.rows.slice(idx.listRows[0], idx.listRows[1] + 1).flatMap(r => [r.cells.slice(0, 20), r.cells.slice(20, 40)]);
    assert.ok(flat.some(s => /^ 110 What is this\?\s*$/.test(s)), '110 listed');
    const used = flat.filter(s => s.trim()).map(s => s.trim().slice(0, 3));
    assert.deepEqual(used.slice(0, 10), ['100', '101', '200', '300', '400', '500', '600', '900', '610', '910']);
    assert.equal(used[10], '110');
    assert.equal(used[11], '920'); // slot 12, added in Round 4
    assert.deepEqual(used.slice(12), ['620', '621']); // slots 13 and 14, added in Rules round 3
    assert.equal(used.length, 14);
  });

  test('kiosk rotation: 110 is first after 100, 910/777/778 are not in it, and the engine default agrees', () => {
    assert.deepEqual(idx.kiosk, [100, 110, 200, 300, 400, 500, 600, 610, 620, 621]);
    assert.deepEqual([...DEFAULT_KIOSK_PAGES], [100, 110, 200, 300, 400, 500]);
    assert.deepEqual(normaliseKioskPages(idx.kiosk), idx.kiosk);
  });

  test('the validator passes with 16 page files', () => {
    const r = spawnSync(process.execPath, ['tools/validate-pages.mjs'], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /16/);
  });
});

// ── REQ-211, REQ-212: README and records ──────────────────────────────────

describe('REQ-211: README documents the caption', () => {
  const readme = read('README.md');
  const kiosk = readme.split('## Kiosk mode')[1].split('\n## ')[0];

  test('the kiosk section covers ?caption, the cap, plain text, page 110, the countdown', () => {
    assert.match(kiosk, /\?caption=/);
    assert.match(kiosk, /120/);
    assert.match(kiosk, /plain text/);
    assert.match(kiosk, /110/);
    assert.match(kiosk, /next: 300 WORLD EARTHQUAKES in 12 s/);
    assert.match(kiosk, /Live public data, 1980s teletext style/);
  });

  test('a Korean example URL is given percent-encoded and decoded, and the two agree', () => {
    const m = /\?kiosk=1&caption=(%[0-9A-F]{2}[^\s`)]*)/.exec(kiosk);
    assert.ok(m, 'encoded example');
    const decoded = decodeURIComponent(m[1]);
    assert.match(decoded, /[가-힣]/);
    assert.ok(kiosk.includes(decoded), 'decoded caption shown in the README');
    assert.equal(parseCaption('?caption=' + m[1]), decoded);
  });

  test('the page table lists 110', () => {
    assert.match(readme, /^\| 110 \| /m);
  });
});

describe('REQ-212: Round 3 is written spec-first and counted', () => {
  const req = read('.kiro', 'specs', 'authentic-display', 'requirements.md');
  const tasks = read('.kiro', 'specs', 'authentic-display', 'tasks.md');

  test('REQ-207 to REQ-212 and T-166 to T-173 exist; every task is ticked with a result and cites a defined requirement', () => {
    assert.match(req, /^# Round 3 \(2026-12-03\): the screen must explain itself/m);
    for (let n = 207; n <= 212; n++) assert.match(req, new RegExp(`^\\*\\*REQ-${n}\\*\\*`, 'm'), `REQ-${n}`);
    const section = tasks.split('## Round 3 (2026-12-03)')[1].split('\n## ')[0];
    assert.ok(section);
    const lines = section.split('\n').filter(l => /^- \[[ x]\] \*\*T-/.test(l));
    assert.equal(lines.length, 8);
    for (let n = 166; n <= 173; n++) assert.match(section, new RegExp(`^- \\[x\\] \\*\\*T-${n}\\*\\*`, 'm'), `T-${n}`);
    assert.equal((section.match(/^\s+Result 2026-12-03:/gm) || []).length, 8, 'each task states a result');
    const cited = new Set();
    for (const x of section.matchAll(/REQ-(\d+)(?: to REQ-(\d+))?/g)) {
      for (let n = Number(x[1]); n <= Number(x[2] ?? x[1]); n++) cited.add(n);
    }
    for (let n = 207; n <= 212; n++) assert.ok(cited.has(n), `REQ-${n} cited`);
  });

  test('the design has a Round 3 section', () => {
    assert.match(read('.kiro', 'specs', 'authentic-display', 'design.md'), /^# Round 3 \(2026-12-03\): the screen must explain itself/m);
  });

  test('the steering files name page 110, the caption helper and this test file', () => {
    assert.match(read('.kiro', 'steering', 'product.md'), /\| 110\s+\|/);
    const s = read('.kiro', 'steering', 'structure.md');
    assert.match(s, /110\.json/);
    assert.match(s, /caption\.js/);
    assert.match(s, /explain-round\.test\.js/);
    assert.match(read('.kiro', 'steering', 'tech.md'), /caption strip/i);
  });
});
