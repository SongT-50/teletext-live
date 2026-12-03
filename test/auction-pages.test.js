/**
 * Rules round 3 (2026-12-03), REQ-235 to REQ-238: sources/auction.js and pages 620 and 621.
 * No network: globalThis.fetch is replaced while a check runs. The data is a synthetic
 * latest.json (test/fixtures/auction.json); no key is involved anywhere.
 */
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { fetch as auctionFetch } from '../sources/auction.js';
import { resolveBindings, PLACEHOLDER } from '../engine/renderer.js';
import { layoutSubPages } from '../engine/main.js';
import { validatePage, validateIndex, validateKiosk } from '../tools/validate-pages.mjs';
import { sextantPattern } from '../engine/mosaic.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (...p) => JSON.parse(readFileSync(join(ROOT, ...p), 'utf8'));
const FIXTURE = readJson('test', 'fixtures', 'auction.json');
const P620 = readJson('pages', '620.json');
const P621 = readJson('pages', '621.json');
const NO_DATA = 'NO SETTLED DATA YET';

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

/** Install a fetch that answers the static file; returns the calls. */
function serve(body, { status = 200, text = null } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return new Response(text ?? JSON.stringify(body), { status });
  };
  return calls;
}
const item = (over = {}) => ({
  ko: '가', en: 'Item', romanised: false, avgKrwPerKg: 1000, highKrwPerKg: 1500, lowKrwPerKg: 500,
  kg: 5000, prevKg: 5000, amountKrw: 5_000_000, changePct: 1, kgChangePct: 0, ...over,
});
const file = (items, over = {}) => ({ ...FIXTURE, items, counts: { rows: items.length, items: items.length }, ...over });
const textOf = (resolved) => resolved.rows.map((r) => r.cells.map((c) => c.ch).join(''));
const cps = (s) => [...s].length;
/** The four columns of an item row: name 1-15, price 17-23, change 25-30, tonnes 32-38. */
const cols = (c) => ({ name: c.slice(1, 16).trim(), price: c.slice(17, 24).trim(), chg: c.slice(25, 31).trim(), ton: c.slice(32, 39).trim() });

/** Draw page `def` with adapter bindings the way the engine does (all sub-pages for a __rows__ page). */
function draw(def, result) {
  const b = result.bindings;
  const layout = b.__rows__ ? layoutSubPages(def, b) : null;
  const { __rows__, ...plain } = b;
  if (!layout) return [resolveBindings(def, { ...plain, fetchTime: result.fetchTime })];
  return layout.subPages.map((data) => resolveBindings({ ...def, rows: [...layout.staticBefore, ...data, ...layout.staticAfter] }, { ...plain, fetchTime: result.fetchTime }));
}
const expectGrid = (resolved, label) => {
  assert.equal(resolved.rows.length, 24, `${label}: 24 rows`);
  resolved.rows.forEach((r, i) => assert.equal(r.cells.length, 40, `${label}: row ${i} has 40 cells`));
};

// ---- the adapter --------------------------------------------------------------

describe('REQ-235: sources/auction.js', () => {
  test('reads the same-origin file, no key, with a timeout, and returns the usual shape', async () => {
    const calls = serve(FIXTURE);
    const r = await auctionFetch();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'data/auction/latest.json');
    assert.ok(calls[0].init.signal instanceof AbortSignal);
    assert.ok(!/serviceKey|https?:/i.test(calls[0].url));
    assert.equal(r.error, undefined);
    assert.equal(r.fetchTime, '2026-12-02T03:00:00Z');
    assert.match(r.sourceUrl, /^https:\/\/apis\.data\.go\.kr\//);
    assert.ok(r.bodyBytes > 500);
    assert.equal(r.bindings.headline, 'SETTLED Fri 27 Nov  vs Thu 26 Nov');
  });

  test('item rows: name, price right-aligned, arrow and percent, tonnes; colour follows the direction', async () => {
    serve(FIXTURE);
    const rows = JSON.parse((await auctionFetch()).bindings.__rows__);
    assert.equal(rows.length, 8);
    for (const r of rows) assert.equal(cps(r.cells), 40);
    const by = Object.fromEntries(rows.map((r) => [r.cells.slice(1, 16).trim(), r]));
    assert.deepEqual(cols(by['Napa cabbage'].cells), { name: 'Napa cabbage', price: '952', chg: '▲ 3.2%', ton: '133t' });
    assert.equal(by['Napa cabbage'].fg, 'green');
    assert.deepEqual(cols(by.Onion.cells), { name: 'Onion', price: '1,266', chg: '▼ 2.4%', ton: '39.2t' });
    assert.equal(by.Onion.fg, 'red');
    assert.deepEqual(cols(by.Radish.cells), { name: 'Radish', price: '217', chg: '= 0.0%', ton: '113t' });
    assert.equal(by.Radish.fg, 'white');
    assert.equal(cols(by['Green onion'].cells).chg, '▼ 8.1%');
    assert.deepEqual(cols(by['Ganada*'].cells), { name: 'Ganada*', price: '1,500', chg: 'n/a', ton: '1.2t' });
    assert.equal(by['Ganada*'].fg, 'white');
    assert.ok(by.Onion.cells.slice(17, 24).startsWith('  '), 'price is right-aligned in 7 columns');
    assert.equal(by.Onion.cells.slice(17, 24), '  1,266');
  });

  test('every row carries an arrow, an equals sign or n/a, so colour is never the only signal', async () => {
    serve(FIXTURE);
    for (const r of JSON.parse((await auctionFetch()).bindings.__rows__)) assert.match(r.cells, /[▲▼=]|n\/a/);
  });

  test('items come out sorted by amount, largest first', async () => {
    serve(file([item({ en: 'Small', amountKrw: 10 }), item({ en: 'Big', amountKrw: 99 }), item({ en: 'Mid', amountKrw: 50 })]));
    const rows = JSON.parse((await auctionFetch()).bindings.__rows__);
    assert.deepEqual(rows.map((r) => r.cells.slice(1, 16).trim()), ['Big', 'Mid', 'Small']);
  });

  test('long names are cut to 15 columns, the romanised star stays, Hangul in a name never reaches the grid', async () => {
    serve(file([
      item({ en: 'An extremely long produce name that goes on', amountKrw: 5 }),
      item({ en: 'Romanised long name here', romanised: true, amountKrw: 4 }),
      item({ en: '배추', amountKrw: 3 }),
      item({ en: undefined, amountKrw: 2 }),
    ]));
    const rows = JSON.parse((await auctionFetch()).bindings.__rows__);
    assert.equal(rows[0].cells.slice(0, 16), ' An extremely lo');
    assert.equal(rows[1].cells.slice(1, 16), 'Romanised long*');
    for (const r of rows) { assert.equal(cps(r.cells), 40); assert.match(r.cells, /^[\x20-\x7e▲▼]+$/); }
  });

  test('big and odd numbers keep the columns: 100,000 KRW/kg, +1,200 %, tonnes over 1,000, missing values', async () => {
    serve(file([
      item({ en: 'A', avgKrwPerKg: 100000, changePct: 1200, kg: 2_500_000, amountKrw: 9 }),
      item({ en: 'B', avgKrwPerKg: null, changePct: -99.96, kg: null, amountKrw: 8 }),
      item({ en: 'C', avgKrwPerKg: 5, changePct: 0.04, kg: 400, amountKrw: 7 }),
      item({ en: 'D', avgKrwPerKg: 5, changePct: 123.4, kg: 999_999, amountKrw: 6 }),
    ]));
    const rows = JSON.parse((await auctionFetch()).bindings.__rows__);
    assert.deepEqual(cols(rows[0].cells), { name: 'A', price: '100,000', chg: '▲>999%', ton: '2,500t' });
    assert.deepEqual(cols(rows[1].cells), { name: 'B', price: '--', chg: '▼ 100%', ton: '--' });
    assert.deepEqual(cols(rows[2].cells), { name: 'C', price: '5', chg: '= 0.0%', ton: '0.4t' });
    assert.deepEqual(cols(rows[3].cells), { name: 'D', price: '5', chg: '▲ 123%', ton: '1,000t' });
    for (const r of rows) assert.equal(cps(r.cells), 40);
  });

  test('no data: 404, an empty body, no items and no settled date all give NO SETTLED DATA YET as a normal result', async () => {
    const cases = [
      () => serve(null, { status: 404, text: 'Not found' }),
      () => serve(null, { text: '' }),
      () => serve(null, { text: '   \n' }),
      () => serve(null, { text: '{}' }),
      () => serve(file([])),
      () => serve({ ...FIXTURE, settledDate: null }),
      () => serve({ ...FIXTURE, items: 'nope' }),
    ];
    for (const setup of cases) {
      setup();
      const r = await auctionFetch();
      assert.equal(r.error, undefined);
      assert.equal(r.bindings.headline, NO_DATA);
      assert.match(r.fetchTime, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
      assert.ok(JSON.parse(r.bindings.__rows__).length >= 2);
      assert.match(r.bindings.rise1, /NO SETTLED DATA YET|No auction/i);
    }
  });

  test('a failed request or a broken body is an error (the engine cache and DATA ERROR page apply)', async () => {
    for (const make of [() => serve(null, { status: 500, text: 'boom' }), () => serve(null, { status: 503, text: '' }), () => serve(null, { text: '{not json' }), () => { globalThis.fetch = async () => { throw new Error('offline'); }; }]) {
      make();
      const r = await auctionFetch();
      assert.equal(typeof r.error, 'string');
      assert.deepEqual(r.bindings, {});
      assert.equal(r.fetchTime, null);
      assert.match(r.sourceUrl, /^https:\/\//);
    }
  });

  test('the settled-date line: no comparison date, a bad date, month and weekday names', async () => {
    serve({ ...FIXTURE, compareDate: null });
    assert.equal((await auctionFetch()).bindings.headline, 'SETTLED Fri 27 Nov  no earlier day');
    serve({ ...FIXTURE, settledDate: '2026-12-01', compareDate: '2026-11-30' });
    assert.equal((await auctionFetch()).bindings.headline, 'SETTLED Tue 01 Dec  vs Mon 30 Nov');
    serve({ ...FIXTURE, compareDate: 'garbage' });
    assert.equal((await auctionFetch()).bindings.headline, 'SETTLED Fri 27 Nov  no earlier day');
  });
});

// ---- movers ------------------------------------------------------------------------

describe('REQ-237: movers', () => {
  const rise = (en, pct, over = {}) => item({ en, changePct: pct, avgKrwPerKg: 1000, kg: 5000, prevKg: 5000, amountKrw: 100 + Math.round(Math.abs(pct)), ...over });

  test('five largest rises and falls; only items with 1,000 kg on both dates; sorted by size of change', async () => {
    const items = [
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => rise(`Up${n}`, n)),
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => rise(`Dn${n}`, -n)),
      rise('Thin1', 99, { kg: 999 }),
      rise('Thin2', -99, { prevKg: 999 }),
      rise('Edge', 50, { kg: 1000, prevKg: 1000 }),
      rise('NoCmp', null, { prevKg: null }),
      rise('Flat', 0),
    ];
    serve(file(items));
    const b = (await auctionFetch()).bindings;
    const names = (keys) => keys.map((k) => b[k].slice(1, 16).trim());
    assert.deepEqual(names(['rise1', 'rise2', 'rise3', 'rise4', 'rise5']), ['Edge', 'Up7', 'Up6', 'Up5', 'Up4']);
    assert.deepEqual(names(['fall1', 'fall2', 'fall3', 'fall4', 'fall5']), ['Dn7', 'Dn6', 'Dn5', 'Dn4', 'Dn3']);
    assert.match(b.rise1, /▲50\.0%/);
    assert.match(b.fall1, /▼ 7\.0%/);
  });

  test('fewer than five of a kind: the rest say -- none --; no comparison date says so', async () => {
    serve(FIXTURE);
    const b = (await auctionFetch()).bindings;
    assert.deepEqual([b.rise1, b.rise2, b.rise3].map((s) => s.slice(1, 16).trim()), ['Mandarin', 'Napa cabbage', 'Garlic']);
    assert.match(b.rise4, /-- none --/);
    assert.match(b.rise5, /-- none --/);
    assert.deepEqual([b.fall1, b.fall2].map((s) => s.slice(1, 16).trim()), ['Green onion', 'Onion']);
    assert.match(b.fall3, /-- none --/);
    serve({ ...FIXTURE, compareDate: null, items: FIXTURE.items.map((i) => ({ ...i, changePct: null, kgChangePct: null, prevKg: null })) });
    const n = (await auctionFetch()).bindings;
    assert.match(n.rise1, /no earlier day/i);
    assert.match(n.fall1, /-- none --/);
  });

  test('the bar is built with sextant cells, grows with the change and the largest fills it', async () => {
    serve(FIXTURE);
    const b = (await auctionFetch()).bindings;
    const bar = (s) => [...s].slice(32, 38);
    const filled = (s) => bar(s).reduce((n, ch) => n + (ch === '█' ? 2 : ch === '▌' ? 1 : sextantPattern(ch) > 0 ? 1 : 0), 0);
    assert.equal(filled(b.rise1), 12, 'the largest change among the ten fills the bar');
    assert.ok(filled(b.rise2) < filled(b.rise1));
    assert.ok(filled(b.rise3) < filled(b.rise2));
    assert.ok(filled(b.fall2) < filled(b.fall1));
    for (const k of ['rise1', 'rise2', 'rise3', 'fall1', 'fall2']) { assert.equal(cps(b[k]), 40); assert.ok(filled(b[k]) >= 1); }
  });
});

// ---- the two pages -------------------------------------------------------------------

describe('REQ-236/237: pages 620 and 621', () => {
  test('both page files pass the validator and name their source, credit and fastext', () => {
    for (const [n, def] of [[620, P620], [621, P621]]) {
      assert.deepEqual(validatePage(`${n}.json`, def), []);
      assert.equal(def.source, 'auction');
      assert.ok(def.refreshSeconds >= 60);
      assert.ok(Object.values(def.fastext).includes(100));
      assert.equal(def.fragment, undefined);
      assert.ok(def.credit.some((c) => c.url === 'https://www.data.go.kr/'), 'portal credited with its link');
      assert.ok(def.credit.length >= 2);
      for (const c of def.credit) assert.ok(c.licence === undefined && c.licenceUrl === undefined, 'no licence is claimed: not verified');
    }
    assert.equal(P620.title, 'DAEJEON AUCTION');
    assert.equal(P621.title, 'AUCTION MOVERS');
    assert.equal(P620.subPageRotateSeconds, 10);
  });

  test('620: the rows hold the header line, the settled-prices statement, the source and the fetch time', () => {
    const cells = P620.rows.map((r) => r.cells);
    assert.equal(cells[1].trim(), '{{headline}}');
    assert.equal(P620.rows[1].doubleHeight, true);
    assert.equal(P620.rows[1].fg, 'yellow');
    assert.equal(P620.rows[1].bg, 'blue');
    assert.equal(cells.filter((c) => c.trim() === '__rows__').length, 1);
    assert.ok(cells.some((c) => c.includes('Settled prices/market totals/public data')));
    assert.ok(cells.some((c) => c.includes('apis.data.go.kr') && c.includes('*=romanised')));
    assert.ok(cells.some((c) => c.includes('Fetched: {{fetchTime}}')));
    assert.ok(cells.some((c) => c.includes('DAEJEON AUCTION')));
    assert.ok(!cells.some((c) => /today/i.test(c) && !/not today/i.test(c)), 'never presented as today');
  });

  test('620 with the fixture: 24 x 40, the statement, the header, the item rows', async () => {
    serve(FIXTURE);
    const [one] = draw(P620, await auctionFetch());
    expectGrid(one, '620');
    const t = textOf(one);
    assert.equal(t[1].trimEnd(), 'SETTLED Fri 27 Nov  vs Thu 26 Nov');
    assert.ok(t.some((l) => l.includes('Settled prices/market totals/public data')));
    assert.ok(t.some((l) => l.includes('Fetched: 2026-12-02T03:00:00Z')));
    assert.ok(t.some((l) => /Napa cabbage\s+952 ▲ 3\.2%/.test(l)));
    assert.ok(!t.join('\n').includes(PLACEHOLDER));
  });

  test('620 rotates through ALL items, 16 per sub-page, and every sub-page is 24 x 40', async () => {
    const many = Array.from({ length: 41 }, (_, i) => item({ en: `Item ${i}`, amountKrw: 1000 - i, changePct: (i % 3) - 1 }));
    serve(file(many));
    const result = await auctionFetch();
    const layout = layoutSubPages(P620, result.bindings);
    assert.deepEqual(layout.subPages.map((s) => s.length), [16, 16, 9]);
    const pages = draw(P620, result);
    assert.equal(pages.length, 3);
    pages.forEach((p, i) => expectGrid(p, `620 sub-page ${i + 1}`));
    const seen = pages.flatMap((p) => textOf(p)).filter((l) => /^ Item \d+/.test(l));
    assert.equal(seen.length, 41);
  });

  test('620 with long names and big numbers stays 24 x 40', async () => {
    serve(file(Array.from({ length: 20 }, (_, i) => item({ en: 'Name '.repeat(12), avgKrwPerKg: 100000, changePct: 5000, kg: 1e9, amountKrw: 100 - i }))));
    draw(P620, await auctionFetch()).forEach((p, i) => expectGrid(p, `long ${i}`));
  });

  test('620 and 621 with no data: 24 x 40 and the state in the headline', async () => {
    serve(null, { status: 404, text: 'nope' });
    const r = await auctionFetch();
    for (const [def, label] of [[P620, '620'], [P621, '621']]) {
      for (const p of draw(def, r)) {
        expectGrid(p, `${label} no data`);
        const t = textOf(p).join('\n');
        assert.ok(t.includes(NO_DATA), `${label} shows ${NO_DATA}`);
        assert.ok(!t.includes(PLACEHOLDER));
      }
    }
  });

  test('621 with the fixture: 24 x 40, threshold stated, both blocks, same statement', async () => {
    serve(FIXTURE);
    const [p] = draw(P621, await auctionFetch());
    expectGrid(p, '621');
    const t = textOf(p);
    assert.ok(t.some((l) => /1,000 kg/.test(l) && /both/.test(l)));
    assert.ok(t.some((l) => l.includes('Settled prices/market totals/public data')));
    assert.ok(t.some((l) => l.includes('Fetched: 2026-12-02T03:00:00Z')));
    assert.ok(t.some((l) => /^ Mandarin\s+2,850 ▲12\.5%/.test(l)));
    assert.ok(t.some((l) => /^ Green onion\s+1,980 ▼ 8\.1%/.test(l)));
    assert.ok(t.some((l) => l.includes('RISES')) && t.some((l) => l.includes('FALLS')));
    assert.equal(P621.rows.filter((r) => /\{\{rise\d\}\}/.test(r.cells)).every((r) => r.fg === 'green'), true);
    assert.equal(P621.rows.filter((r) => /\{\{fall\d\}\}/.test(r.cells)).every((r) => r.fg === 'red'), true);
    assert.ok(!t.join('\n').includes(PLACEHOLDER));
  });

  test('621 with long names stays 24 x 40', async () => {
    serve(file(Array.from({ length: 12 }, (_, i) => item({ en: 'Very long produce name '.repeat(3), changePct: (i - 6) * 40, amountKrw: i + 1 }))));
    expectGrid(draw(P621, await auctionFetch())[0], '621 long');
  });

  test('only the eight teletext colours are used and no row is concealed', () => {
    const ok = new Set(['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']);
    for (const def of [P620, P621]) for (const r of def.rows) { assert.ok(ok.has(r.fg) && ok.has(r.bg)); assert.ok(!r.conceal); }
  });
});

// ---- the font has the glyphs ------------------------------------------------------------

/** Does the sfnt font file map this code point? (cmap formats 4 and 12) */
function fontHas(buf, cp) {
  const u16 = (o) => buf.readUInt16BE(o);
  const u32 = (o) => buf.readUInt32BE(o);
  let cmap = -1;
  for (let i = 0; i < u16(4); i++) if (buf.toString('ascii', 12 + i * 16, 16 + i * 16) === 'cmap') cmap = u32(12 + i * 16 + 8);
  assert.ok(cmap >= 0, 'cmap table');
  for (let i = 0; i < u16(cmap + 2); i++) {
    const sub = cmap + u32(cmap + 4 + i * 8 + 4);
    const fmt = u16(sub);
    if (fmt === 12) {
      for (let g = 0; g < u32(sub + 12); g++) { const o = sub + 16 + g * 12; if (cp >= u32(o) && cp <= u32(o + 4)) return true; }
    } else if (fmt === 4) {
      const segs = u16(sub + 6) / 2;
      for (let s = 0; s < segs; s++) if (cp <= u16(sub + 14 + s * 2) && cp >= u16(sub + 16 + segs * 2 + s * 2)) return true;
    }
  }
  return false;
}

describe('REQ-236: the font has the glyphs the pages use', () => {
  test('bedstead.otf maps the arrows, the bar blocks, the sextants and printable ASCII', () => {
    const buf = readFileSync(join(ROOT, 'fonts', 'bedstead.otf'));
    for (const cp of [0x25b2, 0x25bc, 0x2588, 0x258c, 0x1fb00, 0x1fb3b, 0x3d, 0x2a, 0x25, 0x2c, 0x2f]) assert.ok(fontHas(buf, cp), cp.toString(16));
    assert.ok(!fontHas(buf, 0xac00), 'no Hangul in the font, which is why the grid never shows it');
  });

  test('every character the adapter writes into a row is in the font', async () => {
    const buf = readFileSync(join(ROOT, 'fonts', 'bedstead.otf'));
    serve(FIXTURE);
    const b = (await auctionFetch()).bindings;
    const all = [...JSON.parse(b.__rows__).map((r) => r.cells), ...Object.entries(b).filter(([k]) => k !== '__rows__').map(([, v]) => v)].join('');
    for (const ch of new Set(all)) assert.ok(fontHas(buf, ch.codePointAt(0)), `U+${ch.codePointAt(0).toString(16)} ${ch}`);
  });
});

// ---- index, kiosk, log, contract ---------------------------------------------------------

describe('REQ-238: index, kiosk and kiosk log', () => {
  const pages = () => new Map(['100', '101', '110', '200', '300', '400', '500', '600', '610', '620', '621', '777', '778', '900', '910', '920'].map((n) => [Number(n), readJson('pages', `${n}.json`)]));

  test('620 and 621 are in the first empty index slots, in the kiosk after 610, and the validators pass', () => {
    const idx = readJson('pages', '100.json');
    const list = idx.rows.slice(idx.listRows[0], idx.listRows[1] + 1).map((r) => r.cells).join('');
    assert.ok(list.includes(' 620 Auction prices '));
    assert.ok(list.includes(' 621 Auction movers '));
    assert.ok(list.indexOf(' 610 ') < list.indexOf(' 620 ') && list.indexOf(' 620 ') < list.indexOf(' 621 '));
    const k = idx.kiosk;
    assert.equal(k[k.indexOf(610) + 1], 620);
    assert.equal(k[k.indexOf(620) + 1], 621);
    assert.ok(!k.includes(910) && !k.includes(920) && !k.includes(777));
    const m = pages();
    assert.deepEqual(validateIndex(m), []);
    assert.deepEqual(validateKiosk(m), []);
  });

  test('auction has a slot in SOURCE_ORDER of the kiosk log', () => {
    assert.match(readFileSync(join(ROOT, 'engine', 'kiosk-log-view.js'), 'utf8'), /SOURCE_ORDER = \[[^\]]*'auction'/);
  });

  test('both pages are in the page-contract registry', () => {
    const t = readFileSync(join(ROOT, 'test', 'pages-from-api.test.js'), 'utf8');
    assert.match(t, /page: 620, source: 'auction'/);
    assert.match(t, /page: 621, source: 'auction'/);
  });
});

describe('REQ-229/242: no key in the browser side, no network in the tests', () => {
  const walk = (dir, out = []) => {
    for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p, out); else out.push(p);
    }
    return out;
  };
  const WORD = ['service', 'Key'].join(''); // built, so this file does not trip its own scan

  test('index.html, engine/, sources/, pages/, data/ and the fixtures never mention the key parameter', () => {
    const files = ['index.html', ...walk('engine'), ...walk('sources'), ...walk('pages'), ...walk('data'), ...walk('test/fixtures')];
    for (const f of files) assert.ok(!readFileSync(join(ROOT, f), 'utf8').includes(WORD), f);
  });

  test('the adapter never requests the portal and reads no environment', () => {
    const src = readFileSync(join(ROOT, 'sources', 'auction.js'), 'utf8');
    assert.ok(!/fetch\(\s*(SOURCE_URL|['"`]https)/.test(src));
    assert.ok(!/process\.|import\.meta\.env|DATA_GO_KR/.test(src));
    assert.deepEqual([...src.matchAll(/^import .*$/gm)].map((m) => m[0]), ["import { bitmapToSextants } from '../engine/mosaic.js';"]);
  });

  test('no test file reaches the portal: a real request needs fetch with the portal host', () => {
    for (const f of walk('test').filter((p) => p.endsWith('.js'))) {
      const src = readFileSync(join(ROOT, f), 'utf8');
      assert.ok(!/\bfetch\(\s*['"`]https:\/\/apis\.data\.go\.kr/.test(src), f);
    }
  });
});

import { readdirSync } from 'node:fs';
