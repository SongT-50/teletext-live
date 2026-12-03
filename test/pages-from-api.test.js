/**
 * test/pages-from-api.test.js
 * Machinery for pages added with the `page-maker` agent (.kiro/specs/page-from-api).
 *
 *  - API_PAGES is the registry. The agent adds one entry per page it creates.
 *  - contractFindings() checks one page + adapter + recorded fixture against the page contract
 *    (REQ-117, REQ-118). It returns a list of findings; empty means the contract holds.
 *  - The self-tests run the checker against an in-memory good adapter and several broken ones,
 *    so a checker that stops finding problems fails here.
 *
 * Run: node --test "test/*.test.js" test/grid-invariant.js
 * No test here touches the internet: globalThis.fetch is replaced while a check runs.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveBindings } from '../engine/renderer.js';
import { validatePage } from '../tools/validate-pages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Registry of pages created from an API. Entry: { page: 600, source: 'name', fixture: 'name.json' }.
 * fixture lives in test/fixtures/. It is one JSON body used for every request, or
 * { "__responses": [ { "match": "url substring", "body": {...} } ] } for adapters that make several requests.
 * Empty after the machinery spec: no data page has been added yet.
 */
export const API_PAGES = [
  { page: 600, source: 'airquality', fixture: 'airquality.json' },
];

// ── Contract checker ───────────────────────────────────────────────────

function installFetch(fixture, mode) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (mode === 'reject') throw new Error('network down');
    if (mode === 'http500') return new Response('boom', { status: 500 });
    const list = fixture?.__responses;
    const body = list ? (list.find(r => String(url).includes(r.match)) ?? list[0]).body : fixture;
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

const bindingKeys = (pageDef) => [...new Set(
  (pageDef.rows ?? []).flatMap(r => typeof r.cells === 'string' ? [...r.cells.matchAll(/\{\{([^}|]+)/g)].map(m => m[1].trim()) : [])
)].filter(k => k !== 'fetchTime' && k !== '_cacheIndicator');

/**
 * @param {{pageDef:Object, adapter:Object, adapterSource?:string, fixture:Object, name:string}} p
 * @returns {Promise<string[]>} findings
 */
export async function contractFindings({ pageDef, adapter, adapterSource = '', fixture, name }) {
  const out = [];
  const file = `${pageDef.page}.json`;
  validatePage(file, pageDef).forEach(e => out.push(`page: ${e}`));
  if (pageDef.source !== name) out.push(`page.source "${pageDef.source}" != adapter name "${name}"`);
  if (!/^[a-z][a-z0-9]*$/.test(name)) out.push(`adapter name "${name}" must be lowercase letters and digits`);
  if (!(pageDef.refreshSeconds >= 60)) out.push('refreshSeconds must be at least 60');
  if (!Object.values(pageDef.fastext ?? {}).includes(100)) out.push('fastext must link to 100');
  if (pageDef.fragment) out.push('page must not carry a Lost Broadcast fragment');
  if (JSON.stringify(pageDef.rows ?? []).includes('"conceal"')) out.push('page must not contain concealed cells');
  const rowText = (pageDef.rows ?? []).map(r => (typeof r.cells === 'string' ? r.cells : ''));
  if (!rowText.some(t => t.includes('{{fetchTime}}'))) out.push('page must show {{fetchTime}}');

  if (typeof adapter?.fetch !== 'function') { out.push('adapter must export an async fetch()'); return out; }
  const extra = Object.keys(adapter).filter(k => k !== 'fetch');
  if (extra.length) out.push(`adapter exports more than fetch(): ${extra.join(', ')}`);
  if (/from\s+['"][^'"]*engine\//.test(adapterSource)) out.push('adapter must not import from engine/');

  // success path
  let ok;
  const good = installFetch(fixture, 'ok');
  try { ok = await adapter.fetch(); } catch (e) { out.push(`fetch() threw on success: ${e.message}`); }
  finally { good.restore(); }
  if (ok) {
    if (ok.error) out.push(`fetch() returned an error on the fixture: ${ok.error}`);
    if (!ok.bindings || typeof ok.bindings !== 'object') out.push('fetch() must return bindings');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(String(ok.fetchTime))) out.push(`fetchTime must be YYYY-MM-DDTHH:MM:SSZ, got ${ok.fetchTime}`);
    if (!/^https:\/\//.test(String(ok.sourceUrl))) out.push('sourceUrl must be an https URL');
    if (!good.calls.length) out.push('fetch() made no request');
    if (!good.calls.every(c => c.init?.signal instanceof AbortSignal)) out.push('every request needs an AbortSignal timeout');

    if (ok.bindings && !ok.error) {
      const usesRows = rowText.some(t => t.trim() === '__rows__');
      for (const k of bindingKeys(pageDef)) {
        if (!(k in ok.bindings)) out.push(`binding {{${k}}} is not produced by the adapter`);
      }
      if (usesRows) {
        let rows;
        try { rows = typeof ok.bindings.__rows__ === 'string' ? JSON.parse(ok.bindings.__rows__) : ok.bindings.__rows__; } catch { rows = null; }
        if (!Array.isArray(rows) || !rows.length) out.push('bindings.__rows__ must be a non-empty array');
        else rows.forEach((r, i) => { if ([...String(r.cells)].length !== 40) out.push(`__rows__[${i}].cells is not 40 characters`); });
      }
      const { __rows__, ...plain } = ok.bindings;
      const resolved = resolveBindings(pageDef, { ...plain, fetchTime: ok.fetchTime });
      if (resolved.rows.length !== 24) out.push(`rendered ${resolved.rows.length} rows, expected 24`);
      resolved.rows.forEach((r, i) => { if (r.cells.length !== 40) out.push(`rendered row ${i} has ${r.cells.length} cells`); });
      resolved.rows.forEach((r, i) => {
        if (rowText[i]?.trim() === '__rows__') return;
        if (r.cells.map(c => c.ch).join('').includes('????')) out.push(`rendered row ${i} shows ????`);
      });
      try {
        const host = new URL(ok.sourceUrl).hostname;
        if (!rowText.some(t => t.includes(host))) out.push(`page must show the source host "${host}"`);
      } catch { /* sourceUrl problem already reported */ }
    }
  }

  // failure paths: never throw, report error, no bindings
  for (const mode of ['reject', 'http500']) {
    const f = installFetch(fixture, mode);
    try {
      const res = await adapter.fetch();
      if (!res || typeof res.error !== 'string' || !res.error) out.push(`fetch() must return an error string on ${mode}`);
      else if (res.bindings && Object.keys(res.bindings).length) out.push(`fetch() must return empty bindings on ${mode}`);
      if (res && res.fetchTime !== null) out.push(`fetchTime must be null on ${mode}`);
    } catch (e) {
      out.push(`fetch() threw on ${mode}: ${e.message}`);
    } finally { f.restore(); }
  }
  return out;
}

// ── Registry run: one block per API page ───────────────────────────────

describe('API pages (registry)', () => {
  test('registry entries are well formed and unique', () => {
    const seen = new Set();
    for (const e of API_PAGES) {
      assert.ok(Number.isInteger(e.page) && e.page >= 100 && e.page <= 999, `bad page ${e.page}`);
      assert.ok(![100, 101, 200, 300, 400, 500, 777, 778, 900].includes(e.page), `page ${e.page} is taken`);
      assert.match(e.source, /^[a-z][a-z0-9]*$/);
      assert.ok(e.fixture, 'fixture is required');
      assert.ok(!seen.has(e.page), `duplicate page ${e.page}`);
      seen.add(e.page);
    }
  });

  for (const e of API_PAGES) {
    test(`page ${e.page} (${e.source}) satisfies the page contract`, async () => {
      const pageDef = JSON.parse(await readFile(join(ROOT, 'pages', `${e.page}.json`), 'utf8'));
      const adapterPath = join(ROOT, 'sources', `${e.source}.js`);
      const adapter = await import(pathToFileURL(adapterPath).href);
      const adapterSource = await readFile(adapterPath, 'utf8');
      const fixture = JSON.parse(await readFile(join(ROOT, 'test', 'fixtures', e.fixture), 'utf8'));
      const findings = await contractFindings({ pageDef, adapter, adapterSource, fixture, name: e.source });
      assert.deepEqual(findings, []);
    });
  }
});

// ── Self-tests: the checker against in-memory pages and adapters ───────

const blank = ' '.repeat(40);
const row = (cells, fg = 'white') => ({ fg, bg: 'black', cells: cells.padEnd(40, ' ') });

function goodPage(over = {}) {
  const rows = Array.from({ length: 24 }, () => row(''));
  rows[0] = row('P699  TELETEXT LIVE  699  01Dec 00:00:00');
  rows[1] = row('   DEMO', 'cyan');
  rows[3] = row('   Value: {{value}}', 'yellow');
  rows[21] = row('   Source: demo.example.org/v1/thing');
  rows[22] = row('   Fetched: {{fetchTime}}');
  return { page: 699, title: 'DEMO', source: 'demo', refreshSeconds: 120, fastext: { red: 100, green: null, yellow: null, cyan: null }, rows, ...over };
}

const URL_OK = 'https://demo.example.org/v1/thing';
const goodAdapter = {
  async fetch() {
    try {
      const res = await globalThis.fetch(URL_OK, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return { bindings: { value: String(data.value).padStart(8) }, fetchTime: '2026-01-02T03:04:05Z', sourceUrl: URL_OK };
    } catch (err) {
      return { bindings: {}, fetchTime: null, sourceUrl: URL_OK, error: `Demo fetch failed: ${err.message}` };
    }
  },
};
const FIXTURE = { value: 42 };
const check = (over = {}) => contractFindings({ pageDef: goodPage(), adapter: goodAdapter, fixture: FIXTURE, name: 'demo', ...over });

describe('contract checker self-tests', () => {
  test('a good page and adapter produce no findings', async () => {
    assert.deepEqual(await check(), []);
  });

  test('a page with a missing binding in the adapter is reported', async () => {
    const page = goodPage();
    page.rows[4] = row('   Other: {{missing}}');
    const f = await check({ pageDef: page });
    assert.ok(f.some(x => x.includes('{{missing}}')), f.join('\n'));
  });

  test('a page that is not 24 rows or has a long row is reported', async () => {
    const page = goodPage();
    page.rows.pop();
    page.rows[5] = { fg: 'white', bg: 'black', cells: 'x'.repeat(41) };
    const f = await check({ pageDef: page });
    assert.ok(f.some(x => x.includes('rows.length')), f.join('\n'));
    assert.ok(f.some(x => x.includes('41 chars')), f.join('\n'));
  });

  test('missing fetch time, source host, fastext 100 or refresh are reported', async () => {
    const page = goodPage({ fastext: { red: 200 }, refreshSeconds: 5 });
    page.rows[21] = row('   Source: elsewhere');
    page.rows[22] = row('   Fetched: never');
    const f = (await check({ pageDef: page })).join('\n');
    assert.match(f, /fetchTime/);
    assert.match(f, /source host/);
    assert.match(f, /fastext/);
    assert.match(f, /refreshSeconds/);
  });

  test('a Lost Broadcast fragment or concealed cell on a new page is reported', async () => {
    const f1 = (await check({ pageDef: goodPage({ fragment: { index: 1, row: 5, col: 0, text: 'x' } }) })).join('\n');
    assert.match(f1, /fragment/);
    const page = goodPage();
    page.rows[6] = { fg: 'white', bg: 'black', cells: Array.from({ length: 40 }, () => ({ ch: 'a', conceal: true })) };
    assert.match((await check({ pageDef: page })).join('\n'), /concealed/);
  });

  test('an adapter that throws, lacks a timeout or imports engine/ is reported', async () => {
    const thrower = { async fetch() { const r = await globalThis.fetch(URL_OK); return { bindings: { value: String((await r.json()).value) }, fetchTime: '2026-01-02T03:04:05Z', sourceUrl: URL_OK }; } };
    const f = (await check({ adapter: thrower, adapterSource: "import { x } from '../engine/cache.js';" })).join('\n');
    assert.match(f, /AbortSignal/);
    assert.match(f, /threw on reject/);
    assert.match(f, /engine\//);
  });

  test('an adapter that returns data on failure, or a bad fetchTime, is reported', async () => {
    const sloppy = { async fetch() { return { bindings: { value: '1' }, fetchTime: 'yesterday', sourceUrl: 'http://x', error: undefined }; } };
    const f = (await check({ adapter: sloppy })).join('\n');
    assert.match(f, /fetchTime must be/);
    assert.match(f, /https URL/);
    assert.match(f, /made no request/);
    assert.match(f, /error string on reject/);
  });

  test('an adapter name that differs from page.source, and extra exports, are reported', async () => {
    const f = (await check({ adapter: { ...goodAdapter, helper() {} }, name: 'other' })).join('\n');
    assert.match(f, /!= adapter name/);
    assert.match(f, /exports more than fetch/);
  });

  test('a page using __rows__ must get 40-character rows from the adapter', async () => {
    const page = goodPage();
    page.rows[5] = row('__rows__');
    page.rows[3] = row('   Count: {{count}}');
    const make = (cells) => ({
      async fetch() {
        try {
          const res = await globalThis.fetch(URL_OK, { signal: AbortSignal.timeout(8000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          await res.json();
          return { bindings: { count: '1', __rows__: JSON.stringify([{ fg: 'cyan', bg: 'black', cells }]) }, fetchTime: '2026-01-02T03:04:05Z', sourceUrl: URL_OK };
        } catch (err) {
          return { bindings: {}, fetchTime: null, sourceUrl: URL_OK, error: err.message };
        }
      },
    });
    assert.deepEqual(await check({ pageDef: page, adapter: make('a'.repeat(40)) }), []);
    assert.match((await check({ pageDef: page, adapter: make('short') })).join('\n'), /not 40 characters/);
  });

  test('the checker restores globalThis.fetch', async () => {
    const before = globalThis.fetch;
    await check();
    assert.equal(globalThis.fetch, before);
  });
});


// -- Page 600 (airquality): Open-Meteo air quality in ten cities -------------

describe('page 600 air quality adapter', () => {
  const CITY_ORDER = ['Seoul', 'London', 'New York', 'Tokyo', 'Delhi', 'Sydney', 'Lagos', 'Sao Paulo', 'Cairo', 'Mexico City'];
  const entry = (aqi, pm25, pm10) => ({ current: { european_aqi: aqi, pm2_5: pm25, pm10 } });
  const run = async (body, mode = 'ok') => {
    const f = installFetch(body, mode);
    try {
      const mod = await import(pathToFileURL(join(ROOT, 'sources', 'airquality.js')).href);
      return { res: await mod.fetch(), calls: f.calls };
    } finally { f.restore(); }
  };
  const rowsOf = (res) => JSON.parse(res.bindings.__rows__);

  test('one 40-character row per city, in the requested order', async () => {
    const fixture = JSON.parse(await readFile(join(ROOT, 'test', 'fixtures', 'airquality.json'), 'utf8'));
    const { res, calls } = await run(fixture);
    const rows = rowsOf(res);
    assert.equal(rows.length, 10);
    rows.forEach((r, i) => {
      assert.equal([...r.cells].length, 40);
      assert.ok(r.cells.slice(3, 15).startsWith(CITY_ORDER[i]), `row ${i}: ${r.cells}`);
    });
    assert.match(calls[0].url, /air-quality-api\.open-meteo\.com\/v1\/air-quality/);
    assert.match(calls[0].url, /current=european_aqi,pm2_5,pm10/);
    assert.ok(calls[0].init.signal instanceof AbortSignal);
  });

  test('colour and band word follow the European AQI bands', async () => {
    const cases = [
      [10, 'green', 'GOOD'], [19, 'green', 'GOOD'], [20, 'yellow', 'FAIR'], [39, 'yellow', 'FAIR'],
      [40, 'yellow', 'MODERATE'], [59, 'yellow', 'MODERATE'], [60, 'red', 'POOR'], [79, 'red', 'POOR'],
      [80, 'red', 'V.POOR'], [99, 'red', 'V.POOR'], [100, 'red', 'EXTREME'], [250, 'red', 'EXTREME'],
    ];
    const body = cases.map(([aqi]) => entry(aqi, 5, 8));
    const { res } = await run(body.slice(0, 10));
    const rows = rowsOf(res);
    cases.slice(0, 10).forEach(([aqi, fg, word], i) => {
      assert.equal(rows[i].fg, fg, `AQI ${aqi}`);
      assert.equal(rows[i].cells.slice(31, 40).trim(), word, `AQI ${aqi}`);
    });
    const { res: res2 } = await run(cases.slice(10).map(([aqi]) => entry(aqi, 5, 8)));
    const rows2 = rowsOf(res2);
    assert.equal(rows2[0].cells.slice(31).trim(), 'EXTREME');
    assert.equal(rows2[0].fg, 'red');
  });

  test('values sit in fixed columns and extreme numbers stay inside 40 columns', async () => {
    const { res } = await run(Array(10).fill(entry(150, 999.94, 1234.5)));
    for (const r of rowsOf(res)) {
      assert.equal([...r.cells].length, 40);
      assert.equal(r.cells.slice(15, 18), '150');
      assert.equal(r.cells.slice(19, 24), '999.9');
    }
  });

  test('missing values show -- and NO DATA in white, never throw', async () => {
    const body = Array(10).fill(entry(null, null, null));
    body[0] = entry(30, 12.3, 20);
    const { res } = await run(body);
    const rows = rowsOf(res);
    assert.equal(rows[1].fg, 'white');
    assert.match(rows[1].cells, /--\s+--\.?\s*--|--/);
    assert.equal(rows[1].cells.slice(31).trim(), 'NO DATA');
    assert.equal(rows[0].cells.slice(15, 18), ' 30');
  });

  test('fetchTime has the required format and the page shows the host', async () => {
    const fixture = JSON.parse(await readFile(join(ROOT, 'test', 'fixtures', 'airquality.json'), 'utf8'));
    const { res } = await run(fixture);
    assert.match(res.fetchTime, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    const pageDef = JSON.parse(await readFile(join(ROOT, 'pages', '600.json'), 'utf8'));
    assert.ok(pageDef.rows.some(r => r.cells.includes(new URL(res.sourceUrl).hostname)));
    assert.ok(pageDef.title.length <= 20);
  });

  for (const [mode, label] of [['reject', 'network failure'], ['http500', 'HTTP 500']]) {
    test(`error path: ${label} gives an error line and no bindings`, async () => {
      const { res } = await run({}, mode);
      assert.equal(res.fetchTime, null);
      assert.deepEqual(res.bindings, {});
      assert.equal(typeof res.error, 'string');
      assert.ok(res.error.length > 0 && !res.error.includes('\n'));
      assert.match(res.sourceUrl, /^https:\/\/air-quality-api\.open-meteo\.com\//);
    });
  }

  test('error path: a body without current data is an error, not an empty page', async () => {
    const { res } = await run({ error: true, reason: 'bad' });
    assert.equal(typeof res.error, 'string');
    assert.deepEqual(res.bindings, {});
  });
});
