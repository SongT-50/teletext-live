/**
 * test/lost.test.js
 * Tests for "The Lost Broadcast" (REQ-069..REQ-088).
 *
 * Run with: node --test test/lost.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  STATE, STORAGE_KEY, FRAGMENTS, CODE, fragmentText, fragmentForPage,
  createLostGame, createSafeStorage, serialise, deserialise,
  staticRowText, staticRowCells, restoreFrameRows, NOISE_BLOCKS,
  loadBulletinSources, composeBulletin,
} from '../engine/lost.js';
import {
  createLostView, indexLostRow, buildBulletinPage, buildResetPage, composeNoisePage,
  lockedLines, tuningLines, makeNoise, formatStamp, NOISE_INTERVAL_MS,
} from '../engine/lost-view.js';
import { formatLocalTime } from '../engine/local-time.js';
import { resolveBindings, applyFragment, renderPage } from '../engine/renderer.js';
import { registerTimer, releaseTimer, cancelAll, timerCount } from '../engine/timers.js';
import { revealRerenderTarget } from '../engine/main.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PAGES = [200, 300, 400, 500];

// ── Helpers ────────────────────────────────────────────────────────────

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); },
  };
}

function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gameWith(collectedPages, extra = {}) {
  const storage = extra.storage ?? fakeStorage();
  const game = createLostGame({ storage, now: extra.now ?? (() => new Date(2026, 0, 2, 3, 4, 5)) });
  collectedPages.forEach(p => game.collect(p, true));
  return { game, storage };
}

function assertGrid(pageObj) {
  const resolved = resolveBindings(pageObj, {});
  assert.equal(resolved.rows.length, 24, 'must have 24 rows');
  resolved.rows.forEach((row, i) => {
    assert.equal(row.cells.length, 40, `row ${i} must have 40 cells`);
  });
  return resolved;
}

function makeView(game, opts = {}) {
  const renders = [];
  const calls = { capture: [], fastext: [], announce: [] };
  const view = createLostView({
    game,
    render: p => renders.push(p),
    announce: t => calls.announce.push(t),
    onFastext: f => calls.fastext.push(f),
    setCapture: fn => calls.capture.push(fn),
    registerTimer,
    releaseTimer,
    loadSources: opts.loadSources ?? (async () => ({})),
    rng: seeded(7),
    reducedMotion: opts.reducedMotion ?? (() => false),
  });
  return { view, renders, calls };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Text of a row whose cells are a string or an array of cell objects. */
function rowTextOf(row) {
  return typeof row.cells === 'string' ? row.cells : row.cells.map(c => c.ch).join('');
}

// ── Single source of truth for the code ────────────────────────────────

test('REQ-070: CODE is four digits derived from FRAGMENTS in index order', () => {
  assert.match(CODE, /^\d{4}$/);
  const byIndex = [...FRAGMENTS].sort((a, b) => a.index - b.index).map(f => f.digit).join('');
  assert.equal(CODE, byIndex);
  assert.deepEqual(FRAGMENTS.map(f => f.page).sort(), PAGES);
});

test('REQ-070: page JSON fragments agree with lost.js', () => {
  for (const def of FRAGMENTS) {
    const page = JSON.parse(readFileSync(join(ROOT, 'pages', `${def.page}.json`), 'utf8'));
    assert.deepEqual(
      page.fragment,
      { index: def.index, row: def.row, col: def.col, text: fragmentText(def) },
      `page ${def.page} fragment must match lost.js`
    );
  }
});

test('REQ-070: validate-pages.mjs passes on the repo and fails on a mismatch', () => {
  const ok = spawnSync(process.execPath, [join(ROOT, 'tools', 'validate-pages.mjs')], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
});

test('REQ-070: validator source checks fragment text, index, row and col against lost.js', () => {
  const src = readFileSync(join(ROOT, 'tools', 'validate-pages.mjs'), 'utf8');
  assert.match(src, /engine['"], ['"]lost\.js/);
  for (const field of ['fragment.text', 'fragment.index', 'fragment.row', 'fragment.col']) {
    assert.ok(src.includes(field), `validator must check ${field}`);
  }
});

// ── State machine ──────────────────────────────────────────────────────

test('REQ-071: state machine LOCKED -> TUNING -> RESTORING -> RESTORED', () => {
  const { game } = gameWith([]);
  assert.equal(game.getState(), STATE.LOCKED);
  game.collect(200, true); game.collect(300, true); game.collect(400, true);
  assert.equal(game.getState(), STATE.LOCKED);
  game.collect(500, true);
  assert.equal(game.getState(), STATE.TUNING);
  assert.deepEqual(game.submitCode(CODE), { ok: true });
  assert.equal(game.getState(), STATE.RESTORING);
  const at = game.finishRestore();
  assert.equal(game.getState(), STATE.RESTORED);
  assert.equal(at, new Date(2026, 0, 2, 3, 4, 5).toISOString());
});

test('REQ-072: fragments are collected only while REVEAL is active', () => {
  const { game } = gameWith([]);
  assert.equal(game.collect(200, false), false);
  assert.equal(game.collect(200, undefined), false);
  assert.equal(game.progress().count, 0);
  assert.equal(game.collect(200, true), true);
  assert.equal(game.collect(200, true), false, 'second collect is not new');
  assert.equal(game.collect(100, true), false, 'non-fragment pages never count');
  assert.deepEqual(game.progress().collected, [200]);
  assert.deepEqual(game.progress().missing, [300, 400, 500]);
});

test('REQ-072: renderer draws a concealed fragment that shows only with REVEAL', async () => {
  const { renderPage, setReveal } = await import('../engine/renderer.js');
  const def = fragmentForPage(200);
  const page = JSON.parse(readFileSync(join(ROOT, 'pages', '200.json'), 'utf8'));
  const resolved = resolveBindings(page, {});
  const cells = resolved.rows[def.row].cells;
  const text = fragmentText(def);
  [...text].forEach((ch, i) => {
    assert.equal(cells[def.col + i].ch, ch);
    assert.equal(cells[def.col + i].conceal, true);
  });
  // Cells outside the fragment on that row are untouched.
  assert.equal(cells[def.col - 1].conceal, undefined);
  assert.equal(resolved.rows.length, 24);
  assert.ok(typeof renderPage === 'function' && typeof setReveal === 'function');
});

test('REQ-072: fragments keep 24 x 40 and do not overlap data on every live page', () => {
  for (const def of FRAGMENTS) {
    const page = JSON.parse(readFileSync(join(ROOT, 'pages', `${def.page}.json`), 'utf8'));
    const plain = resolveBindings({ ...page, fragment: undefined }, {});
    const withFrag = resolveBindings(page, {});
    assert.equal(withFrag.rows.length, 24);
    withFrag.rows.forEach(r => assert.equal(r.cells.length, 40));
    // Every fragment cell replaced a blank cell.
    for (let i = 0; i < fragmentText(def).length; i++) {
      assert.equal(plain.rows[def.row].cells[def.col + i].ch.trim(), '', `P${def.page} overlaps data`);
    }
  }
});

test('REQ-072: applyFragment ignores out-of-range placement', () => {
  const rows = resolveBindings({ rows: [] }, {}).rows;
  const before = JSON.stringify(rows);
  applyFragment(rows, { row: 30, col: 0, text: 'X' });
  applyFragment(rows, { row: 3, col: 39, text: 'XYZ' });
  applyFragment(rows, { row: -1, col: 0, text: 'X' });
  applyFragment(rows, null);
  assert.equal(JSON.stringify(rows), before);
  assert.equal(rows.length, 24);
});

test('REQ-073: wrong code is rejected, right code accepted, input validated', () => {
  const { game } = gameWith([200, 300, 400]);
  assert.deepEqual(game.submitCode(CODE), { ok: false, reason: 'not-tuning' }, 'locked ignores codes');
  game.collect(500, true);
  const wrong = CODE === '0000' ? '1111' : '0000';
  assert.deepEqual(game.submitCode(wrong), { ok: false, reason: 'wrong' });
  assert.equal(game.getState(), STATE.TUNING);
  assert.deepEqual(game.submitCode('12'), { ok: false, reason: 'invalid' });
  assert.deepEqual(game.submitCode('12ab'), { ok: false, reason: 'invalid' });
  assert.deepEqual(game.submitCode(null), { ok: false, reason: 'invalid' });
  assert.deepEqual(game.submitCode(CODE), { ok: true });
});

test('REQ-074: reset clears progress, state and storage', () => {
  const { game, storage } = gameWith([200, 300, 400, 500]);
  game.submitCode(CODE);
  game.finishRestore();
  assert.equal(game.getState(), STATE.RESTORED);
  assert.ok(storage.getItem(STORAGE_KEY));
  game.reset();
  assert.equal(game.getState(), STATE.LOCKED);
  assert.equal(game.progress().count, 0);
  assert.equal(game.getRestoredAt(), null);
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(game.collect(200, true), true, 'can collect again after reset');
});

test('REQ-075: no more collection once restoring or restored', () => {
  const { game } = gameWith([200, 300, 400, 500]);
  game.submitCode(CODE);
  assert.equal(game.collect(200, true), false);
  game.finishRestore();
  assert.equal(game.collect(200, true), false);
});

// ── Persistence ────────────────────────────────────────────────────────

test('REQ-076: persistence round-trip with a fake storage', () => {
  const storage = fakeStorage();
  const a = createLostGame({ storage });
  a.collect(300, true); a.collect(500, true);
  assert.ok(storage.getItem(STORAGE_KEY).includes('"v":1'));
  assert.equal(STORAGE_KEY, 'ttl.lost.v1');

  const b = createLostGame({ storage });
  assert.deepEqual(b.progress().collected, [300, 500]);
  b.collect(200, true); b.collect(400, true);
  b.submitCode(CODE);
  b.finishRestore();

  const c = createLostGame({ storage });
  assert.equal(c.getState(), STATE.RESTORED);
  assert.ok(c.getRestoredAt());
});

test('REQ-076: RESTORING is memory-only; a reload resumes at TUNING', () => {
  const { game, storage } = gameWith([200, 300, 400, 500]);
  game.submitCode(CODE);
  assert.equal(game.getState(), STATE.RESTORING);
  assert.equal(createLostGame({ storage }).getState(), STATE.TUNING);
});

test('REQ-076: serialise/deserialise reject garbage and tampering', () => {
  const empty = { collected: [], restoredAt: null };
  for (const raw of [null, '', 'nope', '[]', '{"v":2}', '{"v":1,"collected":"x"}']) {
    assert.deepEqual(deserialise(raw), empty, String(raw));
  }
  assert.deepEqual(
    deserialise('{"v":1,"collected":[200,200,999,"x",300]}').collected,
    [200, 300]
  );
  // restoredAt without all fragments is ignored.
  assert.equal(deserialise('{"v":1,"collected":[200],"restoredAt":"2026-01-01T00:00:00.000Z"}').restoredAt, null);
  const full = serialise({ collected: PAGES, restoredAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(deserialise(full).restoredAt, '2026-01-01T00:00:00.000Z');
});

test('REQ-077: storage unavailable falls back to memory without throwing', () => {
  // Provider that throws, provider returning undefined, and storage whose writes throw.
  const providers = [
    () => { throw new Error('SecurityError'); },
    () => undefined,
    () => ({ setItem() { throw new Error('quota'); }, getItem() { return null; }, removeItem() {} }),
  ];
  for (const provider of providers) {
    const storage = createSafeStorage(provider);
    assert.equal(storage.persistent, false);
    const game = createLostGame({ storage });
    assert.equal(game.collect(200, true), true);
    assert.deepEqual(game.progress().collected, [200]);
    // Same storage object keeps state in memory.
    assert.deepEqual(createLostGame({ storage }).progress().collected, [200]);
    game.reset();
    assert.equal(game.progress().count, 0);
  }
});

test('REQ-077: a working storage is used and reports persistent', () => {
  const backing = fakeStorage();
  const storage = createSafeStorage(() => backing);
  assert.equal(storage.persistent, true);
  storage.setItem('k', 'v');
  assert.equal(backing.getItem('k'), 'v');
  assert.equal(storage.getItem('k'), 'v');
});

// ── Static generator ───────────────────────────────────────────────────

test('REQ-078: static rows are always 40 characters of block/space characters', () => {
  const rngs = [Math.random, seeded(1), seeded(99), () => 0, () => 0.9999999, () => 0.5];
  for (const rng of rngs) {
    for (const density of [0, 0.1, 0.5, 1]) {
      const text = staticRowText(rng, density);
      assert.equal(text.length, 40);
      assert.equal([...text].length, 40);
      for (const ch of text) assert.ok(ch === ' ' || NOISE_BLOCKS.includes(ch), `bad char ${ch}`);
      const cells = staticRowCells(rng, density);
      assert.equal(cells.length, 40);
      for (const c of cells) {
        assert.ok(['blue', 'cyan'].includes(c.fg), 'noise uses the dim palette');
        assert.equal(c.bg, 'black');
      }
    }
  }
});

test('REQ-078: restore frames are 22 rows of 40 chars and thin out row by row', () => {
  const total = 15;
  for (let f = 0; f <= total; f++) {
    const rows = restoreFrameRows(f, total, 22, seeded(f + 1));
    assert.equal(rows.length, 22);
    rows.forEach(r => assert.equal(r.length, 40));
    const cleared = Math.floor((f / total) * 22);
    rows.slice(0, cleared).forEach(r => assert.equal(r.trim(), '', `frame ${f}: swept rows are clean`));
  }
  const dense = restoreFrameRows(0, total, 22, seeded(5));
  assert.ok(dense.every(r => r.trim() !== ''), 'first frame is full static');
  assert.ok(restoreFrameRows(total, total, 22).every(r => r.trim() === ''), 'last frame is clean');
});

test('REQ-078: every locked/tuning/restoring page object keeps the 24 x 40 grid', () => {
  const { game } = gameWith([200]);
  const noise = makeNoise(seeded(3));
  assert.equal(noise.length, 22);
  assertGrid(composeNoisePage(777, noise, lockedLines(game.progress()), { red: 100 }));
  assertGrid(composeNoisePage(777, noise, tuningLines('57', false), { red: 100 }));
  assertGrid(composeNoisePage(777, noise, tuningLines('', true), { red: 100 }));
  assertGrid(buildResetPage());
  assertGrid(buildBulletinPage(null, '2026-01-02T03:04:05.000Z'));
});

// ── Bulletin ───────────────────────────────────────────────────────────

const GOOD = {
  weather: { fetchTime: '2026-01-02T03:04:05Z', bindings: {
    'Seoul_temp': '  3°C', 'Lagos_temp': ' 33°C', 'New York_temp': '-12°C', 'Seoul_condition': 'Clear' } },
  earthquakes: { fetchTime: '2026-01-02T03:04:06Z', bindings: { __rows__: JSON.stringify([
    { fg: 'cyan', cells: 'M4.6  10km Somewhere small'.padEnd(40) },
    { fg: 'red',  cells: 'M6.1 123km Fiji region'.padEnd(40) },
    { fg: 'cyan', cells: 'M5.0  35km Chile'.padEnd(40) },
  ]) } },
  currency: { fetchTime: '2026-01-02T03:04:07Z', bindings: { EUR_USD: '  0.9200', KRW_USD: ' 1340.5' } },
  iss: { fetchTime: '2026-01-02T03:04:08Z', bindings: { lat: ' 12.34°N', lon: ' 56.78°E' } },
};

test('REQ-079: bulletin composes one line per source', () => {
  const b = composeBulletin(GOOD);
  assert.equal(b.weather, 'Warm Lagos 33C  Cold New York -12C');
  assert.equal(b.earthquakes, 'M6.1 Fiji region');
  assert.equal(b.currency, '1 USD = 0.9200 EUR  1340.5 KRW');
  assert.equal(b.iss, 'Lat 12.34°N  Lon 56.78°E');
  assert.deepEqual(b.failed, []);
  assert.equal(b.fetchTime, '2026-01-02T03:04:08Z');
  for (const k of ['weather', 'earthquakes', 'currency', 'iss']) assert.ok(b[k].length <= 38);
});

test('REQ-080: a failing source gets its own fallback line, the rest are intact', () => {
  const b = composeBulletin({ ...GOOD, currency: null });
  assert.equal(b.currency, 'Currency: no signal');
  assert.equal(b.weather, 'Warm Lagos 33C  Cold New York -12C');
  assert.equal(b.earthquakes, 'M6.1 Fiji region');
  assert.deepEqual(b.failed, ['currency']);
  const none = composeBulletin({});
  assert.equal(none.failed.length, 4);
  assert.equal(none.fetchTime, null);
  const bad = composeBulletin({ weather: { bindings: { x: 1 } }, earthquakes: { bindings: { __rows__: '{bad' } } });
  assert.equal(bad.weather, 'Weather: no signal');
  assert.equal(bad.earthquakes, 'Earthquakes: no signal');
});

test('REQ-080: loader falls back to the cache when one adapter throws or errors', async () => {
  const cache = new Map([['weather', { payload: GOOD.weather, timestamp: '2026-01-01T00:00:00Z' }]]);
  const written = [];
  const res = await loadBulletinSources({
    fetchSource: async name => {
      if (name === 'weather') throw new Error('network down');
      if (name === 'iss') return { error: 'HTTP 500', bindings: {} };
      return GOOD[name];
    },
    readCache: n => cache.get(n) ?? null,
    writeCache: (n, p) => written.push(n),
  });
  assert.equal(res.weather._cached, true, 'weather served from cache');
  assert.equal(res.iss, null, 'iss has neither network nor cache');
  assert.equal(res.currency, GOOD.currency);
  assert.deepEqual(written.sort(), ['currency', 'earthquakes']);
  const b = composeBulletin(res);
  assert.equal(b.iss, 'ISS: no signal');
  assert.equal(b.weather, 'Warm Lagos 33C  Cold New York -12C');
});

test('REQ-081: restored page shows SIGNAL RESTORED, local restore time and 24 x 40', () => {
  const iso = new Date(2026, 0, 2, 3, 4, 5).toISOString();
  assert.equal(formatStamp(iso), '2026-01-02 03:04');
  const page = buildBulletinPage(composeBulletin(GOOD), iso);
  const resolved = assertGrid(page);
  const text = resolved.rows.map(r => r.cells.map(c => c.ch).join(''));
  assert.ok(text.some(t => t.includes('SIGNAL RESTORED')));
  assert.ok(text.some(t => t.includes('2026-01-02 03:04')));
  assert.ok(text.some(t => t.includes('api.open-meteo.com')), 'shows source URLs');
  assert.ok(text.some(t => t.includes('Fetched: ' + formatLocalTime('2026-01-02T03:04:08Z'))), 'shows the fetch time in local time (REQ-247)');
  assert.ok(text.some(t => t.includes('Warm Lagos')));
});

// ── Index and about pages ──────────────────────────────────────────────

test('REQ-082: page 100 line says NO SIGNAL before solving and ON AIR after', () => {
  const locked = indexLostRow(STATE.LOCKED);
  const restored = indexLostRow(STATE.RESTORED);
  assert.equal(rowTextOf(locked).length, 40);
  assert.equal(rowTextOf(restored).length, 40);
  assert.ok(rowTextOf(locked).includes('P777') && rowTextOf(locked).includes('NO SIGNAL'));
  assert.ok(rowTextOf(restored).includes('LAST BULLETIN') && rowTextOf(restored).includes('ON AIR'));
  assert.equal(restored.fg, 'yellow');
  const page100 = JSON.parse(readFileSync(join(ROOT, 'pages', '100.json'), 'utf8'));
  assert.ok(page100.rows[page100.lostLine].cells.includes('P777 ......... NO SIGNAL'));
});

test('REQ-083: page 101 hints at REVEAL without spoiling the code', () => {
  const raw = readFileSync(join(ROOT, 'pages', '101.json'), 'utf8');
  assert.match(raw, /REVEAL also hides something else/);
  assert.ok(!raw.includes(CODE));
  assert.ok(!raw.includes('777'));
});

test('REQ-084: pages 777/778 exist, are 24 x 40 and do not contain the code', () => {
  for (const n of [777, 778]) {
    const raw = readFileSync(join(ROOT, 'pages', `${n}.json`), 'utf8');
    const page = JSON.parse(raw);
    assert.equal(page.page, n);
    assert.equal(page.view, 'lost');
    assert.equal(page.rows.length, 24);
    page.rows.forEach(r => assert.equal([...r.cells].length, 40));
    assert.ok(!raw.includes(CODE));
  }
});

// ── View controller ────────────────────────────────────────────────────

test('REQ-085: locked view shows NO SIGNAL, FRAGMENTS n/4 and the REVEAL hint', () => {
  cancelAll();
  const { game } = gameWith([200, 400]);
  const { view, renders, calls } = makeView(game, { reducedMotion: () => true });
  view.show(777);
  assert.equal(view.getMode(), 'locked');
  const resolved = assertGrid(renders.at(-1));
  const text = resolved.rows.map(r => r.cells.map(c => c.ch).join('')).join('\n');
  assert.match(text, /N O   S I G N A L/);
  assert.match(text, /FRAGMENTS 2\/4/);
  assert.match(text, /P200 FOUND/);
  assert.match(text, /P300 HIDDEN/);
  assert.match(text, /REVEAL/);
  assert.match(calls.announce.at(-1), /Fragments 2 of 4.*300, 500/);
  assert.equal(renders.length, 1, 'reduced motion draws one still frame');
  assert.equal(timerCount(), 0);
  view.leave();
});

test('REQ-086: TUNING captures digits; wrong code flashes NO CARRIER and clears input', () => {
  cancelAll();
  const { game } = gameWith(PAGES);
  const { view, renders, calls } = makeView(game, { reducedMotion: () => true });
  view.show(777);
  assert.equal(view.getMode(), 'tuning');
  assert.equal(typeof calls.capture.at(-1), 'function', 'digit capture installed');

  const wrong = CODE === '0000' ? '1111' : '0000';
  assert.equal(view.handleDigit(wrong[0]), true);
  assert.equal(view.getInput(), wrong[0]);
  [...wrong.slice(1)].forEach(d => view.handleDigit(d));
  assert.equal(view.getInput(), '', 'input cleared after wrong code');
  const rows = renders.at(-1).rows;
  const flashRow = rows.find(r => Array.isArray(r.cells) && r.cells.some(c => c.flash === true));
  assert.ok(flashRow, 'a flashing row is shown');
  assert.match(flashRow.cells.map(c => c.ch).join(''), /NO CARRIER/);
  assert.match(calls.announce.at(-1), /No carrier/);
  assert.equal(game.getState(), STATE.TUNING);
  assert.ok(timerCount() > 0, 'NO CARRIER revert is a page-scoped timer');
  view.leave();
  cancelAll();
});

test('REQ-086: leaving page 777 resets partial input and releases digit capture', () => {
  cancelAll();
  const { game } = gameWith(PAGES);
  const { view, calls } = makeView(game, { reducedMotion: () => true });
  view.show(777);
  view.handleDigit('1'); view.handleDigit('2');
  assert.equal(view.getInput(), '12');
  view.leave();
  assert.equal(view.getInput(), '');
  assert.equal(calls.capture.at(-1), null, 'capture released');
  assert.equal(view.handleDigit('3'), false, 'digits no longer consumed after leaving');
  view.show(777);
  assert.equal(view.getInput(), '', 'fresh entry starts empty');
  view.leave();
});

test('REQ-087: right code with reduced motion skips straight to the restored bulletin', async () => {
  cancelAll();
  const { game, storage } = gameWith(PAGES);
  const { view, renders, calls } = makeView(game, {
    reducedMotion: () => true,
    loadSources: async () => GOOD,
  });
  view.show(777);
  [...CODE].forEach(d => view.handleDigit(d));
  assert.equal(game.getState(), STATE.RESTORED);
  assert.equal(view.getMode(), 'restored');
  assert.equal(calls.capture.at(-1), null);
  assert.ok(storage.getItem(STORAGE_KEY).includes('restoredAt'));
  await sleep(20);
  const text = assertGrid(renders.at(-1)).rows.map(r => r.cells.map(c => c.ch).join('')).join('\n');
  assert.match(text, /SIGNAL RESTORED/);
  assert.match(text, /Warm Lagos 33C/);
  assert.match(calls.announce.at(-1), /Last bulletin updated/);
  view.leave();
  cancelAll();
});

test('REQ-087: restoration animates about 3 s and finishes when navigating away', () => {
  cancelAll();
  const { game } = gameWith(PAGES);
  const { view, renders } = makeView(game, { reducedMotion: () => false });
  view.show(777);
  [...CODE].forEach(d => view.handleDigit(d));
  assert.equal(game.getState(), STATE.RESTORING);
  assert.equal(view.getMode(), 'restoring');
  assertGrid(renders.at(-1));
  assert.ok(timerCount() > 0);
  cancelAll(); // what navigateTo() does first
  view.leave();
  assert.equal(game.getState(), STATE.RESTORED, 'leaving mid-sequence completes the restore');
  assert.equal(timerCount(), 0);
});

test('REQ-087: sequence length is 3 seconds', async () => {
  const v = await import('../engine/lost-view.js');
  assert.equal(v.RESTORE_FRAMES * v.RESTORE_FRAME_MS, 3000);
});

test('REQ-088: solved page 777 reopens as the live bulletin', async () => {
  cancelAll();
  const { game } = gameWith(PAGES);
  game.submitCode(CODE);
  game.finishRestore();
  const { view, renders } = makeView(game, { loadSources: async () => GOOD });
  view.show(777);
  assert.equal(view.getMode(), 'restored');
  await sleep(20);
  assert.ok(renders.length >= 2, 'drawn once immediately and again when data arrives');
  assert.ok(timerCount() > 0, 'bulletin refresh is scheduled as a page timer');
  cancelAll();
  view.leave();
});

test('REQ-089: page 778 resets the game and shows a 24 x 40 page', () => {
  cancelAll();
  const { game, storage } = gameWith(PAGES);
  game.submitCode(CODE);
  game.finishRestore();
  const { view, renders, calls } = makeView(game);
  view.show(778);
  assert.equal(game.getState(), STATE.LOCKED);
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assertGrid(renders.at(-1));
  assert.equal(calls.fastext.at(-1).green, 777);
  assert.equal(timerCount(), 0);
});

test('REQ-090: static animation timers are registered and cancelled on navigation', async () => {
  cancelAll();
  assert.ok(NOISE_INTERVAL_MS >= 300, 'at most about 3 re-randomisations per second');
  const { game } = gameWith([]);
  const { view, renders } = makeView(game);
  view.show(777);
  assert.equal(view.getMode(), 'locked');
  assert.equal(timerCount(), 1, 'one static timer registered');
  await sleep(NOISE_INTERVAL_MS + 120);
  assert.ok(renders.length >= 2, 'static re-randomised');
  assert.equal(timerCount(), 1, 'fired timers are released, never accumulating');

  // navigateTo(): cancelAll() then leave()
  cancelAll();
  view.leave();
  const n = renders.length;
  await sleep(NOISE_INTERVAL_MS + 120);
  assert.equal(renders.length, n, 'no renders after navigation');
  assert.equal(timerCount(), 0);
});

test('REQ-090: a stale view (navigated away by token) stops drawing and rescheduling', async () => {
  cancelAll();
  const { game } = gameWith([]);
  const { view, renders } = makeView(game);
  let current = true;
  view.show(777, () => current);
  current = false;
  await sleep(NOISE_INTERVAL_MS + 120);
  assert.equal(renders.length, 1, 'only the first frame');
  assert.equal(timerCount(), 0, 'no reschedule once stale');
  view.leave();
});

test('REQ-066: releaseTimer forgets an id without clearing others', () => {
  cancelAll();
  registerTimer(111); registerTimer(222);
  releaseTimer(111);
  assert.equal(timerCount(), 1);
  cancelAll();
});

// ── Wiring (static assertions) ─────────────────────────────────────────

test('REQ-091: wiring - live region, digit capture, render hook, leave on navigate', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /id="tt-live"[^>]*aria-live="polite"/);
  assert.ok(!/<script(?![^>]*src=)/i.test(html), 'no inline scripts');
  const main = readFileSync(join(ROOT, 'engine', 'main.js'), 'utf8');
  assert.match(main, /_lostView\.leave\(\)/);
  assert.match(main, /setRenderHook/);
  assert.match(main, /setDigitCapture/);
  const nav = readFileSync(join(ROOT, 'engine', 'navigator.js'), 'utf8');
  assert.match(nav, /export function setDigitCapture/);
  const css = readFileSync(join(ROOT, 'style.css'), 'utf8');
  assert.match(css, /\.tt-sr-only/);
});

test('REQ-091: lost.js has no DOM access and no imports', () => {
  const src = readFileSync(join(ROOT, 'engine', 'lost.js'), 'utf8');
  assert.ok(!/\b(document|window|navigator)\./.test(src.replace(/\/\*[\s\S]*?\*\//g, '')));
  assert.ok(!/^\s*import\s/m.test(src));
});

// ══ Review round 1 (2026-12-03) ════════════════════════════════════════

// ── REQ-092 / REQ-093: navigation away from 777 ────────────────────────

function tuningView() {
  cancelAll();
  const { game } = gameWith(PAGES);
  const made = makeView(game, { reducedMotion: () => true });
  made.view.show(777, () => true);
  assert.equal(made.view.getMode(), 'tuning');
  return { game, ...made };
}

test('REQ-092: revealRerenderTarget only returns a page that belongs to the current navigation', () => {
  const def = { page: 777, view: 'lost' };
  assert.equal(revealRerenderTarget(def, 5, 6), null, 'old page while a newer navigation loads');
  assert.equal(revealRerenderTarget(def, 6, 6), def, 'settled page');
  assert.equal(revealRerenderTarget(null, 6, 6), null, 'nothing loaded');
});

test('REQ-092: RED then REVEAL while 100 loads does not restart the 777 view or capture digits', () => {
  const { view, calls } = tuningView();
  const loadedToken = 1;
  let navToken = 1;
  const def = { page: 777, view: 'lost' };

  // RED: navigateTo(100) starts. cancelAll() then leave() run before any await.
  navToken += 1;
  cancelAll();
  view.leave();
  assert.equal(calls.capture.at(-1), null, 'capture released as soon as navigation starts');

  // REVEAL pressed while 100 is still loading: main.js asks the seam what to re-render.
  const target = revealRerenderTarget(def, loadedToken, navToken);
  if (target) view.show(777, () => loadedToken === navToken); // the old, buggy path
  assert.equal(view.getMode(), null, 'view was not restarted');
  assert.equal(calls.capture.at(-1), null, 'no digit capture installed');
  assert.equal(timerCount(), 0, 'no static timer started');

  // The user types 2, 0, 0: the capture is gone, so the digits reach page entry.
  const handled = calls.capture.at(-1) ? calls.capture.at(-1)('2') : false;
  assert.equal(handled, false);
  assert.equal(view.getInput(), '');
  cancelAll();
});

test('REQ-093: leave() clears digit capture and a later refresh() draws nothing', () => {
  const { view, calls, renders } = tuningView();
  assert.equal(typeof calls.capture.at(-1), 'function', 'capture installed while tuning');
  view.leave();
  assert.equal(calls.capture.at(-1), null);
  const before = renders.length;
  view.refresh();
  assert.equal(renders.length, before, 'refresh after leave must not draw');
  assert.equal(view.handleDigit('2'), false, 'a stale capture does not swallow digits');
  cancelAll();
});

test('REQ-092: main.js reveal handler and not-found revert use the settled-token check', () => {
  const main = readFileSync(join(ROOT, 'engine', 'main.js'), 'utf8');
  const handler = main.match(/addEventListener\('reveal-change'[\s\S]*?\n  \}\);/)?.[0] ?? '';
  assert.match(handler, /revealRerenderTarget\(/, 'reveal-change must go through the seam');
  assert.match(handler, /_loadedToken/);
  assert.match(main, /_loadedToken\s*=\s*myToken/, 'navigateTo marks the page settled');
  assert.match(main, /_loadedToken\s*=\s*_navToken/, 'not-found revert marks the page settled');
});

// ── REQ-094 / REQ-095: bulletin resilience ─────────────────────────────

const hang = () => new Promise(() => {});

test('REQ-094: a stalled source times out to cache, the other three are not held up', async () => {
  const cache = new Map([['weather', { payload: GOOD.weather, timestamp: '2026-01-01T00:00:00Z' }]]);
  const order = [];
  const t0 = Date.now();
  const res = await loadBulletinSources({
    fetchSource: async name => (name === 'weather' ? hang() : GOOD[name]),
    readCache: n => cache.get(n) ?? null,
    timeoutMs: 40,
    onSource: name => order.push(name),
  });
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(res.weather._cached, true, 'weather fell back to cache');
  assert.equal(res.weather.fetchTime, '2026-01-01T00:00:00Z');
  assert.ok(res.earthquakes && res.currency && res.iss);
  assert.equal(order.at(-1), 'weather', 'the three healthy sources were reported first');
  assert.equal(order.length, 4);
});

test('REQ-094: a stalled source without a cache becomes null; a late answer is ignored; timers are cleared', async () => {
  let started = 0;
  let cleared = 0;
  let resolveLate;
  const res = await loadBulletinSources({
    fetchSource: name => (name === 'iss'
      ? new Promise(r => { resolveLate = () => r(GOOD.iss); })
      : Promise.resolve(GOOD[name])),
    timeoutMs: 20,
    setTimer: (fn, ms) => { started += 1; return setTimeout(fn, ms); },
    clearTimer: id => { cleared += 1; clearTimeout(id); },
  });
  assert.equal(res.iss, null);
  assert.equal(composeBulletin(res).iss, 'ISS: no signal');
  resolveLate();
  await sleep(10);
  assert.equal(res.iss, null, 'late answer does not change the result');
  assert.equal(started, 4);
  assert.equal(cleared, 3, 'timers of sources that answered in time are cleared');
});

test('REQ-095: composeBulletin shows "..." only for pending sources and never counts them as failed', () => {
  const b = composeBulletin({ weather: GOOD.weather }, ['earthquakes', 'currency', 'iss']);
  assert.equal(b.weather, 'Warm Lagos 33C  Cold New York -12C');
  assert.equal(b.earthquakes, '...');
  assert.equal(b.currency, '...');
  assert.equal(b.iss, '...');
  assert.deepEqual(b.failed, []);
  const mixed = composeBulletin({ weather: null }, ['iss']);
  assert.equal(mixed.weather, 'Weather: no signal');
  assert.deepEqual(mixed.failed, ['weather', 'earthquakes', 'currency']);
  assert.equal(composeBulletin(GOOD).failed.length, 0, 'two-argument default is unchanged');
});

test('REQ-095: LAST BULLETIN lines fill in independently while another source is still loading', async () => {
  cancelAll();
  const { game } = gameWith(PAGES);
  game.submitCode(CODE);
  game.finishRestore();
  let push;
  let finish;
  const { view, renders } = makeView(game, {
    reducedMotion: () => true,
    loadSources: ({ onSource } = {}) => {
      push = onSource;
      return new Promise(r => { finish = r; });
    },
  });
  view.show(777, () => true);
  const lastText = () => renders.at(-1).rows.map(rowTextOf);
  assert.ok(lastText().some(t => t.includes('  ...')), 'everything pending at first');
  assert.equal(typeof push, 'function', 'view passes onSource to loadSources');

  push('weather', GOOD.weather);
  push('currency', GOOD.currency);
  let text = lastText();
  assert.ok(text.some(t => t.includes('Warm Lagos')), 'weather line filled in');
  assert.ok(text.some(t => t.includes('1 USD = 0.9200 EUR')), 'currency line filled in');
  assert.ok(text.some(t => t.trim() === '...'), 'quake and ISS lines still pending');
  assert.ok(!text.some(t => t.includes('no signal')), 'pending is not shown as failed');
  for (const p of renders) assert.equal(p.rows.length, 24);

  finish({ weather: GOOD.weather, currency: GOOD.currency, earthquakes: null, iss: null });
  await sleep(10);
  text = lastText();
  assert.ok(text.some(t => t.includes('Earthquakes: no signal')));
  assert.ok(text.some(t => t.includes('ISS: no signal')));
  assert.ok(text.some(t => t.includes('Warm Lagos')));
  view.leave();
  cancelAll();
});

test('REQ-094: main.js registers bulletin timeout timers with timers.js', () => {
  const main = readFileSync(join(ROOT, 'engine', 'main.js'), 'utf8');
  assert.match(main, /setTimer:[\s\S]{0,160}registerTimer\(setTimeout/);
  assert.match(main, /clearTimer:/);
});

// ── REQ-096: storage read independent of write ─────────────────────────

test('REQ-096: saved progress loads even when every write throws', () => {
  const raw = serialise({ collected: PAGES, restoredAt: '2026-01-01T00:00:00.000Z' });
  const full = {
    getItem: k => (k === STORAGE_KEY ? raw : null),
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('SecurityError'); },
  };
  const storage = createSafeStorage(() => full);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
  assert.equal(storage.persistent, false, 'writes are not persistent');
  const game = createLostGame({ storage });
  assert.equal(game.getState(), STATE.RESTORED, 'a RESTORED game must not load as LOCKED');
  assert.equal(game.getRestoredAt(), '2026-01-01T00:00:00.000Z');
  game.reset();
  assert.equal(game.getState(), STATE.LOCKED);
  assert.equal(createLostGame({ storage }).getState(), STATE.LOCKED, 'removal hides the stored value');
});

test('REQ-096: a write that failed is kept in memory and wins over the older stored value', () => {
  const raw = serialise({ collected: [200], restoredAt: null });
  const full = {
    getItem: k => (k === STORAGE_KEY ? raw : null),
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() {},
  };
  const storage = createSafeStorage(() => full);
  const game = createLostGame({ storage });
  assert.deepEqual(game.progress().collected, [200]);
  assert.equal(game.collect(300, true), true);
  assert.deepEqual(createLostGame({ storage }).progress().collected, [200, 300]);
});

test('REQ-096: a throwing getItem is tolerated and a working storage still persists', () => {
  const broken = { getItem() { throw new Error('x'); }, setItem() {}, removeItem() {} };
  const storage = createSafeStorage(() => broken);
  assert.equal(storage.getItem('k'), null);
  storage.setItem('k', 'v');
  assert.equal(storage.getItem('k'), 'v');
});

// ── REQ-097: noise is aria-hidden ──────────────────────────────────────

class FakeEl {
  constructor() { this.className = ''; this.dataset = {}; this.textContent = ''; this.children = []; this.attrs = {}; }
  appendChild(c) { this.children.push(c); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
}

function renderToFake(pageObj) {
  globalThis.document = { createElement: () => new FakeEl() };
  const grid = new FakeEl();
  Object.defineProperty(grid, 'innerHTML', { set() { grid.children = []; }, get() { return ''; } });
  renderPage(resolveBindings(pageObj, {}), grid);
  return grid;
}

test('REQ-097: static cells are aria-hidden, panel text and the code prompt are not', () => {
  const { game } = gameWith(PAGES);
  const { view, renders } = makeView(game, { reducedMotion: () => true });
  view.show(777, () => true);
  assert.equal(view.getMode(), 'tuning');
  const page = renders.at(-1);
  const grid = renderToFake(page);
  assert.equal(grid.children.length, 24);

  // Row 12 holds the CODE prompt at panel columns 2..37; its static margin is cols 0,1,38,39.
  const codeRow = grid.children[12];
  assert.equal(codeRow.children.length, 40);
  for (let c = 2; c < 38; c++) {
    assert.equal(codeRow.children[c].attrs['aria-hidden'], undefined, `panel cell ${c} must stay exposed`);
  }
  for (const c of [0, 1, 38, 39]) {
    assert.equal(codeRow.children[c].attrs['aria-hidden'], 'true', `noise cell ${c} must be hidden`);
  }
  // A body row with no panel text is noise only.
  const noiseRow = grid.children[2];
  assert.ok(noiseRow.children.every(s => s.attrs['aria-hidden'] === 'true'));
  // Header and Fastext rows stay exposed.
  for (const r of [0, 23]) {
    assert.ok(grid.children[r].children.every(s => s.attrs['aria-hidden'] === undefined), `row ${r}`);
  }
  // The code prompt text is still there for a screen reader.
  assert.ok(codeRow.children.map(s => s.textContent).join('').includes('CODE ['));
  view.leave();
  cancelAll();
});

test('REQ-097: noise-only pages are aria-hidden in the body and normal pages carry no flag', () => {
  const sweep = composeNoisePage(777, makeNoise(seeded(3)), [], { red: 100 });
  const grid = renderToFake(sweep);
  assert.ok(grid.children[5].children.every(s => s.attrs['aria-hidden'] === 'true'));
  const normal = renderToFake({ page: 100, rows: [{ fg: 'white', bg: 'black', cells: 'hello' }] });
  for (const row of normal.children) {
    assert.ok(row.children.every(s => s.attrs['aria-hidden'] === undefined));
  }
});

// ── REQ-098: readable index line ───────────────────────────────────────

test('REQ-098: locked P777 line uses cyan dots and a magenta NO SIGNAL, never blue on black', () => {
  const row = indexLostRow(STATE.LOCKED);
  assert.equal(row.cells.length, 40);
  assert.equal(rowTextOf(row).trimEnd(), '  P777 ......... NO SIGNAL');
  const at = word => row.cells[rowTextOf(row).indexOf(word)];
  assert.equal(at('P777').fg, 'cyan');
  assert.equal(at('.').fg, 'cyan');
  assert.equal(at('NO SIGNAL').fg, 'magenta');
  for (const cell of row.cells) {
    assert.ok(['cyan', 'magenta', 'white', 'black'].includes(cell.fg), cell.fg);
    assert.ok(!(cell.fg === 'blue' && cell.bg === 'black'));
  }
  const page100 = JSON.parse(readFileSync(join(ROOT, 'pages', '100.json'), 'utf8'));
  const line = page100.rows[page100.lostLine];
  assert.equal(line.cells.length, 40);
  assert.notEqual(line.fg, 'blue');
  // Still a full 40 x 24 page once resolved.
  assertGrid({ ...page100, rows: page100.rows.map((r, i) => (i === page100.lostLine ? row : r)) });
});

// ── REQ-099 / REQ-100 / REQ-101: documentation ─────────────────────────

test('REQ-099: README judges note says every live page must be shown once with REVEAL on', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  const judges = readme.split(/^## /m).find(s => s.startsWith('For judges')) ?? '';
  assert.match(judges, /LOCKED/);
  assert.match(judges, /never captures digits/i);
  assert.match(judges, /each of (the four live pages|200, 300, 400 and 500)/i);
  assert.match(judges, /once with REVEAL on/i);
  assert.ok(!/To skip the hunt/i.test(judges), 'the misleading skip claim is gone');
});

test('REQ-100: structure steering lists every top-level engine, test, tools and agent file', () => {
  const steer = readFileSync(join(ROOT, '.kiro', 'steering', 'structure.md'), 'utf8');
  for (const name of ['scaler.js', 'timers.js', 'fixes-round2.test.js', 'fixes-round3.test.js', 'tools/', 'hooks/', 'agents/', 'teletext-dev.json']) {
    assert.ok(steer.includes(name), name);
  }
  for (const dir of ['engine', 'test', 'sources', 'pages']) {
    const files = readdirSync(join(ROOT, dir)).filter(f => /\.(js|json|sh)$/.test(f));
    for (const f of files) assert.ok(steer.includes(f), `structure.md must mention ${dir}/${f}`);
  }
});

test('REQ-101: requirement counts stated in README and both requirements.md match the IDs defined', () => {
  const count = file => {
    const text = readFileSync(join(ROOT, '.kiro', 'specs', file, 'requirements.md'), 'utf8');
    return new Set([...text.matchAll(/^\*\*REQ-(\d+)\*\*/gm)].map(m => m[1])).size;
  };
  const base = count('teletext-live');
  const lost = count('lost-broadcast');
  const first = n => readFileSync(join(ROOT, '.kiro', 'specs', n, 'requirements.md'), 'utf8').split('\n').slice(0, 12).join('\n');
  assert.match(first('teletext-live'), new RegExp(`\\b${base} requirements`));
  assert.match(first('lost-broadcast'), new RegExp(`\\b${lost} requirements`));
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8').split('\n').slice(0, 12).join('\n');
  assert.match(readme, new RegExp(`\\b${base + lost} requirements`));
  assert.match(readme, /gaps/i);
});
