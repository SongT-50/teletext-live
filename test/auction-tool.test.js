/**
 * Rules round 3 (2026-12-03), REQ-229 to REQ-234 and REQ-242: tools/fetch-auction.mjs.
 *
 * Every number here comes from a small synthetic fixture: the two produce house codes of REQ-243 and a
 * third invented code, invented origins and invented prices. No test needs the network or a key: fetch, the clock and
 * the key are injected, and files go to a temporary folder that the suite removes.
 */
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  toNumber, findRows, classifyBody, keepRow, aggregateDay, pickDates, buildOutput,
  romanise, englishName, redact, koreaToday, datesBack, run, MARKET_CODE, API_URL, PRODUCE_HOUSES,
} from '../tools/fetch-auction.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAMES = JSON.parse(readFileSync(join(ROOT, 'data', 'auction', 'names.json'), 'utf8'));
const FAKE_KEY = 'TEST-KEY-NOT-REAL+/abc==';
const tmp = mkdtempSync(join(tmpdir(), 'ttl-auction-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

// ---- synthetic rows ---------------------------------------------------------

/** One API row. q = kg per package, kg = row total kg, krw = row total price, lw/hg = low/high price per package. */
function row({ corp, item, q = 10, kg, krw, lw = 1000, hg = 2000, cls = '채소류', origin = 'ORIGIN-X' }) {
  return {
    corp_cd: corp, gds_lclsf_cd: '06', gds_lclsf_nm: cls, gds_mclsf_nm: item,
    gds_sclsf_nm: 'VARIETY-1', grd_nm: 'GRADE-1', unit_qty: q, unit_tot_qty: kg, totprc: krw,
    avgprc: Math.round(krw / Math.max(1, kg / q)), lwprc: lw, hgprc: hg, plor_nm: origin,
  };
}
const A = '25000301'; // the two produce houses of REQ-243
const B = '25000302';
const C = '25000399'; // a third house (invented code): produce class on its rows, seafood prices

// Settled day: 2026-11-29 (both houses). Compare day: 2026-11-27 (both houses).
const SETTLED_ROWS = [
  row({ corp: A, item: '배추', q: 10, kg: 1000, krw: 1_000_000, lw: 8000, hg: 12000 }),   // 1000/kg, low 800, high 1200
  row({ corp: B, item: '배추', q: 20, kg: 3000, krw: 2_100_000, lw: 12000, hg: 18000 }),  // 700/kg, low 600, high 900
  row({ corp: A, item: '무', q: 18, kg: 900, krw: 270_000, lw: 4000, hg: 7000 }),         // 300/kg
  row({ corp: B, item: '양파', q: 20, kg: 2000, krw: 2_400_000, lw: 20000, hg: 30000 }), // 1200/kg
  row({ corp: A, item: '가나다', q: 1, kg: 100, krw: 100_000, lw: 900, hg: 1100 }),        // not in names.json
  // rows that must be dropped
  row({ corp: A, item: '광어', cls: '수산물', kg: 500, krw: 5_000_000 }),
  row({ corp: B, item: '한우', cls: '축산물', kg: 500, krw: 9_000_000 }),
  row({ corp: A, item: '배추', kg: 800, krw: 0 }),
  row({ corp: B, item: '배추', kg: 0, krw: 800_000 }),
  row({ corp: A, item: '배추', kg: 10, krw: 2_000_000 }),                                  // 200,000 KRW/kg: entry error
  // the third house: produce class, seafood prices; the allow-list must drop these (REQ-243)
  row({ corp: C, item: '게', kg: 300, krw: 18_000_000 }),                                  // 60,000/kg
  row({ corp: C, item: '오징어', kg: 200, krw: 3_400_000 }),                               // 17,000/kg
  row({ corp: C, item: '배추', kg: 5000, krw: 50_000_000 }),                               // a produce item that would move the totals
];
const COMPARE_ROWS = [
  row({ corp: A, item: '배추', q: 10, kg: 5000, krw: 3_500_000 }),                         // 700/kg
  row({ corp: B, item: '무', q: 18, kg: 1500, krw: 525_000 }),                             // 350/kg
];
// One produce house plus the third house: the old rule counted two houses on this day (REQ-243).
const ONE_HOUSE_ROWS = [row({ corp: A, item: '배추', kg: 100, krw: 90_000 }), row({ corp: C, item: '게', kg: 100, krw: 6_000_000 })];
const OTHER_ONE_HOUSE_ROWS = [row({ corp: B, item: '무', kg: 100, krw: 30_000 })];
const SEAFOOD_HOUSE_ROWS = [row({ corp: A, item: '배추', kg: 100, krw: 90_000 }), row({ corp: B, item: '광어', cls: '수산물', kg: 100, krw: 900_000 })];
const DAYS = {
  '2026-12-02': [], '2026-12-01': [], '2026-11-30': ONE_HOUSE_ROWS, '2026-11-29': SETTLED_ROWS,
  '2026-11-28': SEAFOOD_HOUSE_ROWS, '2026-11-27': COMPARE_ROWS,
};
const NOW = new Date('2026-12-02T03:00:00Z'); // 12:00 in Korea

const envelope = (rows) => ({
  response: {
    header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
    body: { items: rows.length ? { item: rows } : '', totalCount: rows.length, pageNo: 1, numOfRows: 50000 },
  },
});
const dateOf = (url) => new URL(url).searchParams.get('cond[trd_clcln_ymd::EQ]');

/** Injected fetch: answers by date, records every URL it was asked for. */
function fakeFetch(days = DAYS, override = null) {
  const calls = [];
  const fn = async (url) => {
    calls.push(String(url));
    if (override) { const r = override(String(url)); if (r) return r; }
    const rows = days[dateOf(url)] ?? [];
    return new Response(JSON.stringify(envelope(rows)), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fn, calls };
}
function runTool(argv, { env = { DATA_GO_KR_API_KEY: FAKE_KEY }, fetchImpl, now = NOW } = {}) {
  let stdout = '';
  let stderr = '';
  return run({ argv, env, fetchImpl, now, stdout: (s) => { stdout += s; }, stderr: (s) => { stderr += s; } })
    .then((code) => ({ code, stdout, stderr }));
}
const outFile = (name) => join(tmp, name);

// ---- reading the API body ---------------------------------------------------

describe('REQ-230: reading the API body', () => {
  test('toNumber reads numbers and numeric strings, and gives NaN for junk', () => {
    assert.equal(toNumber(12), 12);
    assert.equal(toNumber('1,234.5'), 1234.5);
    assert.equal(toNumber(' 7 '), 7);
    for (const bad of ['', 'abc', null, undefined, {}, [], NaN, Infinity]) assert.ok(Number.isNaN(toNumber(bad)), String(bad));
  });

  test('findRows finds the array of rows wherever it sits', () => {
    const rows = [row({ corp: A, item: '무', kg: 1, krw: 1 })];
    assert.deepEqual(findRows(envelope(rows)), rows);
    assert.deepEqual(findRows({ a: { b: [{ x: 1 }], c: { d: { data: rows } } } }), rows);
    assert.deepEqual(findRows(rows), rows);
  });

  test('findRows wraps a single row object and returns null when there is none', () => {
    const one = row({ corp: A, item: '무', kg: 1, krw: 1 });
    assert.deepEqual(findRows({ response: { body: { items: { item: one } } } }), [one]);
    assert.equal(findRows({ response: { body: { items: '' } } }), null);
    assert.equal(findRows('<xml/>'), null);
    assert.equal(findRows(null), null);
  });

  test('classifyBody tells rows, an empty day and an error apart', () => {
    assert.equal(classifyBody(envelope(SETTLED_ROWS)).kind, 'rows');
    assert.equal(classifyBody(envelope([])).kind, 'empty');
    assert.equal(classifyBody({ response: { header: { resultCode: '00' }, body: { items: [], totalCount: 0 } } }).kind, 'empty');
    assert.equal(classifyBody({ totalCount: 0, data: [] }).kind, 'empty');
  });

  test('an API error body is an error, not an empty day', () => {
    const bad = { response: { header: { resultCode: '30', resultMsg: 'SERVICE KEY IS NOT REGISTERED ERROR.' } } };
    const r = classifyBody(bad);
    assert.equal(r.kind, 'error');
    assert.match(r.message, /SERVICE KEY IS NOT REGISTERED/);
    assert.equal(classifyBody({ resultCode: '99', resultMsg: 'x' }).kind, 'error');
    assert.equal(classifyBody({ code: -4, msg: 'x' }).kind, 'error');
    assert.equal(classifyBody('<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg></cmmMsgHeader></OpenAPI_ServiceResponse>').kind, 'error');
    assert.equal(classifyBody({ something: 'else' }).kind, 'error', 'an unknown shape is never taken for an empty day');
    assert.equal(classifyBody(null).kind, 'error');
  });

  test('a page with fewer rows than its total count is an error (a partial day gives wrong totals)', () => {
    const body = envelope(SETTLED_ROWS.slice(0, 3));
    body.response.body.totalCount = 10;
    const r = classifyBody(body);
    assert.equal(r.kind, 'error');
    assert.match(r.message, /3 of 10/);
  });
});

// ---- the produce filter and the aggregation ---------------------------------

describe('REQ-232: filter and per-item numbers', () => {
  test('keepRow drops seafood, livestock, zero price, zero weight, entry errors and unnamed rows', () => {
    assert.ok(keepRow(row({ corp: A, item: '무', kg: 100, krw: 30_000 })));
    assert.equal(keepRow(row({ corp: A, item: '광어', cls: '수산물', kg: 1, krw: 1 })), null);
    assert.equal(keepRow(row({ corp: A, item: '한우', cls: '축산물', kg: 1, krw: 1 })), null);
    assert.equal(keepRow(row({ corp: A, item: '무', cls: '수산', kg: 1, krw: 1 })), null);
    assert.equal(keepRow(row({ corp: A, item: '무', kg: 100, krw: 0 })), null);
    assert.equal(keepRow(row({ corp: A, item: '무', kg: 100, krw: -5 })), null);
    assert.equal(keepRow(row({ corp: A, item: '무', kg: 0, krw: 100 })), null);
    assert.equal(keepRow(row({ corp: A, item: '무', kg: 10, krw: 1_000_001 })), null, 'above 100,000 KRW/kg');
    assert.ok(keepRow(row({ corp: A, item: '무', kg: 10, krw: 1_000_000 })), 'exactly 100,000 KRW/kg is kept');
    assert.equal(keepRow(row({ corp: A, item: '', kg: 10, krw: 100 })), null);
    assert.equal(keepRow(row({ corp: A, item: '무', kg: 'x', krw: 100 })), null);
    assert.equal(keepRow(null), null);
  });

  test('keepRow reads numeric strings and keeps a row without unit_qty for the totals only', () => {
    const k = keepRow({ ...row({ corp: A, item: '무', kg: 0, krw: 0 }), unit_tot_qty: '1,000', totprc: '300,000', unit_qty: '', lwprc: '4,000', hgprc: '7,000' });
    assert.equal(k.kg, 1000);
    assert.equal(k.krw, 300000);
    assert.equal(k.high, null);
    assert.equal(k.low, null);
  });

  test('the average is volume-weighted, not the mean of row prices', () => {
    const day = aggregateDay(SETTLED_ROWS);
    const b = day.items.get('배추');
    assert.equal(b.kg, 4000);
    assert.equal(b.krw, 3_100_000);
    assert.equal(b.krw / b.kg, 775);        // the mean of the two row prices (1000 and 700) would be 850
    assert.equal(b.rows, 2);
  });

  test('high is the largest hgprc per kg, low the smallest lwprc per kg', () => {
    const b = aggregateDay(SETTLED_ROWS).items.get('배추');
    assert.equal(b.high, 1200);
    assert.equal(b.low, 600);
    const m = aggregateDay(SETTLED_ROWS).items.get('무');
    assert.ok(Math.abs(m.high - 7000 / 18) < 1e-9);
    assert.ok(Math.abs(m.low - 4000 / 18) < 1e-9);
  });

  test('aggregateDay counts rows and distinct houses among the kept rows only', () => {
    const day = aggregateDay(SETTLED_ROWS);
    assert.equal(day.rows, 5);
    assert.equal(day.houses, 2);
    assert.equal(day.items.size, 4);
    assert.ok(!day.items.has('광어') && !day.items.has('한우'));
    assert.equal(aggregateDay(SEAFOOD_HOUSE_ROWS).houses, 1, 'a house with only seafood rows does not count');
    assert.equal(aggregateDay([]).houses, 0);
  });
});

// ---- dates ------------------------------------------------------------------

describe('REQ-243: only the two produce houses count', () => {
  test('the allow-list is one constant with the two codes', () => {
    assert.deepEqual([...PRODUCE_HOUSES], ['25000301', '25000302']);
    const src = readFileSync(join(ROOT, 'tools', 'fetch-auction.mjs'), 'utf8');
    assert.equal(src.match(/25000301/g).length, 1);
    assert.equal(src.match(/25000302/g).length, 1);
  });

  test('keepRow drops a row of any other house, even with a produce class and a plain price', () => {
    assert.ok(keepRow(row({ corp: A, item: '무', kg: 100, krw: 30_000 })));
    assert.ok(keepRow(row({ corp: B, item: '무', kg: 100, krw: 30_000 })));
    assert.equal(keepRow(row({ corp: C, item: '무', kg: 100, krw: 30_000 })), null);
    assert.equal(keepRow({ ...row({ corp: A, item: '무', kg: 100, krw: 30_000 }), corp_cd: undefined }), null);
    assert.equal(keepRow({ ...row({ corp: A, item: '무', kg: 100, krw: 30_000 }), corp_cd: 25000301 })?.corp, '25000301', 'a numeric code is read');
  });

  test('a third house changes no total, no row count and no house count', () => {
    const day = aggregateDay(SETTLED_ROWS);
    assert.equal(day.houses, 2);
    assert.equal(day.rows, 5);
    assert.equal(day.items.get('배추').kg, 4000, 'the 5,000 kg of the third house are not added');
    assert.ok(!day.items.has('게') && !day.items.has('오징어'));
    assert.equal(aggregateDay(ONE_HOUSE_ROWS).houses, 1, 'one produce house plus the third house is one house');
  });

  test('a day with one produce house is skipped, whichever one it is, and the run settles on the day with both', async () => {
    const days = { ...DAYS, '2026-12-02': OTHER_ONE_HOUSE_ROWS };
    const file = outFile('onehouse.json');
    const r = await runTool(['--out', file], { fetchImpl: fakeFetch(days).fn });
    assert.equal(r.code, 0, r.stderr);
    const o = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(o.settledDate, '2026-11-29', '12-02 (house B only) and 11-30 (house A and the third house) are skipped');
    assert.equal(o.compareDate, '2026-11-27');
    assert.deepEqual(o.items.map((i) => i.ko), ['배추', '양파', '무', '가나다']);
    assert.ok(!JSON.stringify(o).includes('오징어'));
  });

  test('with only a third house and one produce house in range there is no settled date (exit 2)', async () => {
    const r = await runTool(['--out', outFile('none.json')], { fetchImpl: fakeFetch({ '2026-11-30': ONE_HOUSE_ROWS }).fn });
    assert.equal(r.code, 2);
  });
});

// ---- dates ------------------------------------------------------------------

describe('REQ-231: settled date and comparison date', () => {
  const day = (date, houses) => ({ date, houses, rows: houses, items: new Map() });
  test('koreaToday uses Korean time, datesBack walks back one day at a time', () => {
    assert.equal(koreaToday(new Date('2026-12-01T16:00:00Z')), '2026-12-02', '01:00 in Korea is already the next day');
    assert.equal(koreaToday(new Date('2026-12-01T14:59:00Z')), '2026-12-01');
    assert.deepEqual(datesBack('2026-03-02', 3), ['2026-03-02', '2026-03-01', '2026-02-28', '2026-02-27']);
    assert.equal(datesBack('2026-12-02', 12).length, 13);
  });

  test('the settled date is the newest date with two houses, the comparison date the next one', () => {
    const r = pickDates([day('d5', 0), day('d4', 0), day('d3', 1), day('d2', 2), day('d1', 1), day('d0', 2), day('dx', 2)]);
    assert.equal(r.settled.date, 'd2');
    assert.equal(r.compare.date, 'd0');
  });

  test('no date with two houses: no settled date; one such date: no comparison', () => {
    assert.equal(pickDates([day('a', 1), day('b', 0)]).settled, null);
    assert.equal(pickDates([]).settled, null);
    const r = pickDates([day('a', 0), day('b', 2), day('c', 1)]);
    assert.equal(r.settled.date, 'b');
    assert.equal(r.compare, null);
  });
});

// ---- output -----------------------------------------------------------------

function build() {
  const settled = { date: '2026-11-29', ...aggregateDay(SETTLED_ROWS) };
  const compare = { date: '2026-11-27', ...aggregateDay(COMPARE_ROWS) };
  return buildOutput({ settled, compare, names: NAMES, now: NOW });
}

describe('REQ-233: the published file holds aggregates only', () => {
  test('header fields and counts', () => {
    const o = build();
    assert.equal(o.schema, 1);
    assert.equal(o.market, 'Daejeon Noeun');
    assert.equal(o.settledDate, '2026-11-29');
    assert.equal(o.compareDate, '2026-11-27');
    assert.equal(o.generatedAt, '2026-12-02T03:00:00Z');
    assert.match(o.source, /data\.go\.kr/);
    assert.deepEqual(o.counts, { rows: 5, items: 4 });
    assert.deepEqual(Object.keys(o).sort(), ['compareDate', 'counts', 'generatedAt', 'items', 'market', 'schema', 'settledDate', 'source']);
  });

  test('items are sorted by amount and carry the stated fields', () => {
    const o = build();
    assert.deepEqual(o.items.map((i) => i.ko), ['배추', '양파', '무', '가나다']);
    assert.deepEqual(Object.keys(o.items[0]), ['ko', 'en', 'romanised', 'avgKrwPerKg', 'highKrwPerKg', 'lowKrwPerKg', 'kg', 'prevKg', 'amountKrw', 'changePct', 'kgChangePct']);
    const [cabbage, onion, radish, other] = o.items;
    assert.deepEqual(
      { en: cabbage.en, avg: cabbage.avgKrwPerKg, hi: cabbage.highKrwPerKg, lo: cabbage.lowKrwPerKg, kg: cabbage.kg, amt: cabbage.amountKrw },
      { en: 'Napa cabbage', avg: 775, hi: 1200, lo: 600, kg: 4000, amt: 3_100_000 },
    );
    assert.equal(cabbage.changePct, 10.7);       // 775 against 700
    assert.equal(cabbage.kgChangePct, -20);      // 4,000 kg against 5,000 kg
    assert.equal(cabbage.prevKg, 5000);
    assert.equal(radish.changePct, -14.3);       // 300 against 350
    assert.equal(radish.kgChangePct, -40);
    assert.equal(radish.avgKrwPerKg, 300);
    assert.equal(radish.highKrwPerKg, 389);
    assert.equal(radish.lowKrwPerKg, 222);
    assert.equal(onion.changePct, null, 'not traded on the comparison date');
    assert.equal(onion.kgChangePct, null);
    assert.equal(onion.prevKg, null);
    assert.equal(other.romanised, true);
    assert.equal(cabbage.romanised, false);
  });

  test('without a comparison date every change is null', () => {
    const settled = { date: '2026-11-29', ...aggregateDay(SETTLED_ROWS) };
    const o = buildOutput({ settled, compare: null, names: NAMES, now: NOW });
    assert.equal(o.compareDate, null);
    for (const i of o.items) { assert.equal(i.changePct, null); assert.equal(i.kgChangePct, null); assert.equal(i.prevKg, null); }
  });

  test('no house, no origin, no raw row, and Hangul only in the ko field', () => {
    const text = JSON.stringify(build());
    const o = JSON.parse(text);
    const keys = [];
    (function walk(v) { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.push(k); walk(x); } })(o);
    for (const k of keys) assert.ok(!/corp|plor|whsl|house|origin|grd|sclsf/i.test(k), `field name ${k}`);
    for (const s of ['25000301', '25000302', '25000399', 'ORIGIN-X', 'VARIETY', 'GRADE']) assert.ok(!text.includes(s), s);
    const strings = [];
    (function walk(v, key) { if (typeof v === 'string') strings.push([key, v]); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k); })(o, '');
    for (const [k, v] of strings) if (k !== 'ko') assert.ok(!/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/.test(v), `Hangul outside ko: ${k}=${v}`);
    assert.equal(o.items.length, 4);
    assert.ok(o.items.every((i) => i.rows === undefined), 'no per-item row count');
  });
});

// ---- names ------------------------------------------------------------------

describe('REQ-234: English names and romanisation', () => {
  test('romanise: Revised Romanization of common produce names', () => {
    const cases = {
      배추: 'Baechu', 무: 'Mu', 감귤: 'Gamgyul', 양파: 'Yangpa', 대파: 'Daepa', 쪽파: 'Jjokpa', 고추: 'Gochu',
      상추: 'Sangchu', 시금치: 'Sigeumchi', 미나리: 'Minari', 얼갈이배추: 'Eolgaribaechu', 가나다: 'Ganada',
      먹을: 'Meogeul', 닭이: 'Dalgi', 좋아: 'Joa', 값: 'Gap', 읽다: 'Ikda', 한국: 'Hanguk', 앞: 'Ap', 꽃: 'Kkot',
    };
    for (const [ko, en] of Object.entries(cases)) assert.equal(romanise(ko), en, ko);
  });

  test('romanise passes ASCII through, drops other characters, never throws and never returns Hangul', () => {
    assert.equal(romanise('Apple'), 'Apple');
    assert.equal(romanise('감자 2호'), 'Gamja 2ho');
    assert.equal(romanise('토마토(방울)'), 'Tomato Bangul');
    assert.equal(romanise('蘋果'), 'Unnamed');
    assert.equal(romanise(''), 'Unnamed');
    assert.equal(romanise(undefined), 'Unnamed');
    assert.equal(romanise(42), '42');
    for (const s of ['ㅏㅏ', '\u1100\u1161', '👍', 'a\u0000b', '가\ud800']) assert.match(romanise(s), /^[\x20-\x7e]+$/);
  });

  test('every Hangul syllable romanises to ASCII letters', () => {
    for (let cp = 0xac00; cp <= 0xd7a3; cp += 7) assert.match(romanise(String.fromCharCode(cp)), /^[A-Z][a-z]*$/, cp.toString(16));
  });

  test('englishName uses the reviewed name, else the romanisation, and says which', () => {
    assert.deepEqual(englishName('배추', NAMES), { en: 'Napa cabbage', romanised: false });
    assert.deepEqual(englishName('가나다', NAMES), { en: 'Ganada', romanised: true });
    assert.deepEqual(englishName('constructor', NAMES), { en: 'Constructor', romanised: true }, 'no prototype lookups');
  });

  test('REQ-246: produce items of the first real file are no longer romanised; seafood is not added', () => {
    const added = {
      호박: 'Pumpkin', 떫은감: 'Astringent kaki', 만감: 'Late citrus', 미나리: 'Water dropwort', 갓: 'Leaf mustard',
      듀리안: 'Durian', 아보카도: 'Avocado', '참다래(키위)': 'Kiwi', '콜라비(순무양배추)': 'Kohlrabi', '브로콜리(녹색꽃양배추)': 'Broccoli',
      쑥갓: 'Crown daisy', '피망(단고추)': 'Green pepper', 아욱: 'Mallow', 숙주나물: 'Mung sprouts', 근대: 'Chard',
      고수: 'Cilantro', 적채: 'Red cabbage', 도라지: 'Bellflower root', 치커리: 'Chicory', 루콜라: 'Arugula',
      '비트(붉은사탕무우)': 'Beet', '셀러리(양미나리)': 'Celery', 로메인: 'Romaine', 무청: 'Radish greens', 열무: 'Young radish',
    };
    for (const [ko, en] of Object.entries(added)) {
      assert.equal(NAMES.reviewed[ko], en, ko);
      assert.deepEqual(englishName(ko, NAMES), { en, romanised: false }, ko);
    }
    for (const seafood of ['게', '오징어', '굴', '새우', '명태', '고등어']) assert.ok(!(seafood in NAMES.reviewed), `${seafood} is seafood and is not added`);
  });

  test('names.json: the common items, the note, ASCII English names, Hangul keys', () => {
    const must = { 배추: 'Napa cabbage', 무: 'Radish', 감귤: 'Mandarin', 양파: 'Onion', 대파: 'Green onion', 마늘: 'Garlic', 사과: 'Apple', 양배추: 'Cabbage', 당근: 'Carrot', 쪽파: 'Scallion', 알타리무: 'Ponytail radish', 바나나: 'Banana' };
    for (const [ko, en] of Object.entries(must)) assert.equal(NAMES.reviewed[ko], en, ko);
    assert.match(NAMES.note, /reviewed/i);
    assert.match(NAMES.note, /romanis/i);
    assert.ok(Object.keys(NAMES.reviewed).length >= 40);
    for (const [ko, en] of Object.entries(NAMES.reviewed)) {
      assert.match(ko, /^[\uac00-\ud7a3()]+$/, `key ${ko}`); // item names of the portal can carry a variety in brackets
      assert.match(en, /^[A-Za-z][A-Za-z -]*$/, `value ${en}`);
      assert.ok(en.length <= 15, `${en} fits the 15 columns of the grid`);
    }
    assert.deepEqual(Object.keys(NAMES), ['note', 'reviewed']);
  });
});

// ---- the key ----------------------------------------------------------------

describe('REQ-230: the key and the request', () => {
  test('redact removes the key in raw, encoded and query forms', () => {
    const enc = encodeURIComponent(FAKE_KEY);
    const text = `failed ${FAKE_KEY} and ${enc} at https://x.example/a?serviceKey=${enc}&b=1 and serviceKey=OTHER`;
    const r = redact(text, FAKE_KEY);
    assert.ok(!r.includes(FAKE_KEY) && !r.includes(enc) && !r.includes('OTHER'));
    assert.match(r, /\[REDACTED\]/);
    assert.equal(redact('plain', ''), 'plain');
    assert.equal(redact(undefined, FAKE_KEY), '');
  });

  test('the request carries the documented query and the key, one date per call', async () => {
    const f = fakeFetch();
    const r = await runTool(['--out', outFile('req.json')], { fetchImpl: f.fn });
    assert.equal(r.code, 0, r.stderr);
    const u = new URL(f.calls[0]);
    assert.equal(`${u.origin}${u.pathname}`, API_URL);
    assert.equal(API_URL, 'https://apis.data.go.kr/B552845/katSale/trades');
    assert.equal(u.searchParams.get('serviceKey'), FAKE_KEY);
    assert.equal(u.searchParams.get('returnType'), 'json');
    assert.equal(u.searchParams.get('pageNo'), '1');
    assert.equal(u.searchParams.get('numOfRows'), '50000');
    assert.equal(u.searchParams.get('cond[trd_clcln_ymd::EQ]'), '2026-12-02');
    assert.equal(u.searchParams.get('cond[whsl_mrkt_cd::EQ]'), '250003');
    assert.equal(MARKET_CODE, '250003');
  });

  test('a key that is already percent-encoded is not encoded twice', async () => {
    const f = fakeFetch();
    await runTool(['--out', outFile('enc.json')], { env: { DATA_GO_KR_API_KEY: 'AB%2BCD%2FEF%3D%3D' }, fetchImpl: f.fn });
    assert.equal(new URL(f.calls[0]).searchParams.get('serviceKey'), 'AB+CD/EF==');
  });

  test('the key never reaches stdout or stderr, on success or on failure', async () => {
    const ok = await runTool(['--out', outFile('quiet.json')], { fetchImpl: fakeFetch().fn });
    const enc = encodeURIComponent(FAKE_KEY);
    for (const s of [ok.stdout, ok.stderr]) assert.ok(!s.includes(FAKE_KEY) && !s.includes(enc) && !/https?:\/\//.test(s));
    const leaky = fakeFetch(DAYS, (url) => { throw new Error(`socket hang up for ${url}`); });
    const bad = await runTool(['--out', outFile('quiet2.json')], { fetchImpl: leaky.fn });
    assert.equal(bad.code, 3);
    for (const s of [bad.stdout, bad.stderr]) assert.ok(!s.includes(FAKE_KEY) && !s.includes(enc) && !s.includes('serviceKey=TEST'), s);
    assert.match(bad.stderr, /REDACTED/);
  });

  test('without the variable the tool says so, exits 3 and writes nothing', async () => {
    const f = fakeFetch();
    for (const env of [{}, { DATA_GO_KR_API_KEY: '' }, { DATA_GO_KR_API_KEY: '   ' }]) {
      const file = outFile('nokey.json');
      const r = await runTool(['--out', file], { env, fetchImpl: f.fn });
      assert.equal(r.code, 3);
      assert.match(r.stderr, /DATA_GO_KR_API_KEY/);
      assert.ok(!existsSync(file));
    }
    assert.equal(f.calls.length, 0, 'no request without a key');
  });

  test('the command line without the variable exits 3 over a real process and needs no network', () => {
    const env = { ...process.env };
    delete env.DATA_GO_KR_API_KEY;
    const r = spawnSync(process.execPath, ['tools/fetch-auction.mjs', '--out', outFile('proc.json')], { cwd: ROOT, env, encoding: 'utf8', windowsHide: true, timeout: 20_000 });
    assert.equal(r.status, 3);
    assert.match(r.stderr, /DATA_GO_KR_API_KEY/);
    assert.ok(!existsSync(outFile('proc.json')));
  });

  test('the tool reads the key from the environment only', () => {
    const src = readFileSync(join(ROOT, 'tools', 'fetch-auction.mjs'), 'utf8');
    assert.match(src, /env\.DATA_GO_KR_API_KEY/);
    assert.ok(!/readFile(Sync)?\([^)]*(key|\.env)/i.test(src), 'no key file is read');
    assert.ok(!/console\.(log|error)\([^)]*\burl\b/i.test(src), 'a URL is never printed');
    assert.ok(!/^import .* from ['"][^.n]/m.test(src), 'Node built-ins only');
  });
});

// ---- the whole run ----------------------------------------------------------

describe('REQ-230/231: a whole run', () => {
  test('walks back from today, writes the file, exit 0', async () => {
    const f = fakeFetch();
    const file = outFile('latest.json');
    const r = await runTool(['--out', file], { fetchImpl: f.fn });
    assert.equal(r.code, 0, r.stderr);
    const o = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(o.settledDate, '2026-11-29');
    assert.equal(o.compareDate, '2026-11-27');
    assert.deepEqual(f.calls.map(dateOf), ['2026-12-02', '2026-12-01', '2026-11-30', '2026-11-29', '2026-11-28', '2026-11-27'], 'stops once both dates are found');
    assert.match(r.stdout, /2026-11-29/);
    assert.ok(readFileSync(file, 'utf8').endsWith('}\n'));
    assert.ok(!existsSync(file + '.tmp'));
  });

  test('--days limits the walk (2 days back from 2 Dec reaches only 30 Nov): no date with two houses in range gives exit 2 and keeps the old file', async () => {
    const file = outFile('keep.json');
    writeFileSync(file, '{"previous":true}\n');
    const f = fakeFetch();
    const r = await runTool(['--out', file, '--days', '2'], { fetchImpl: f.fn });
    assert.equal(r.code, 2);
    assert.equal(readFileSync(file, 'utf8'), '{"previous":true}\n');
    assert.equal(f.calls.length, 3, 'today and two days back');
    assert.match(r.stderr, /no settled date/i);
  });

  test('a settled date without an older one gives null changes and still exits 0', async () => {
    const file = outFile('nocompare.json');
    const r = await runTool(['--out', file], { fetchImpl: fakeFetch({ '2026-11-29': SETTLED_ROWS }).fn });
    assert.equal(r.code, 0);
    const o = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(o.compareDate, null);
    assert.ok(o.items.every((i) => i.changePct === null));
  });

  test('unchanged content is not rewritten and keeps its generatedAt', async () => {
    const file = outFile('same.json');
    await runTool(['--out', file], { fetchImpl: fakeFetch().fn });
    const first = readFileSync(file, 'utf8');
    const later = new Date('2026-12-02T09:00:00Z');
    const r = await runTool(['--out', file], { fetchImpl: fakeFetch().fn, now: later });
    assert.equal(r.code, 0);
    assert.equal(readFileSync(file, 'utf8'), first);
    assert.match(r.stdout, /unchanged/i);
  });

  test('changed content is rewritten with the new generatedAt', async () => {
    const file = outFile('changed.json');
    await runTool(['--out', file], { fetchImpl: fakeFetch().fn });
    const days = { ...DAYS, '2026-11-29': [...SETTLED_ROWS, row({ corp: B, item: '당근', kg: 400, krw: 400_000 })] };
    const later = new Date('2026-12-02T09:00:00Z');
    const r = await runTool(['--out', file], { fetchImpl: fakeFetch(days).fn, now: later });
    assert.equal(r.code, 0);
    const o = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(o.generatedAt, '2026-12-02T09:00:00Z');
    assert.ok(o.items.some((i) => i.ko === '당근'));
  });

  test('an API error body exits 3 and is not mistaken for an empty day; the file is untouched', async () => {
    const file = outFile('apierr.json');
    writeFileSync(file, '{"previous":true}\n');
    const body = { response: { header: { resultCode: '30', resultMsg: 'SERVICE KEY IS NOT REGISTERED ERROR.' } } };
    const f = fakeFetch(DAYS, () => new Response(JSON.stringify(body), { status: 200 }));
    const r = await runTool(['--out', file], { fetchImpl: f.fn });
    assert.equal(r.code, 3);
    assert.match(r.stderr, /SERVICE KEY IS NOT REGISTERED/);
    assert.equal(f.calls.length, 1, 'stops at the first error');
    assert.equal(readFileSync(file, 'utf8'), '{"previous":true}\n');
  });

  test('an XML error body, an HTTP error and a network error exit 3', async () => {
    const xml = '<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>';
    for (const make of [() => new Response(xml, { status: 200 }), () => new Response('x', { status: 500 }), () => { throw new Error('offline'); }]) {
      const r = await runTool(['--out', outFile('e.json')], { fetchImpl: fakeFetch(DAYS, make).fn });
      assert.equal(r.code, 3);
      assert.ok(!existsSync(outFile('e.json')));
    }
  });

  test('--date aggregates exactly that date, prints a table and writes no file', async () => {
    const file = outFile('datemode.json');
    const f = fakeFetch();
    const r = await runTool(['--date', '2026-11-29', '--out', file], { fetchImpl: f.fn });
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(f.calls.map(dateOf), ['2026-11-29']);
    assert.ok(!existsSync(file));
    const line = r.stdout.split('\n').find((l) => l.includes('배추'));
    assert.ok(line, 'the table has a row for 배추');
    for (const s of ['2', '4,000', '3,100,000', '775']) assert.ok(line.includes(s), `${s} in: ${line}`);
    assert.ok(!r.stdout.includes('광어'), 'filtered items are not listed');
  });

  test('REQ-244: the --date table equals the item totals of a normal run, from the same code path', async () => {
    const file = outFile('same-path.json');
    await runTool(['--out', file], { fetchImpl: fakeFetch().fn });
    const o = JSON.parse(readFileSync(file, 'utf8'));
    const t = await runTool(['--date', o.settledDate], { fetchImpl: fakeFetch().fn });
    assert.match(t.stdout.split('\n')[0], new RegExp(`^${o.settledDate}: ${o.counts.rows} rows, ${o.counts.items} items`));
    const fmt = (n) => n.toLocaleString('en-US');
    const day = aggregateDay(SETTLED_ROWS);
    for (const i of o.items) {
      const l = t.stdout.split('\n').find((x) => x.startsWith(i.ko + ' '));
      assert.ok(l, i.ko);
      assert.deepEqual(l.trim().split(/\s{2,}/), [i.ko, String(day.items.get(i.ko).rows), fmt(i.kg), fmt(i.amountKrw), fmt(i.avgKrwPerKg)], i.ko);
    }
    const src = readFileSync(join(ROOT, 'tools', 'fetch-auction.mjs'), 'utf8');
    assert.equal(src.match(/aggregateDay\(/g).length, 2, 'the definition and one call (loadDay)');
    assert.match(src, /async function loadDay|const loadDay/);
  });

  test('REQ-244: the table lists the 15 largest items by amount and no house, origin or URL', async () => {
    const name = (n) => `품목${String.fromCharCode(0xac00 + n)}`;
    const many = Array.from({ length: 20 }, (_, n) => row({ corp: n % 2 ? A : B, item: name(n), kg: 100, krw: 10_000 * (n + 1) }));
    const r = await runTool(['--date', '2026-11-29'], { fetchImpl: fakeFetch({ '2026-11-29': many }).fn });
    const lines = r.stdout.trim().split('\n');
    assert.equal(lines.length, 1 + 1 + 15, 'summary line, column heads, 15 rows');
    assert.ok(lines[2].startsWith(name(19)), 'largest amount first');
    assert.ok(!lines.some((l) => l.includes(name(0))), 'the smallest are cut');
    for (const s of ['25000', 'ORIGIN', 'http', 'serviceKey', FAKE_KEY]) assert.ok(!r.stdout.includes(s), s);
  });

  test('REQ-243: --date ignores the third house too', async () => {
    const r = await runTool(['--date', '2026-11-29'], { fetchImpl: fakeFetch().fn });
    assert.ok(!r.stdout.includes('오징어') && !r.stdout.split('\n').some((l) => l.startsWith('게 ')));
    assert.match(r.stdout.split('\n')[0], /^2026-11-29: 5 rows, 4 items/);
  });

  test('--date with a bad value is a usage error and makes no request', async () => {
    const f = fakeFetch();
    const r = await runTool(['--date', '2026-13-45'], { fetchImpl: f.fn });
    assert.notEqual(r.code, 0);
    assert.equal(f.calls.length, 0);
  });

  test('the file the tool writes is aggregates only, by the same rules as the unit test', async () => {
    const file = outFile('agg.json');
    await runTool(['--out', file], { fetchImpl: fakeFetch().fn });
    const text = readFileSync(file, 'utf8');
    for (const s of ['25000', 'ORIGIN-', 'corp', 'plor', 'VARIETY', 'GRADE']) assert.ok(!text.includes(s), s);
  });

  test('the default output file is data/auction/latest.json and the default walk is 12 days', () => {
    const src = readFileSync(join(ROOT, 'tools', 'fetch-auction.mjs'), 'utf8');
    assert.match(src, /data\/auction\/latest\.json/);
    assert.match(src, /days:\s*12/);
  });
});

test('mkdir of the temp folder worked (the suite writes nothing into the repository)', () => {
  mkdirSync(join(tmp, 'x'), { recursive: true });
  assert.ok(existsSync(join(tmp, 'x')));
  assert.ok(!existsSync(join(ROOT, 'data', 'auction', 'latest.json.tmp')));
});
