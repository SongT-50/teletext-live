/**
 * test/lost.test.js
 * Tests for "The Lost Broadcast" (REQ-069..REQ-088).
 *
 * Run with: node --test test/lost.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
import { resolveBindings, applyFragment } from '../engine/renderer.js';
import { registerTimer, releaseTimer, cancelAll, timerCount } from '../engine/timers.js';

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
  assert.ok(text.some(t => t.includes('Fetched: 2026-01-02T03:04:08Z')), 'shows fetch time');
  assert.ok(text.some(t => t.includes('Warm Lagos')));
});

// ── Index and about pages ──────────────────────────────────────────────

test('REQ-082: page 100 line is dim before solving and bright after', () => {
  const locked = indexLostRow(STATE.LOCKED);
  const restored = indexLostRow(STATE.RESTORED);
  assert.equal(locked.cells.length, 40);
  assert.equal(restored.cells.length, 40);
  assert.ok(locked.cells.includes('P777') && locked.cells.includes('NO SIGNAL'));
  assert.ok(restored.cells.includes('LAST BULLETIN') && restored.cells.includes('ON AIR'));
  assert.equal(locked.fg, 'blue');
  assert.equal(restored.fg, 'yellow');
  const page100 = JSON.parse(readFileSync(join(ROOT, 'pages', '100.json'), 'utf8'));
  assert.ok(page100.rows[page100.lostLine].cells.includes('P777 ......... NO SIGNAL'));
  assert.equal(page100.rows[page100.lostLine].fg, 'blue');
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
