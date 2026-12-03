/**
 * test/authentic-display.test.js
 * Authentic display spec (.kiro/specs/authentic-display): REQ-130..REQ-152.
 * Font, renderer code points, masthead, sextant map, sextant static, frame and
 * scaler, header roll, flash timing, CRT overlay, kiosk mode, wording, records.
 */

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { enforceRowCells, resolveBindings } from '../engine/renderer.js';
import { sextantPattern, sextantsToBitmap, bitmapToSextants } from '../engine/mosaic.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const css = read('style.css');
const html = read('index.html');
const mainSrc = read('engine', 'main.js');
const page = n => JSON.parse(read('pages', `${n}.json`));
const noComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const block = (selector) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = noComments(css).match(new RegExp(`(^|\\n|\\})\\s*${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[2] : null;
};
const isSextant = ch => sextantPattern(ch) !== -1;

// ── REQ-130: self-hosted font ──────────────────────────────────────────

test('REQ-130: Bedstead font files and licence are shipped', () => {
  const otf = readFileSync(join(ROOT, 'fonts', 'bedstead.otf'));
  assert.equal(otf.subarray(0, 4).toString('latin1'), 'OTTO', 'otf is a CFF OpenType file');
  assert.ok(otf.includes(Buffer.from('Version 3.261', 'utf16le').swap16()) || otf.includes('Version 3.261'),
    'otf carries version 3.261');
  const lic = read('fonts', 'LICENSE-bedstead.txt');
  assert.match(lic, /CC0-1\.0/);
  assert.match(lic, /https:\/\/bjh21\.me\.uk\/bedstead\//);
  if (existsSync(join(ROOT, 'fonts', 'bedstead.woff2'))) {
    const w = readFileSync(join(ROOT, 'fonts', 'bedstead.woff2'));
    assert.equal(w.subarray(0, 4).toString('latin1'), 'wOF2');
    assert.match(lic, /woff2/i);
  }
});

test('REQ-130: @font-face lists woff2 first, weight 400, font-display block', () => {
  const ff = block('@font-face');
  assert.ok(ff, '@font-face block exists');
  assert.match(ff, /font-family:\s*"Bedstead"/);
  assert.match(ff, /font-weight:\s*400/);
  assert.match(ff, /font-style:\s*normal/);
  assert.match(ff, /font-display:\s*block/);
  const woff2 = ff.indexOf('fonts/bedstead.woff2');
  const otf = ff.indexOf('fonts/bedstead.otf');
  assert.ok(otf > -1, 'otf listed');
  if (existsSync(join(ROOT, 'fonts', 'bedstead.woff2'))) assert.ok(woff2 > -1 && woff2 < otf, 'woff2 before otf');
  assert.ok(!/https?:\/\//.test(noComments(css)), 'no third-party URL in style.css');
});

test('REQ-130: no synthetic bold anywhere, grid uses weight 400', () => {
  assert.match(block('#tt-grid'), /font-weight:\s*400/);
  assert.ok(!/font-weight:\s*(bold|[5-9]00)/.test(noComments(css)), 'no bold weights in style.css');
});

test('REQ-130: index.html preloads the font from the same origin', () => {
  const link = html.match(/<link[^>]+rel="preload"[^>]*>/);
  assert.ok(link, 'preload link exists');
  assert.match(link[0], /href="fonts\/bedstead\.(woff2|otf)"/);
  assert.match(link[0], /as="font"/);
  assert.match(link[0], /crossorigin/);
});

// ── REQ-131: scaler ────────────────────────────────────────────────────

test('REQ-131: computeScale fills the 4:3 box exactly, separately in X and Y', async () => {
  const { computeScale } = await import('../engine/scaler.js');
  const natural = { naturalW: 40 * 0.6 * 16, naturalH: 24 * 16 }; // Bedstead: 1ch = 0.6 em
  for (const boxW of [320, 800, 1440, 2560]) {
    const boxH = boxW * 3 / 4;
    const { sx, sy } = computeScale({ boxW, boxH, ...natural });
    assert.ok(Math.abs(sx * natural.naturalW - boxW) < 1e-6);
    assert.ok(Math.abs(sy * natural.naturalH - boxH) < 1e-6);
    // A cell on screen is 0.8 as wide as it is tall, as on a 4:3 set.
    const cellW = (natural.naturalW / 40) * sx;
    const cellH = (natural.naturalH / 24) * sy;
    assert.ok(Math.abs(cellW / cellH - 0.8) < 1e-9);
  }
  // A wider fallback font still fills the box (40 columns, never clipped).
  const fb = computeScale({ boxW: 800, boxH: 600, naturalW: 40 * 0.55 * 16, naturalH: 24 * 16 });
  assert.ok(Math.abs(fb.sx * 40 * 0.55 * 16 - 800) < 1e-6);
  assert.equal(computeScale({ boxW: 800, boxH: 600, naturalW: 0, naturalH: 384 }), null);
  assert.equal(computeScale({ boxW: 0, boxH: 0, naturalW: 384, naturalH: 384 }), null);
});

test('REQ-131: scaler measures layout sizes, re-measures on font load, never sizes the picture box', () => {
  const src = noComments(read('engine', 'scaler.js'));
  assert.match(src, /offsetWidth/);
  assert.match(src, /document\.fonts/);
  assert.ok(!/wrapperEl\.style\.(width|height)/.test(src), 'picture size comes from CSS only');
  assert.match(block('#tt-grid'), /width:\s*calc\(var\(--tt-cols\) \* 1ch\)/);
});

// ── REQ-133: renderer and code points ──────────────────────────────────

test('REQ-133: string rows are split by code point, so a sextant is one cell', () => {
  const sext = '\u{1FB00}\u{1FB3B}\u258C\u2590\u2588';
  const long = sext.repeat(9); // 45 code points, 81 UTF-16 units
  const cells = enforceRowCells(long);
  assert.equal(cells.length, 40);
  cells.forEach(c => assert.equal([...c.ch].length, 1));
  assert.equal(cells.map(c => c.ch).join(''), [...long].slice(0, 40).join(''));
  const short = enforceRowCells('\u{1FB0F}'.repeat(10) + 'ABC');
  assert.equal(short.length, 40);
  assert.equal(short[10].ch, 'A');
  assert.equal(short[39].ch, ' ');
});

test('REQ-133: renderPage marks sextant cells as block graphics', async () => {
  const made = [];
  globalThis.document = {
    createElement() {
      const el = { dataset: {}, children: [], attrs: {}, textContent: '', className: '',
        appendChild(c) { this.children.push(c); }, setAttribute(k, v) { this.attrs[k] = v; } };
      made.push(el);
      return el;
    },
  };
  const { renderPage } = await import('../engine/renderer.js');
  const grid = { children: [], appendChild(c) { this.children.push(c); }, set innerHTML(_) { this.children = []; } };
  renderPage(resolveBindings({ page: 100, rows: [{ cells: '\u{1FB00}\u258C\u2590A' }] }), grid);
  const row = grid.children[0].children;
  assert.equal(row.length, 40);
  assert.equal(row[0].dataset.block, 'true');
  assert.equal(row[1].dataset.block, 'true');
  assert.equal(row[2].dataset.block, 'true');
  assert.equal(row[3].dataset.block, undefined);
  delete globalThis.document;
});

// ── REQ-134: page 100 masthead ─────────────────────────────────────────

/** 5 x 7 letter shapes, the same ones used to draw the masthead. */
const GLYPHS = {
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  V: ['#...#', '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

function mastheadBitmap(text = 'TELETEXT LIVE', width = 80, height = 9) {
  const textW = text.length * 6 - 1;
  const x0 = Math.floor((width - textW) / 2);
  const y0 = 1;
  const bmp = Array.from({ length: height }, () => Array(width).fill(0));
  [...text].forEach((ch, i) => {
    GLYPHS[ch].forEach((line, y) => {
      [...line].forEach((p, x) => { if (p === '#') bmp[y0 + y][x0 + i * 6 + x] = 1; });
    });
  });
  return bmp;
}

test('REQ-134: page 100 rows 1-3 are a sextant masthead that spells TELETEXT LIVE', () => {
  const p = page(100);
  const rows = p.rows.slice(1, 4).map(r => r.cells);
  rows.forEach((r, i) => {
    assert.equal(typeof r, 'string');
    assert.equal([...r].length, 40, `masthead row ${i + 1}`);
    [...r].forEach(ch => assert.ok(isSextant(ch), `row ${i + 1}: not a sextant U+${ch.codePointAt(0).toString(16)}`));
  });
  assert.deepEqual(sextantsToBitmap(rows), mastheadBitmap());
  assert.deepEqual(rows, bitmapToSextants(mastheadBitmap()));
  p.rows.slice(1, 4).forEach(r => assert.ok(!r.doubleHeight));
});

test('REQ-134: page 100 still lists every page and keeps the P777 line', () => {
  const p = page(100);
  assert.equal(p.rows.length, 24);
  const text = p.rows.map(r => r.cells).join('\n');
  for (const n of [101, 200, 300, 400, 500, 600, 900]) assert.match(text, new RegExp(`\\b${n}\\b`));
  assert.ok(p.rows[p.lostLine].cells.includes('P777 ......... NO SIGNAL'));
  // Two-column list in rows 8-15 (REQ-158); the P777 row sits directly below it and is not part of it.
  assert.deepEqual(p.listRows, [8, 15]);
  assert.equal(p.lostLine, p.listRows[1] + 1);
});

// ── REQ-135: page 500 sextant world map ────────────────────────────────

function mockIss(lat, lon) {
  globalThis.fetch = async () => ({ ok: true, status: 200,
    json: async () => ({ latitude: lat, longitude: lon, altitude: 420, velocity: 27600 }) });
}

test('REQ-135: land bitmap is 80 x 36 and puts land and sea in the right places', async () => {
  const { LAND_BITMAP } = await import('../sources/iss.js');
  assert.equal(LAND_BITMAP.length, 36);
  LAND_BITMAP.forEach(r => assert.match(r, /^[#.]{80}$/));
  const at = (lat, lon) => LAND_BITMAP[Math.floor((90 - lat) / 5)][Math.floor((lon + 180) / 4.5)] === '#';
  for (const [name, lat, lon] of [['Germany', 51, 10], ['Brazil', -10, -55], ['Australia', -25, 134],
    ['India', 22, 79], ['Kansas', 38, -98], ['Sahara', 23, 10], ['Siberia', 62, 100], ['Antarctica', -85, 0]]) {
    assert.ok(at(lat, lon), `${name} is land`);
  }
  for (const [name, lat, lon] of [['Mid Pacific', 0, -150], ['South Atlantic', -30, -15],
    ['Indian Ocean', -20, 75], ['North Atlantic', 40, -40]]) {
    assert.ok(!at(lat, lon), `${name} is sea`);
  }
  const land = LAND_BITMAP.join('').split('').filter(c => c === '#').length / (80 * 36);
  assert.ok(land > 0.2 && land < 0.45, `land share ${land}`);
});

test('REQ-135: latLonToCell uses 12 rows of 15 degrees and 40 columns of 9 degrees', async () => {
  const { latLonToCell } = await import('../sources/iss.js');
  assert.deepEqual(latLonToCell(0, 0), { row: 6, col: 20 });
  assert.deepEqual(latLonToCell(90, -180), { row: 0, col: 0 });
  assert.deepEqual(latLonToCell(-90, 180), { row: 11, col: 39 });
  assert.deepEqual(latLonToCell(51.5, -0.1), { row: 2, col: 19 });
  assert.deepEqual(latLonToCell(-33.9, 151.2), { row: 8, col: 36 });
  assert.deepEqual(latLonToCell(200, 999), { row: 0, col: 39 });
});

test('REQ-135: __mapRows__ is 12 sextant rows of 40 cells with one flashing marker', async () => {
  const { fetch: fetchIss, LAND_BITMAP, latLonToCell } = await import('../sources/iss.js');
  for (const [lat, lon] of [[0, 0], [51.5, -0.1], [-51.6, 170], [10, -179.9]]) {
    mockIss(lat, lon);
    const res = await fetchIss();
    assert.ok(!res.error);
    const rows = JSON.parse(res.bindings.__mapRows__);
    assert.equal(rows.length, 12);
    const { row: mr, col: mc } = latLonToCell(lat, lon);
    const markers = [];
    rows.forEach((r, y) => {
      assert.ok(Array.isArray(r.cells));
      assert.equal(r.cells.length, 40);
      r.cells.forEach((c, x) => {
        assert.equal([...c.ch].length, 1);
        if (c.flash) markers.push([y, x, c]);
        else {
          assert.equal(c.fg, 'green');
          assert.equal(c.bg, 'blue');
          assert.ok(isSextant(c.ch));
        }
      });
      const plain = res.bindings[`mapRow${y}`];
      assert.equal([...plain].length, 40, `mapRow${y}`);
    });
    assert.equal(markers.length, 1);
    const [y, x, cell] = markers[0];
    assert.deepEqual([y, x], [mr, mc]);
    assert.deepEqual({ ch: cell.ch, fg: cell.fg, bg: cell.bg }, { ch: '\u2588', fg: 'white', bg: 'red' });
    // The non-marker cells read back as the land bitmap.
    const strings = rows.map(r => r.cells.map(c => (c.flash ? ' ' : c.ch)).join(''));
    const bmp = sextantsToBitmap(strings);
    for (let py = 0; py < 36; py++) {
      for (let px = 0; px < 80; px++) {
        if (Math.floor(py / 3) === mr && Math.floor(px / 2) === mc) continue;
        assert.equal(bmp[py][px], LAND_BITMAP[py][px] === '#' ? 1 : 0, `pixel ${px},${py}`);
      }
    }
  }
});

test('REQ-135: page 500 has 12 map slots and keeps fragment, source and timestamp', () => {
  const p = page(500);
  const slots = p.rows.map(r => r.cells.match(/^\{\{mapRow(\d+)\}\}$/)?.[1]).filter(Boolean).map(Number);
  assert.deepEqual(slots, [...Array(12).keys()]);
  const first = p.rows.findIndex(r => r.cells === '{{mapRow0}}');
  for (let i = 0; i < 12; i++) assert.equal(p.rows[first + i].cells, `{{mapRow${i}}}`, 'slots are consecutive');
  assert.equal(p.fragment.row, 7);
  assert.equal(p.rows[7].cells.trim(), '');
  assert.ok(p.rows.some(r => r.cells.includes('api.wheretheiss.at')));
  assert.ok(p.rows.some(r => r.cells.includes('{{fetchTime}}')));
  const legend = p.rows.find(r => r.cells.includes('World Map'));
  assert.ok(legend.cells.includes('flashing block'));
});

// ── REQ-136: page 777 static ───────────────────────────────────────────

test('REQ-136: 777 noise and restore sweep are sextant cells in dim colours, 22 x 40', async () => {
  const { makeNoise, sweepNoise, composeNoisePage } = await import('../engine/lost-view.js');
  let s = 7;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const noise = makeNoise(rng);
  assert.equal(noise.length, 22);
  let nonBlank = 0;
  for (const row of noise) {
    assert.equal(row.length, 40);
    for (const c of row) {
      assert.ok(isSextant(c.ch));
      assert.ok(['blue', 'cyan'].includes(c.fg));
      assert.equal(c.bg, 'black');
      assert.equal(c.decor, true);
      if (c.ch !== ' ' && c.ch !== '\u2588') nonBlank++;
    }
  }
  assert.ok(nonBlank > 22 * 40 * 0.8, 'mostly partial patterns, not full blocks');
  for (let f = 0; f <= 15; f++) {
    const rows = sweepNoise(f, 15, rng);
    assert.equal(rows.length, 22);
    rows.forEach(r => { assert.equal(r.length, 40); r.forEach(c => assert.ok(isSextant(c.ch))); });
    const cleared = Math.floor((f / 15) * 22);
    rows.slice(0, cleared).forEach(r => assert.ok(r.every(c => c.ch === ' ')));
  }
  assert.ok(sweepNoise(15, 15, rng).every(r => r.every(c => c.ch === ' ')));
  const pageObj = resolveBindings(composeNoisePage(777, noise, [], { red: 100 }));
  assert.equal(pageObj.rows.length, 24);
  pageObj.rows.forEach(r => assert.equal(r.cells.length, 40));
});

// ── REQ-137 / REQ-138: frame and layout ────────────────────────────────

test('REQ-137: picture is a 4:3 box in a bezel, sized from the viewport height', () => {
  assert.match(html, /id="tt-bezel"[\s\S]*id="tt-grid-wrapper"[\s\S]*id="tt-grid"/);
  const wrap = block('#tt-grid-wrapper');
  assert.match(wrap, /aspect-ratio:\s*4\s*\/\s*3/);
  assert.match(wrap, /width:\s*var\(--tt-pw\)/);
  assert.match(wrap, /overflow:\s*hidden/);
  assert.ok(block('#tt-bezel'), '#tt-bezel styled');
  assert.match(css, /--tt-pw:\s*min\([\s\S]*?100dvh[\s\S]*?4\s*\/\s*3[\s\S]*?\)/);
  assert.match(css, /@media \(max-width: 680px\), \(max-aspect-ratio: 5\/4\)\s*\{[\s\S]*?flex-direction:\s*column/);
});

test('REQ-138: keys are at least 44 px and fastext labels never wrap', () => {
  for (const sel of ['.tt-digit,\n.tt-btn', '.tt-fastext-key']) {
    const b = block(sel) ?? block(sel.replace('\n', ' '));
    assert.ok(b, sel);
    assert.ok(Number(b.match(/min-height:\s*(\d+)px/)[1]) >= 44, sel);
  }
  assert.match(block('.tt-fastext-key'), /white-space:\s*nowrap/);
  assert.match(html, /id="btn-crt"[^>]*class="[^"]*tt-btn/);
});

// ── REQ-139 / REQ-140: header roll ─────────────────────────────────────

test('REQ-139: rollNumber steps through 100..999 and wraps', async () => {
  const { rollNumber } = await import('../engine/seek.js');
  assert.equal(rollNumber(300, 0), 301);
  assert.equal(rollNumber(300, 5), 306);
  assert.equal(rollNumber(999, 0), 100);
  assert.equal(rollNumber(998, 3), 102);
  for (let i = 0; i < 2000; i++) {
    const n = rollNumber(100 + (i % 900), i);
    assert.ok(n >= 100 && n <= 999);
  }
});

test('REQ-139: the seeker rolls the header every 40 ms until stopped, through timers.js', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const timers = await import('../engine/timers.js');
    const { createSeeker } = await import('../engine/seek.js');
    timers.cancelAll();
    const patches = [];
    const seeker = createSeeker({
      patch: text => patches.push(text),
      registerTimer: timers.registerTimer,
      releaseTimer: timers.releaseTimer,
      reducedMotion: () => false,
    });
    seeker.start(300);
    assert.deepEqual(patches, ['301']);
    assert.equal(timers.timerCount(), 1, 'one registered timer at a time');
    mock.timers.tick(40); mock.timers.tick(40);
    assert.deepEqual(patches, ['301', '302', '303']);
    assert.equal(timers.timerCount(), 1);
    seeker.stop();
    assert.equal(seeker.running(), false);
    assert.equal(timers.timerCount(), 0);
    mock.timers.tick(400);
    assert.equal(patches.length, 3, 'a stopped roll never writes again');

    seeker.start(998);
    mock.timers.tick(40); mock.timers.tick(40);
    assert.deepEqual(patches.slice(3), ['999', '100', '101']);
    timers.cancelAll(); // navigation clears every timer
    mock.timers.tick(400);
    assert.equal(patches.length, 6);
  } finally {
    mock.timers.reset();
  }
});

test('REQ-140: reduced motion: no roll at all', async () => {
  const timers = await import('../engine/timers.js');
  const { createSeeker } = await import('../engine/seek.js');
  timers.cancelAll();
  const patches = [];
  const seeker = createSeeker({ patch: t => patches.push(t), registerTimer: timers.registerTimer,
    releaseTimer: timers.releaseTimer, reducedMotion: () => true });
  seeker.start(500);
  assert.deepEqual(patches, []);
  assert.equal(seeker.running(), false);
  assert.equal(timers.timerCount(), 0);
});

test('REQ-139: main.js starts the roll on navigation and stops it on the first real render', async () => {
  const src = noComments(mainSrc);
  assert.match(src, /import \{ createSeeker \} from '\.\/seek\.js'/);
  assert.match(src, /_seeker\.start\(pageNum\)/);
  assert.match(src, /_seeker\.stop\(\)/);
  const { buildLoadingPage } = await import('../engine/main.js');
  const loading = buildLoadingPage(300);
  assert.equal(loading._loading, true);
  assert.equal(loading.rows.length, 24);
  // Every render in main.js goes through paint(), which stops the roll.
  assert.ok(!/[^.\w]renderPage\(/.test(src.replace(/import[^;]+;/g, '').replace(/function paint[\s\S]*?\n\}/, '')),
    'main.js renders only through paint()');
});

// ── REQ-141: clock and sub-page indicator ──────────────────────────────

test('REQ-141: header shows HH:MM:SS in columns 32-39 and the sub-page counter stays', async () => {
  const { buildHeaderRow } = await import('../engine/clock.js');
  const h = buildHeaderRow(300);
  assert.equal(h.length, 40);
  assert.match(h.slice(32), /^\d\d:\d\d:\d\d$/);
  assert.match(mainSrc, /patchRowText\(_gridEl, 0, 20, padded/);
});

// ── REQ-142: flash timing ──────────────────────────────────────────────

test('REQ-142: flash is 1.28 s, 75 % on / 25 % off, defined in one place', () => {
  const src = noComments(css);
  assert.match(block(':root'), /--tt-flash-period:\s*1\.28s/);
  const kf = src.match(/@keyframes tt-flash\s*\{([\s\S]*?)\}\s*\}/);
  assert.ok(kf, '@keyframes tt-flash exists');
  assert.match(kf[1], /0%,\s*74\.99%\s*\{\s*visibility:\s*visible;?\s*/);
  assert.match(kf[1], /75%,\s*100%\s*\{\s*visibility:\s*hidden;?\s*/);
  assert.equal((src.match(/@keyframes tt-flash\b/g) ?? []).length, 1);
  const uses = src.match(/animation:[^;]*tt-flash[^;]*;/g) ?? [];
  assert.equal(uses.length, 1, 'one rule uses tt-flash');
  assert.match(uses[0], /var\(--tt-flash-period\)\s+step-end\s+infinite/);
  assert.equal((src.match(/1\.28s/g) ?? []).length, 1);
  assert.match(src, /@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*data-flash="true"\][^{]*\{\s*animation:\s*none/);
});

// ── REQ-143 / REQ-144 / REQ-145: CRT ───────────────────────────────────

function srgbToLinear(c) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function luminance([r, g, b]) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

test('REQ-143: worst-case overlay keeps white, yellow, cyan and green on black at WCAG AA', () => {
  const root = block(':root');
  const scan = Number(root.match(/--tt-crt-scan:\s*([\d.]+)/)[1]);
  const vig = Number(root.match(/--tt-crt-vignette:\s*([\d.]+)/)[1]);
  assert.ok(scan > 0 && vig > 0, 'overlay is present');
  const keep = (1 - scan) * (1 - vig); // both layers are black at that alpha
  const hex = name => root.match(new RegExp(`--tt-${name}:\\s*#([0-9a-f]{6})`, 'i'))[1];
  for (const name of ['white', 'yellow', 'cyan', 'green']) {
    const rgb = [0, 2, 4].map(i => parseInt(hex(name).slice(i, i + 2), 16) * keep);
    const ratio = (luminance(rgb) + 0.05) / (luminance([0, 0, 0]) + 0.05);
    assert.ok(ratio >= 4.5, `${name}: ${ratio.toFixed(2)}:1`);
  }
});

test('REQ-143: overlay is static, click-through and uses the custom properties', () => {
  const after = block('#tt-grid-wrapper::after');
  assert.ok(after, '#tt-grid-wrapper::after exists');
  assert.match(after, /pointer-events:\s*none/);
  assert.ok(!/animation/.test(after));
  assert.match(after, /var\(--tt-crt-scan\)/);
  assert.match(after, /var\(--tt-crt-vignette\)/);
  assert.match(after, /repeating-linear-gradient/);
  assert.match(after, /radial-gradient/);
  assert.match(block('#tt-grid'), /text-shadow/);
});

test('REQ-144: ?crt= wins over the stored choice, default on', async () => {
  const { parseDisplayOptions, resolveCrt, CRT_KEY } = await import('../engine/display.js');
  assert.equal(CRT_KEY, 'ttl.crt.v1');
  assert.deepEqual(parseDisplayOptions(''), { crt: null, kiosk: false });
  assert.deepEqual(parseDisplayOptions('?crt=0'), { crt: false, kiosk: false });
  assert.deepEqual(parseDisplayOptions('?crt=1&kiosk=1'), { crt: true, kiosk: true });
  assert.deepEqual(parseDisplayOptions('?kiosk=0&crt=maybe'), { crt: null, kiosk: false });
  assert.equal(resolveCrt({ param: null, stored: null }), true);
  assert.equal(resolveCrt({ param: null, stored: '0' }), false);
  assert.equal(resolveCrt({ param: true, stored: '0' }), true);
  assert.equal(resolveCrt({ param: false, stored: '1' }), false);
  assert.equal(resolveCrt({ param: null, stored: 'junk' }), true);
  const src = noComments(read('engine', 'display.js'));
  assert.ok(!/\b(document|window|localStorage)\b/.test(src));
});

test('REQ-144: CRT button and wiring', () => {
  assert.match(html, /<button[^>]*id="btn-crt"[^>]*aria-pressed="true"[^>]*>CRT<\/button>/);
  assert.match(mainSrc, /tt-crt-off/);
  assert.match(mainSrc, /CRT_KEY/);
  assert.match(block('body.tt-crt-off #tt-grid-wrapper::after'), /display:\s*none/);
});

test('REQ-145: prefers-contrast: more removes the overlay and the glow', () => {
  const m = noComments(css).match(/@media \(prefers-contrast: more\)\s*\{([\s\S]*?\})\s*\}/);
  assert.ok(m, 'prefers-contrast media block exists');
  assert.match(m[1], /#tt-grid-wrapper::after\s*\{\s*display:\s*none/);
  assert.match(m[1], /text-shadow:\s*none/);
});

// ── REQ-146..REQ-149: kiosk ────────────────────────────────────────────

test('REQ-147: kiosk list in page 100, normalised and cycled', async () => {
  const { normaliseKioskPages, nextKioskPage, DEFAULT_KIOSK_PAGES } = await import('../engine/kiosk.js');
  assert.deepEqual(DEFAULT_KIOSK_PAGES, [100, 110, 200, 300, 400, 500]);
  assert.deepEqual(page(100).kiosk, [100, 110, 200, 300, 400, 500, 600, 610, 620, 621]);
  assert.deepEqual(normaliseKioskPages([200, 777, 778, 200, 'x', 50, 1000, 300.5, 400]), [200, 400]);
  assert.deepEqual(normaliseKioskPages(undefined), DEFAULT_KIOSK_PAGES);
  assert.deepEqual(normaliseKioskPages([777]), DEFAULT_KIOSK_PAGES);
  const list = [100, 200, 300];
  assert.equal(nextKioskPage(list, 100), 200);
  assert.equal(nextKioskPage(list, 300), 100);
  assert.equal(nextKioskPage(list, 777), 100);
});

test('REQ-147: validator rejects bad kiosk lists', async () => {
  const { validateKiosk } = await import('../tools/validate-pages.mjs');
  const pages = new Map([100, 200, 300, 777].map(n => [n, { page: n }]));
  const withKiosk = k => new Map([...pages, [100, { page: 100, kiosk: k }]]);
  assert.deepEqual(validateKiosk(withKiosk([100, 200])), []);
  assert.ok(validateKiosk(withKiosk([100, 250])).some(e => /250/.test(e)));
  assert.ok(validateKiosk(withKiosk([100, 777])).some(e => /777/.test(e)));
  assert.ok(validateKiosk(withKiosk('100')).length > 0);
  assert.ok(validateKiosk(withKiosk([])).length > 0);
});

test('REQ-148/149: kiosk rotates every 20 s, input pauses 60 s, timers via timers.js', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const timers = await import('../engine/timers.js');
    const { createKiosk } = await import('../engine/kiosk.js');
    timers.cancelAll();
    let current = 100;
    const visits = [];
    let kiosk;
    const navigate = p => {
      visits.push(p);
      current = p;
      timers.cancelAll(); // what navigateTo() does first
      kiosk.arm();        // ...then re-arms the kiosk
    };
    kiosk = createKiosk({ pages: [100, 200, 300], now: () => Date.now(), navigate, current: () => current,
      registerTimer: timers.registerTimer, releaseTimer: timers.releaseTimer });
    kiosk.arm();
    assert.equal(timers.timerCount(), 1);
    mock.timers.tick(19999);
    assert.deepEqual(visits, []);
    mock.timers.tick(1);
    assert.deepEqual(visits, [200]);
    mock.timers.tick(20000);
    assert.deepEqual(visits, [200, 300]);

    // A refresh-driven navigation in between must not postpone the rotation.
    mock.timers.tick(10000);
    timers.cancelAll(); kiosk.arm();
    mock.timers.tick(10000);
    assert.deepEqual(visits, [200, 300, 100]);

    // Input pauses for 60 s from that moment; more input restarts the 60 s.
    mock.timers.tick(5000);
    kiosk.interact();
    mock.timers.tick(59999);
    assert.deepEqual(visits, [200, 300, 100]);
    kiosk.interact();
    mock.timers.tick(59999);
    assert.deepEqual(visits, [200, 300, 100]);
    mock.timers.tick(1);
    assert.deepEqual(visits, [200, 300, 100, 200]);

    kiosk.stop();
    mock.timers.tick(100000);
    assert.equal(visits.length, 4);
    assert.equal(timers.timerCount(), 0);
  } finally {
    mock.timers.reset();
  }
});

test('REQ-146/148/149: kiosk wiring, CSS and purity', () => {
  const src = noComments(read('engine', 'kiosk.js'));
  assert.ok(!/\b(document|window|localStorage|Date)\b/.test(src), 'kiosk.js has no DOM access and no direct clock');
  assert.match(src, /registerTimer\(setTimer\(/, 'every kiosk timer is registered with timers.js');
  const main = noComments(mainSrc);
  assert.match(main, /cancelAllTimers\(\);\s*\n\s*if \(_kiosk\) _kiosk\.arm\(\);/);
  assert.match(main, /requestFullscreen/);
  assert.match(main, /tt-kiosk/);
  assert.match(main, /pointerdown/);
  assert.match(block('body.tt-kiosk #tt-controls'), /display:\s*none/);
  assert.match(block('body.tt-kiosk'), /cursor:\s*none/);
});

test('REQ-150: kiosk mode is documented on page 101 and in the README', () => {
  assert.ok(page(101).rows.some(r => r.cells.includes('?kiosk=1')));
  const readme = read('README.md');
  const section = readme.split(/^## /m).find(s => s.startsWith('Kiosk mode')) ?? '';
  assert.match(section, /\?kiosk=1/);
  assert.match(section, /20 s/);
  assert.match(section, /60 s/);
  assert.match(section, /`f`/);
});

// ── REQ-151: wording ───────────────────────────────────────────────────

test('REQ-151: no broadcaster brand names in README, pages, UI or product steering', async () => {
  const { readdirSync } = await import('node:fs');
  const files = ['README.md', 'index.html', 'style.css', '.kiro/steering/product.md',
    ...readdirSync(join(ROOT, 'pages')).map(f => `pages/${f}`),
    ...readdirSync(join(ROOT, 'engine')).map(f => `engine/${f}`)];
  const brands = /\b(ceefax|oracle|prestel|bbc|itv|teletext ltd|channel 4|4-tel)\b/i;
  for (const f of files) assert.ok(!brands.test(read(...f.split('/'))), f);
  assert.match(read('README.md'), /1980s broadcast teletext/);
});

// ── REQ-152: records ───────────────────────────────────────────────────

test('REQ-152: tech.md allows the self-hosted font and structure.md lists the new files', () => {
  const tech = read('.kiro', 'steering', 'tech.md');
  assert.match(tech, /self-hosted font/i);
  assert.match(tech, /Bedstead 3\.261/);
  assert.match(tech, /CC0/);
  const structure = read('.kiro', 'steering', 'structure.md');
  for (const f of ['fonts/', 'mosaic.js', 'display.js', 'seek.js', 'kiosk.js', 'authentic-display.test.js', 'LICENSE-bedstead.txt']) {
    assert.ok(structure.includes(f), f);
  }
});

test('REQ-152: the authentic-display count line matches the requirements it defines', () => {
  const text = read('.kiro', 'specs', 'authentic-display', 'requirements.md');
  const ids = [...text.matchAll(/^\*\*REQ-(\d+)\*\*/gm)].map(m => Number(m[1]));
  assert.equal(new Set(ids).size, ids.length);
  assert.match(text.split('\n').slice(0, 8).join('\n'), new RegExp(`defines ${ids.length} requirements`));
  assert.deepEqual([Math.min(...ids), Math.max(...ids)], [130, 251]);
  const readme = read('README.md').split('\n').slice(0, 12).join('\n');
  assert.match(readme, /227 in total/);
});
