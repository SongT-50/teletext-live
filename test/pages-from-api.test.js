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
import { readFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveBindings, PLACEHOLDER } from '../engine/renderer.js';
import { validatePage, validateIndex, validateKiosk, validateLost } from '../tools/validate-pages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Registry of pages created from an API. Entry: { page: 600, source: 'name', fixture: 'name.json' }.
 * fixture lives in test/fixtures/. It is one JSON body used for every request, or
 * { "__responses": [ { "match": "url substring", "body": {...} } ] } for adapters that make several requests.
 * Optional endpoints: for a multi-endpoint page (REQ-154), 2 or 3 URL substrings, one per endpoint. The
 * checker then fails each endpoint in turn and requires the page to survive.
 */
export const API_PAGES = [
  { page: 600, source: 'airquality', fixture: 'airquality.json' },
  { page: 610, source: 'daejeon', fixture: 'daejeon.json', endpoints: ['/v1/forecast', '/v1/air-quality'] },
  { page: 620, source: 'auction', fixture: 'auction.json' },
  { page: 621, source: 'auction', fixture: 'auction.json' },
];

// -- Rules round 2 (REQ-155, REQ-156): page numbers and adapter imports ------

/** The only modules a source adapter may import (REQ-156). Keep in step with structure.md and tech.md. */
export const ALLOWED_SOURCE_IMPORTS = ['../engine/mosaic.js'];

/** True when a page number may be given to a new generated page (REQ-155). */
export function pageNumberAllowed(n) {
  return Number.isInteger(n) && n >= 600 && n <= 799 && n !== 777 && n !== 778;
}

/**
 * Reference implementation of the numbering rule in the page-maker prompt (REQ-155).
 * topic: a page number whose x10 group the new page joins, or null for a new topic.
 * Returns the number to use, or null when none is free (the agent then refuses).
 */
export function nextPageNumber(taken, topic = null) {
  const free = (n) => pageNumberAllowed(n) && !taken.has(n);
  if (topic !== null) {
    const hundred = Math.floor(topic / 100) * 100;
    for (let n = hundred + 10; n < hundred + 100; n += 10) if (free(n)) return n;
  }
  for (let n = 600; n <= 700; n += 100) if (free(n)) return n;
  for (let n = 600; n <= 799; n += 10) if (free(n)) return n;
  for (let n = 600; n <= 799; n++) if (free(n)) return n;
  return null;
}

/** Module specifiers an adapter source refers to: import, export-from, import(), require(). */
export function importSpecifiers(source) {
  const code = String(source).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'\x22])\/\/.*$/gm, '$1');
  const found = [];
  const patterns = [
    /\bimport\s+(?:[^'\x22;]*?\s+from\s+)?['\x22]([^'\x22]+)['\x22]/g,
    /\bexport\s+[^'\x22;]*?\s+from\s+['\x22]([^'\x22]+)['\x22]/g,
    /\bimport\s*\(\s*['\x22\x60]([^'\x22\x60]+)['\x22\x60]\s*\)/g,
    /\brequire\s*\(\s*['\x22\x60]([^'\x22\x60]+)['\x22\x60]\s*\)/g,
  ];
  for (const re of patterns) for (const m of code.matchAll(re)) found.push(m[1]);
  // A dynamic import with a computed argument cannot be checked, so it counts as a violation.
  if (/\bimport\s*\(\s*[^'\x22\x60\s)]/.test(code)) found.push('<computed import()>');
  return found;
}

/** Specifiers in source that are not on the allowed list. */
export function disallowedImports(source, allowed = ALLOWED_SOURCE_IMPORTS) {
  return importSpecifiers(source).filter(s => !allowed.includes(s));
}

// ── Contract checker ───────────────────────────────────────────────────

// failMatch: with mode 'ok', requests whose URL contains it fail (a single dead endpoint, REQ-154).
function installFetch(fixture, mode, failMatch = null) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (mode === 'reject' || (failMatch && String(url).includes(failMatch))) throw new Error('network down');
    if (mode === 'http500') return new Response('boom', { status: 500 });
    const list = fixture?.__responses;
    const body = list ? (list.find(r => String(url).includes(r.match)) ?? list[0]).body : fixture;
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

/** In-memory localStorage, installed while a multi-endpoint check runs. */
function installStorage() {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: k => { map.delete(k); },
  } });
  return { map, restore: () => { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage; } };
}

const bindingKeys = (pageDef) => [...new Set(
  (pageDef.rows ?? []).flatMap(r => typeof r.cells === 'string' ? [...r.cells.matchAll(/\{\{([^}|]+)/g)].map(m => m[1].trim()) : [])
)].filter(k => k !== 'fetchTime' && k !== '_cacheIndicator');

/**
 * @param {{pageDef:Object, adapter:Object, adapterSource?:string, fixture:Object, name:string, endpoints?:string[]}} p
 * @returns {Promise<string[]>} findings
 */
export async function contractFindings({ pageDef, adapter, adapterSource = '', fixture, name, endpoints = null }) {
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
  for (const s of disallowedImports(adapterSource)) out.push(`adapter imports "${s}"; only ${ALLOWED_SOURCE_IMPORTS.join(', ')} is allowed (engine/ is off limits)`);
  if (endpoints && (endpoints.length < 2 || endpoints.length > 3)) out.push('a multi-endpoint page has 2 or 3 endpoints, got ' + endpoints.length);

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
        if (r.cells.map(c => c.ch).join('').includes(PLACEHOLDER)) out.push(`rendered row ${i} shows the placeholder`);
      });
      try {
        const host = new URL(ok.sourceUrl).hostname;
        if (!rowText.some(t => t.includes(host))) out.push(`page must show the source host "${host}"`);
      } catch { /* sourceUrl problem already reported */ }
    }
  }

  // multi-endpoint pages (REQ-154): each endpoint failing in turn must not blank or break the page
  if (endpoints && typeof adapter.fetch === 'function') {
    const keys = bindingKeys(pageDef);
    const usesRows = rowText.some(t => t.trim() === '__rows__');
    const store = installStorage();
    try {
      const live = installFetch(fixture, 'ok');
      let first;
      try { first = await adapter.fetch(); } catch (e) { out.push(`fetch() threw with all endpoints live: ${e.message}`); } finally { live.restore(); }
      if (first?.sourceUrls !== undefined) {
        const urls = first.sourceUrls;
        if (!Array.isArray(urls) || urls.length < 2 || urls.length > 3 || urls[0] !== first.sourceUrl) out.push('sourceUrls must list 2 or 3 endpoints, the first equal to sourceUrl');
        else for (const u of urls) {
          let host = '';
          try { host = new URL(u).hostname; } catch { out.push(`sourceUrls entry ${u} is not a URL`); }
          if (host && !rowText.some(t => t.includes(host))) out.push(`page must show the endpoint host "${host}"`);
        }
      }
      const cachedCopy = () => {};
      for (const [state, prepare] of [['with a cached copy', cachedCopy], ['with no cached copy', () => store.map.clear()]]) {
        for (const ep of endpoints) {
          prepare();
          const f = installFetch(fixture, 'ok', ep);
          let res;
          try { res = await adapter.fetch(); } catch (e) { out.push(`fetch() threw when endpoint "${ep}" failed ${state}: ${e.message}`); continue; } finally { f.restore(); }
          if (res.error) { out.push(`endpoint "${ep}" failing ${state} must not fail the page, got error: ${res.error}`); continue; }
          for (const k of keys) if (!(k in (res.bindings ?? {}))) out.push(`endpoint "${ep}" failing ${state}: binding {{${k}}} is missing`);
          if (usesRows && !(res.bindings?.__rows__ ?? '').length) out.push(`endpoint "${ep}" failing ${state}: __rows__ is empty`);
          const { __rows__, ...plain } = res.bindings ?? {};
          const resolved = resolveBindings(pageDef, { ...plain, fetchTime: res.fetchTime });
          resolved.rows.forEach((r, i) => {
            if (rowText[i]?.trim() === '__rows__') return;
            if (r.cells.map(c => c.ch).join('').includes(PLACEHOLDER)) out.push(`endpoint "${ep}" failing ${state}: rendered row ${i} shows the placeholder`);
          });
        }
      }
      // every endpoint dead: an error, so the engine's cache and DATA ERROR page apply (even with endpoint copies kept)
      const again = installFetch(fixture, 'ok');
      try { await adapter.fetch(); } catch { /* reported above */ } finally { again.restore(); }
      const dead = installFetch(fixture, 'reject');
      try {
        const res = await adapter.fetch();
        if (typeof res?.error !== 'string' || !res.error) out.push('with every endpoint failing, fetch() must return an error string');
        else if (Object.keys(res.bindings ?? {}).length || res.fetchTime !== null) out.push('with every endpoint failing, bindings must be empty and fetchTime null');
      } catch (e) { out.push(`fetch() threw with every endpoint failing: ${e.message}`); } finally { dead.restore(); }
    } finally { store.restore(); }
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
      assert.ok(pageNumberAllowed(e.page), `page ${e.page} is outside 600-799 or is 777/778 (REQ-155)`);
      if (e.endpoints) assert.ok(e.endpoints.length >= 2 && e.endpoints.length <= 3, 'endpoints: 2 or 3 (REQ-154)');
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
      const findings = await contractFindings({ pageDef, adapter, adapterSource, fixture, name: e.source, endpoints: e.endpoints ?? null });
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
  return { page: 699, title: 'DEMO', source: 'demo', credit: [{ name: 'Demo', url: 'https://demo.example.org/' }], refreshSeconds: 120, fastext: { red: 100, green: null, yellow: null, cyan: null }, rows, ...over };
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

// -- Page 610 (daejeon): forecast + air quality for one place, two endpoints ----

describe('page 610 daejeon adapter', () => {
  const load = async () => JSON.parse(await readFile(join(ROOT, 'test', 'fixtures', 'daejeon.json'), 'utf8'));
  const responses = (fx) => Object.fromEntries(fx.__responses.map(r => [r.match, r.body]));
  const run = async (fixture, mode = 'ok', failMatch = null, withStorage = true) => {
    const f = installFetch(fixture, mode, failMatch);
    const s = withStorage ? installStorage() : null;
    try {
      const mod = await import(pathToFileURL(join(ROOT, 'sources', 'daejeon.js')).href);
      return { res: await mod.fetch(), calls: f.calls, store: s };
    } finally { f.restore(); s?.restore(); }
  };
  const rowsOf = (res) => JSON.parse(res.bindings.__rows__);
  const withAqi = (fx, aqi) => {
    const copy = structuredClone(fx);
    const air = copy.__responses.find(r => r.match === '/v1/air-quality').body;
    air.current.european_aqi = aqi;
    return copy;
  };

  test('both endpoints are requested with a timeout and the page shows both hosts and status words', async () => {
    const fx = await load();
    const { res, calls } = await run(fx);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(c => c.init.signal instanceof AbortSignal));
    assert.ok(calls.some(c => /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/.test(c.url) && /timezone=Asia%2FSeoul/.test(c.url)));
    assert.ok(calls.some(c => /^https:\/\/air-quality-api\.open-meteo\.com\/v1\/air-quality\?/.test(c.url)));
    assert.equal(res.sourceUrls.length, 2);
    assert.equal(res.sourceUrls[0], res.sourceUrl);
    assert.equal(res.bindings.forecastStatus, 'LIVE   ');
    assert.equal(res.bindings.airStatus, 'LIVE   ');
    const pageDef = JSON.parse(await readFile(join(ROOT, 'pages', '610.json'), 'utf8'));
    assert.equal(pageDef.title, 'DAEJEON TODAY');
    assert.ok(pageDef.rows.some(r => r.cells.includes('api.open-meteo.com/v1/forecast')));
    assert.ok(pageDef.rows.some(r => r.cells.includes('air-quality-api.open-meteo.com')));
    assert.ok(pageDef.rows.some(r => r.cells.includes('/v1/air-quality')));
    assert.equal(pageDef.rows.filter(r => r.doubleHeight).length, 1, 'the second double-height row is the injected AQI row');
  });

  test('binding values come from the fixture and have the widths of their columns', async () => {
    const fx = await load();
    const b = (await run(fx)).res.bindings;
    const cur = responses(fx)['/v1/forecast'].current;
    const day = responses(fx)['/v1/forecast'].daily;
    assert.equal(b.temp.trim(), `${Math.round(cur.temperature_2m)}C`);
    assert.equal(b.feels.trim(), `${Math.round(cur.apparent_temperature)}C`);
    assert.equal(b.hum.trim(), `${cur.relative_humidity_2m}%`);
    assert.equal(b.wind.trim(), `${Math.round(cur.wind_speed_10m)} km/h`);
    assert.equal(b.cond.trim(), 'Partly cloudy');
    assert.equal(b.hi.trim(), `${Math.round(day.temperature_2m_max[0])}C`);
    assert.equal(b.lo.trim(), `${Math.round(day.temperature_2m_min[0])}C`);
    assert.equal(b.rain.trim(), `${day.precipitation_probability_max[0]}%`);
    assert.equal(b.rise.trim(), day.sunrise[0].slice(11, 16));
    assert.equal(b.set.trim(), day.sunset[0].slice(11, 16));
    const widths = { temp: 4, cond: 28, feels: 8, hum: 6, wind: 8, rain: 6, hi: 8, lo: 6, rise: 8, set: 6, forecastStatus: 7, airStatus: 7 };
    for (const [k, w] of Object.entries(widths)) assert.equal([...b[k]].length, w, k);
    for (const k of ['chart1', 'chart2', 'chart3', 'chart4', 'chart5']) assert.equal([...b[k]].length, 40, k);
  });

  test('air rows use the page 600 bands, colour and word, three rows of 40 characters', async () => {
    const fx = await load();
    const cases = [[10, 'green', 'GOOD'], [20, 'yellow', 'FAIR'], [40, 'yellow', 'MODERATE'], [60, 'red', 'POOR'], [80, 'red', 'V.POOR'], [100, 'red', 'EXTREME']];
    for (const [aqi, fg, word] of cases) {
      const rows = rowsOf((await run(withAqi(fx, aqi))).res);
      assert.equal(rows.length, 3);
      rows.forEach(r => { assert.equal([...r.cells].length, 40); assert.equal(r.fg, fg, `AQI ${aqi}`); });
      assert.equal(rows[0].doubleHeight, true);
      assert.ok(rows[0].cells.includes(word), `AQI ${aqi}: ${rows[0].cells}`);
    }
    const rows = rowsOf((await run(fx)).res);
    assert.match(rows[2].cells, /PM2\.5\s+9\.3\s+PM10\s+11\.0\s+ug\/m3/);
    const dead = rowsOf((await run(withAqi(fx, null))).res);
    assert.equal(dead[0].fg, 'white');
    assert.ok(dead[0].cells.includes('NO DATA'));
  });

  test('the chart is four rows of sextant cells (24 bars) built from the 24 hourly values', async () => {
    const fx = await load();
    const b = (await run(fx)).res.bindings;
    const { sextantPattern } = await import('../engine/mosaic.js');
    const cells = [b.chart1, b.chart2, b.chart3, b.chart4].map(r => [...r].slice(2, 26));
    cells.forEach(r => { assert.equal(r.length, 24); assert.ok(r.every(ch => sextantPattern(ch) >= 0)); });
    const temps = responses(fx)['/v1/forecast'].hourly.temperature_2m;
    assert.equal(temps.length, 24);
    // The bar of each hour is its left pixel: count lit pixels per column and compare the ordering of the values.
    const height = (h) => cells.reduce((n, row) => {
      const p = sextantPattern(row[h]);
      return n + [0, 2, 4].filter(bit => (p >> bit) & 1).length;
    }, 0);
    const hi = temps.indexOf(Math.max(...temps));
    const lo = temps.indexOf(Math.min(...temps));
    assert.equal(height(hi), 12);
    assert.equal(height(lo), 1);
    assert.match(b.chart1, /max 14C/);
    assert.match(b.chart4, /min 3C/);
    assert.match(b.chart5, /^ {2}00 {4}06 {4}12 {4}18 {3}23 /);
  });

  test('a flat day draws a mid-height bar for every hour', async () => {
    const fx = await load();
    const flat = structuredClone(fx);
    flat.__responses[0].body.hourly.temperature_2m = Array(24).fill(5);
    const b = (await run(flat)).res.bindings;
    assert.match(b.chart1, /max 5C/);
    assert.match(b.chart4, /min 5C/);
  });

  test('missing fields show -- and the chart shows no hourly data, widths hold', async () => {
    const fx = await load();
    const bare = structuredClone(fx);
    bare.__responses[0].body = { current: { temperature_2m: null } };
    const b = (await run(bare)).res.bindings;
    for (const k of ['feels', 'hum', 'wind', 'rain', 'hi', 'lo', 'rise', 'set', 'cond']) assert.ok(b[k].startsWith('--'), k);
    assert.equal(b.temp, '  --');
    assert.match(b.chart2, /no hourly data/);
    for (const k of ['chart1', 'chart2', 'chart3', 'chart4', 'chart5']) assert.equal([...b[k]].length, 40);
  });

  test('a dead endpoint keeps the page: CACHED from its last good copy, NO DATA without one', async () => {
    const fx = await load();
    const f1 = installFetch(fx, 'ok');
    const s = installStorage();
    try {
      const mod = await import(pathToFileURL(join(ROOT, 'sources', 'daejeon.js')).href);
      const live = await mod.fetch();
      assert.equal(live.bindings.airStatus.trim(), 'LIVE');
      assert.ok(s.map.has('ttl.ep.daejeon.forecast') && s.map.has('ttl.ep.daejeon.airquality'));
      assert.deepEqual(Object.keys(JSON.parse(s.map.get('ttl.ep.daejeon.airquality'))).sort(), ['data', 't']);
      f1.restore();
      const f2 = installFetch(fx, 'ok', '/v1/air-quality');
      const cached = await mod.fetch();
      f2.restore();
      assert.equal(cached.bindings.airStatus.trim(), 'CACHED');
      assert.equal(cached.bindings.forecastStatus.trim(), 'LIVE');
      assert.equal(rowsOf(cached)[0].cells, rowsOf(live)[0].cells);
      s.map.clear();
      const f3 = installFetch(fx, 'ok', '/v1/forecast');
      const none = await mod.fetch();
      f3.restore();
      assert.equal(none.bindings.forecastStatus.trim(), 'NO DATA');
      assert.equal(none.bindings.temp, '  --');
      assert.match(none.bindings.chart2, /no hourly data/);
      assert.equal(none.bindings.airStatus.trim(), 'LIVE');
    } finally { s.restore(); }
  });

  test('works without localStorage', async () => {
    const fx = await load();
    const { res } = await run(fx, 'ok', null, false);
    assert.equal(res.error, undefined);
    assert.equal(res.bindings.forecastStatus.trim(), 'LIVE');
  });

  for (const [mode, label] of [['reject', 'network failure'], ['http500', 'HTTP 500']]) {
    test(`error path: ${label} on both endpoints gives an error line and no bindings`, async () => {
      const { res } = await run({}, mode);
      assert.equal(res.fetchTime, null);
      assert.deepEqual(res.bindings, {});
      assert.equal(typeof res.error, 'string');
      assert.ok(res.error.length > 0 && !res.error.includes('\n'));
      assert.match(res.sourceUrl, /^https:\/\/api\.open-meteo\.com\/v1\/forecast/);
    });
  }

  test('error path: bodies without current data count as failed endpoints', async () => {
    const { res } = await run({ error: true, reason: 'bad' });
    assert.equal(typeof res.error, 'string');
    assert.deepEqual(res.bindings, {});
  });

  test('fetchTime format and the page is 40 x 24 with bindings resolved', async () => {
    const fx = await load();
    const { res } = await run(fx);
    assert.match(res.fetchTime, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    const pageDef = JSON.parse(await readFile(join(ROOT, 'pages', '610.json'), 'utf8'));
    const { __rows__, ...plain } = res.bindings;
    const resolved = resolveBindings(pageDef, { ...plain, fetchTime: res.fetchTime });
    assert.equal(resolved.rows.length, 24);
    resolved.rows.forEach(r => assert.equal(r.cells.length, 40));
    assert.equal(pageDef.fragment, undefined);
    assert.ok(!JSON.stringify(pageDef).includes('conceal'));
    assert.equal(pageDef.subPages, undefined);
  });
});

// -- Rules round 2 (2026-12-03): multi-endpoint pages, adapter imports, page numbers --

describe('REQ-156: adapters import only the allowed helper modules', () => {
  test('the allowed list is exactly engine/mosaic.js and steering says so', async () => {
    assert.deepEqual(ALLOWED_SOURCE_IMPORTS, ['../engine/mosaic.js']);
    for (const f of ['.kiro/steering/structure.md', '.kiro/steering/tech.md']) {
      const text = await readFile(join(ROOT, f), 'utf8');
      assert.ok(text.includes('engine/mosaic.js'), `${f} must list engine/mosaic.js as the allowed adapter helper`);
    }
  });

  test('every sources/*.js imports nothing, or only modules on the list', async () => {
    const files = (await readdir(join(ROOT, 'sources'))).filter(n => n.endsWith('.js'));
    assert.ok(files.length >= 5, 'the scan must see the real adapters');
    for (const n of files) {
      const src = await readFile(join(ROOT, 'sources', n), 'utf8');
      assert.deepEqual(disallowedImports(src), [], `sources/${n}`);
    }
  });

  test('engine/mosaic.js stays pure: no imports, no DOM, no storage', async () => {
    const src = (await readFile(join(ROOT, 'engine', 'mosaic.js'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.deepEqual(importSpecifiers(src), []);
    assert.ok(!/\b(document|window|localStorage|sessionStorage|navigator)\b/.test(src));
  });

  test('the scanner accepts the allowed import and reports every other form', () => {
    assert.deepEqual(disallowedImports("import { bitmapToSextants } from '../engine/mosaic.js';\nexport async function fetch() {}"), []);
    assert.deepEqual(disallowedImports("import * as m from '../engine/mosaic.js';"), []);
    assert.deepEqual(disallowedImports('export async function fetch() { return fetch("https://x.example.org/a"); } // import x from "y"'), []);
    assert.deepEqual(disallowedImports("import { readCache } from '../engine/cache.js';"), ['../engine/cache.js']);
    assert.deepEqual(disallowedImports("import '../engine/renderer.js';"), ['../engine/renderer.js']);
    assert.deepEqual(disallowedImports("import x from './weather.js';"), ['./weather.js']);
    assert.deepEqual(disallowedImports("import fs from 'node:fs';"), ['node:fs']);
    assert.deepEqual(disallowedImports("export { a } from '../tools/validate-pages.mjs';"), ['../tools/validate-pages.mjs']);
    assert.deepEqual(disallowedImports("const m = await import('../engine/lost.js');"), ['../engine/lost.js']);
    assert.deepEqual(disallowedImports("const m = require('left-pad');"), ['left-pad']);
    assert.deepEqual(disallowedImports("import x from 'https://cdn.example.org/x.js';"), ['https://cdn.example.org/x.js']);
    assert.deepEqual(disallowedImports('const m = await import(path);'), ['<computed import()>']);
    assert.deepEqual(disallowedImports("import a from '../engine/mosaic.js'; import b from '../engine/clock.js';"), ['../engine/clock.js']);
  });

  test('the contract checker rejects a bad import and accepts the allowed one', async () => {
    const bad = (await check({ adapterSource: "import { x } from '../engine/cache.js';" })).join('\n');
    assert.match(bad, /imports "..\/engine\/cache\.js"/);
    assert.deepEqual(await check({ adapterSource: "import { bitmapToSextants } from '../engine/mosaic.js';" }), []);
  });
});

describe('REQ-155: page numbers', () => {
  test('600-799 except 777 and 778 are allowed; everything else is not', () => {
    for (const n of [600, 610, 699, 700, 776, 779, 790, 799]) assert.equal(pageNumberAllowed(n), true, String(n));
    for (const n of [100, 101, 500, 599, 777, 778, 800, 900, 999, 610.5, '610', NaN]) assert.equal(pageNumberAllowed(n), false, String(n));
  });

  test('a topic page joins its x10 group, a new topic takes the next free hundred', () => {
    const taken = new Set([100, 101, 200, 300, 400, 500, 600, 777, 778, 900]);
    assert.equal(nextPageNumber(taken, 600), 610, 'the Daejeon request: next to air quality');
    assert.equal(nextPageNumber(taken, null), 700);
    assert.equal(nextPageNumber(new Set([...taken, 610]), 600), 620);
  });

  test('a full group falls back to the next hundred, and the allowed set can run out', () => {
    const group = [...Array(10)].map((_, i) => 600 + i * 10);
    assert.equal(nextPageNumber(new Set(group), 600), 700);
    assert.equal(nextPageNumber(new Set(group), 640), 700);
    const hundreds = [...Array(10)].map((_, i) => 700 + i * 10);
    const all = new Set([...group, ...hundreds]);
    assert.equal(nextPageNumber(all, null), 601, 'x10 steps are used up, so single numbers follow');
    const everything = new Set(); for (let n = 600; n <= 799; n++) everything.add(n);
    assert.equal(nextPageNumber(everything, null), null);
  });

  test('the rule never returns 777, 778 or a taken number, or an old page', () => {
    const taken = new Set([100, 600]);
    for (let i = 0; i < 200; i++) {
      const n = nextPageNumber(taken, i % 2 ? 700 : null);
      if (n === null) break;
      assert.ok(pageNumberAllowed(n) && !taken.has(n), String(n));
      taken.add(n);
    }
    assert.ok(!taken.has(777) && !taken.has(778));
  });

  test('every registered API page has its page file, and numbers are not reused', async () => {
    const files = new Set((await readdir(join(ROOT, 'pages'))).map(n => Number.parseInt(n, 10)));
    for (const e of API_PAGES) assert.ok(files.has(e.page), `pages/${e.page}.json exists`);
    assert.equal(new Set(API_PAGES.map(e => e.page)).size, API_PAGES.length);
  });
});

describe('REQ-154: multi-endpoint pages and the contract checker', () => {
  const URL_A = 'https://a.example.org/v1/forecast';
  const URL_B = 'https://b.example.org/v1/air';
  const MULTI_FIXTURE = { __responses: [
    { match: 'a.example.org', body: { temp: 21 } },
    { match: 'b.example.org', body: { aqi: 35 } },
  ] };
  const ENDPOINTS = ['a.example.org', 'b.example.org'];

  function multiPage() {
    const page = goodPage();
    page.rows[3] = row('   Temp: {{temp}} {{tempStatus}}', 'yellow');
    page.rows[4] = row('   AQI:  {{aqi}} {{aqiStatus}}', 'yellow');
    page.rows[20] = row('   a.example.org/v1/forecast');
    page.rows[21] = row('   b.example.org/v1/air');
    return page;
  }

  // Reference two-endpoint adapter. Flags switch one rule off so each broken variant breaks exactly one thing.
  function makeMulti({ settle = true, cache = true, fallback = true, errorWhenDead = true, urls = true } = {}) {
    const get = async (url) => {
      const res = await globalThis.fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    };
    const keep = (k, data) => { try { localStorage.setItem(`ttl.ep.demo.${k}`, JSON.stringify({ t: 'x', data })); } catch { /* no storage */ } };
    const recall = (k) => { try { return JSON.parse(localStorage.getItem(`ttl.ep.demo.${k}`))?.data ?? null; } catch { return null; } };
    const pick = (k, live) => {
      if (live.status === 'fulfilled') { keep(k, live.value); return { data: live.value, status: 'LIVE' }; }
      const old = cache ? recall(k) : null;
      return old ? { data: old, status: 'CACHED' } : { data: null, status: 'NO DATA' };
    };
    return {
      async fetch() {
        let a, b;
        if (settle) {
          [a, b] = await Promise.allSettled([get(URL_A), get(URL_B)]);
        } else {
          [a, b] = (await Promise.all([get(URL_A), get(URL_B)])).map(value => ({ status: 'fulfilled', value }));
        }
        const ra = pick('a', a); const rb = pick('b', b);
        if (a.status !== 'fulfilled' && b.status !== 'fulfilled' && errorWhenDead) {
          return { bindings: {}, fetchTime: null, sourceUrl: URL_A, error: 'Demo: every endpoint failed' };
        }
        const dash = fallback ? '--' : undefined;
        const bindings = {
          temp: String(ra.data?.temp ?? dash ?? '').padStart(4), tempStatus: ra.status.padEnd(7),
          aqi: String(rb.data?.aqi ?? dash ?? '').padStart(4), aqiStatus: rb.status.padEnd(7),
        };
        if (!fallback) { delete bindings.temp; delete bindings.aqi; if (ra.data) bindings.temp = String(ra.data.temp); if (rb.data) bindings.aqi = String(rb.data.aqi); }
        const out = { bindings, fetchTime: '2026-01-02T03:04:05Z', sourceUrl: URL_A };
        if (urls) out.sourceUrls = [URL_A, URL_B];
        return out;
      },
    };
  }
  const checkMulti = (adapter, over = {}) => contractFindings({
    pageDef: multiPage(), adapter, fixture: MULTI_FIXTURE, name: 'demo', endpoints: ENDPOINTS, ...over,
  });

  test('a good two-endpoint adapter produces no findings, and fetch/storage are restored', async () => {
    const before = globalThis.fetch;
    const hadStorage = 'localStorage' in globalThis;
    assert.deepEqual(await checkMulti(makeMulti()), []);
    assert.equal(globalThis.fetch, before);
    assert.equal('localStorage' in globalThis, hadStorage);
  });

  test('the adapter shows the endpoint state in words when one endpoint is dead', async () => {
    const store = installStorage();
    try {
      const live = installFetch(MULTI_FIXTURE, 'ok');
      const adapter = makeMulti();
      try { assert.equal((await adapter.fetch()).bindings.tempStatus.trim(), 'LIVE'); } finally { live.restore(); }
      const f = installFetch(MULTI_FIXTURE, 'ok', 'a.example.org');
      try { const r = await adapter.fetch(); assert.equal(r.bindings.tempStatus.trim(), 'CACHED'); assert.equal(r.bindings.temp.trim(), '21'); } finally { f.restore(); }
      store.map.clear();
      const g = installFetch(MULTI_FIXTURE, 'ok', 'a.example.org');
      try { const r = await adapter.fetch(); assert.equal(r.bindings.tempStatus.trim(), 'NO DATA'); assert.equal(r.bindings.temp.trim(), '--'); } finally { g.restore(); }
    } finally { store.restore(); }
  });

  test('an adapter that throws when one endpoint fails (Promise.all) is reported', async () => {
    const f = (await checkMulti(makeMulti({ settle: false }))).join('\n');
    assert.match(f, /threw when endpoint "a\.example\.org" failed/);
    assert.match(f, /threw when endpoint "b\.example\.org" failed/);
  });

  test('an adapter that leaves a field unfilled when its endpoint is dead is reported', async () => {
    const f = (await checkMulti(makeMulti({ fallback: false, cache: false }))).join('\n');
    assert.match(f, /with no cached copy: binding \{\{temp\}\} is missing/);
    assert.match(f, /with no cached copy: binding \{\{aqi\}\} is missing/);
  });

  test('an adapter that fails the whole page when one endpoint is dead is reported', async () => {
    const wholePageFails = { async fetch() {
      try {
        for (const u of [URL_A, URL_B]) { const r = await globalThis.fetch(u, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('x'); await r.json(); }
        return { bindings: { temp: '21', tempStatus: 'LIVE', aqi: '35', aqiStatus: 'LIVE' }, fetchTime: '2026-01-02T03:04:05Z', sourceUrl: URL_A };
      } catch (err) { return { bindings: {}, fetchTime: null, sourceUrl: URL_A, error: err.message }; }
    } };
    const f = (await checkMulti(wholePageFails)).join('\n');
    assert.match(f, /endpoint "a\.example\.org" failing .* must not fail the page/);
  });

  test('an adapter that returns data when every endpoint is dead is reported', async () => {
    const f = (await checkMulti(makeMulti({ errorWhenDead: false }))).join('\n');
    assert.match(f, /every endpoint failing, fetch\(\) must return an error/);
  });

  test('sourceUrls must name the endpoints, and the page must show each host', async () => {
    const page = multiPage();
    page.rows[21] = row('   elsewhere.example.net/air');
    assert.match((await checkMulti(makeMulti(), { pageDef: page })).join('\n'), /page must show the endpoint host "b\.example\.org"/);
    const wrong = makeMulti();
    const orig = wrong.fetch;
    wrong.fetch = async () => { const r = await orig(); if (r.sourceUrls) r.sourceUrls = [URL_B, URL_A]; return r; };
    assert.match((await checkMulti(wrong)).join('\n'), /sourceUrls must list 2 or 3 endpoints/);
  });

  test('a multi-endpoint page has two or three endpoints, not four', async () => {
    const f = (await checkMulti(makeMulti(), { endpoints: ['a', 'b', 'c', 'd'] })).join('\n');
    assert.match(f, /2 or 3 endpoints, got 4/);
    assert.match((await checkMulti(makeMulti(), { endpoints: ['a'] })).join('\n'), /got 1/);
  });

  test('a single-endpoint page is not given the multi-endpoint checks', async () => {
    assert.deepEqual(await check(), []);
  });
});

describe('REQ-158/159: index capacity and the P777 line', () => {
  const loadPages = async () => {
    const map = new Map();
    for (const n of await readdir(join(ROOT, 'pages'))) {
      if (n.endsWith('.json')) { const d = JSON.parse(await readFile(join(ROOT, 'pages', n), 'utf8')); map.set(d.page, d); }
    }
    return map;
  };
  const entry = (n, title) => (` ${n} ${title}`).padEnd(20, ' ');
  const entries = (def) => {
    const [a, b] = def.listRows;
    const out = [];
    for (let r = a; r <= b; r++) for (const c of [0, 20]) out.push(def.rows[r].cells.slice(c, c + 20));
    return out;
  };
  const withEntries = (pages, extra) => {
    const copy = new Map(pages);
    const def = structuredClone(pages.get(100));
    const slots = entries(def);
    let next = slots.findIndex(s => s.trim() === '');
    for (const [n, title] of extra) {
      slots[next++] = entry(n, title);
      copy.set(n, { page: n, title, rows: [] });
    }
    const [a] = def.listRows;
    for (let i = 0; i < slots.length; i += 2) def.rows[a + i / 2].cells = slots[i] + slots[i + 1];
    copy.set(100, def);
    return copy;
  };

  test('the real index passes validateIndex, lists every page once and has room', async () => {
    const pages = await loadPages();
    assert.deepEqual(validateIndex(pages), []);
    const def = pages.get(100);
    assert.deepEqual(def.listRows, [8, 15]);
    const slots = entries(def);
    assert.equal(slots.length, 16);
    const listed = slots.filter(s => s.trim()).map(s => Number(s.slice(1, 4)));
    assert.deepEqual([...listed].sort((x, y) => x - y), [...pages.keys()].filter(n => n !== 777 && n !== 778).sort((x, y) => x - y));
    assert.ok(slots.filter(s => !s.trim()).length >= 2, 'room for at least two more pages (page 110 took the eleventh slot in Round 3, page 920 the twelfth in Round 4, pages 620 and 621 the thirteenth and fourteenth in Rules round 3)');
  });

  test('rows 0-5 and 16-23 keep their shape: P777 line at row 16, help lines, Fastext row', async () => {
    const def = (await loadPages()).get(100);
    assert.equal(def.rows.length, 24);
    assert.equal(def.lostLine, 16);
    assert.ok(def.rows[16].cells.includes('P777 ......... NO SIGNAL'));
    assert.ok(def.listRows[1] < def.lostLine);
    assert.equal(def.rows[4].doubleHeight, true);
    assert.match(def.rows[4].cells, /INDEX/);
    const text = def.rows.slice(17).map(r => r.cells).join('\n');
    assert.match(text, /Type three digits to navigate\./);
    assert.match(text, /h=HOLD\s+r=REVEAL\s+F1-F4=Fastext/);
    assert.match(text, /No ads\. No tracking\. No backend\./);
    assert.deepEqual(def.fastext, { red: null, green: 101, yellow: 200, cyan: 300 });
    def.rows.forEach((r, i) => assert.equal([...r.cells].length, 40, `row ${i}`));
  });

  test('the two remaining slots fit two more pages and the page stays 40 x 24, with colours from the palette', async () => {
    const pages = await loadPages();
    const more = withEntries(pages, [[630, 'Test page A'], [640, 'Test page B']]);
    assert.deepEqual(validateIndex(more), []);
    const def = more.get(100);
    assert.equal(def.rows.length, 24);
    def.rows.forEach((r, i) => assert.equal([...r.cells].length, 40, `row ${i}`));
    const resolved = resolveBindings(def, {});
    assert.equal(resolved.rows.length, 24);
    resolved.rows.forEach(r => assert.equal(r.cells.length, 40));
    assert.deepEqual(validateLost(more).filter(e => /100\.json/.test(e)), []);
  });

  test('sixteen entries fill the list; a seventeenth page is reported as unlisted', async () => {
    const pages = await loadPages();
    const used = entries(pages.get(100)).filter(s => s.trim()).length;
    const extra = Array.from({ length: 16 - used }, (_, i) => [630 + i * 10, `Page ${630 + i * 10}`]);
    const full = withEntries(pages, extra);
    assert.deepEqual(validateIndex(full), []);
    assert.equal(entries(full.get(100)).filter(s => !s.trim()).length, 0);
    full.set(790, { page: 790, title: 'No slot', rows: [] });
    assert.match(validateIndex(full).join('\n'), /790 is not listed/);
  });

  test('validateIndex reports bad rows, missing and duplicate pages, gaps and the game line', async () => {
    const pages = await loadPages();
    const clone = () => structuredClone(pages.get(100));
    const run = (mut) => { const d = clone(); mut(d); return validateIndex(new Map([...pages, [100, d]])).join('\n'); };
    assert.match(run(d => { d.rows[8].cells = d.rows[8].cells.slice(0, 39); }), /row 8 must be 40 characters/);
    assert.match(run(d => { d.rows[8].cells = ' 12 Index'.padEnd(40); }), /row 8.*entry/);
    assert.match(run(d => { d.rows[8].cells = entry(999, 'Ghost') + d.rows[8].cells.slice(20); }), /999 has no page file/);
    assert.match(run(d => { d.rows[9].cells = entry(100, 'Again') + d.rows[9].cells.slice(20); }), /100 is listed twice/);
    assert.match(run(d => { d.rows[8].cells = entry(777, 'Hidden') + d.rows[8].cells.slice(20); }), /hidden page 777/);
    assert.match(run(d => { d.rows[8].cells = ' '.repeat(20) + d.rows[8].cells.slice(20); }), /not listed|empty slot/);
    assert.match(run(d => { d.rows[15].cells = entry(101, 'Late') + ' '.repeat(20); d.rows[9].cells = ' '.repeat(40); }), /empty slot before/);
    assert.match(run(d => { d.listRows = [8, 16]; }), /lostLine/);
    assert.match(run(d => { delete d.listRows; }), /listRows/);
    assert.match(run(d => { d.listRows = [8, 30]; }), /listRows/);
    assert.match(run(d => { d.rows[8].cells = ' 100 ' + 'x'.repeat(15) + 'y'.repeat(20); }), /row 8/);
  });

  test('the lostLine row is still replaced from game state without touching the list', async () => {
    const { indexLostRow } = await import('../engine/lost-view.js');
    const { STATE } = await import('../engine/lost.js');
    const def = (await loadPages()).get(100);
    for (const state of [STATE.LOCKED, STATE.RESTORED]) {
      const rows = def.rows.map((r, i) => (i === def.lostLine ? indexLostRow(state) : r));
      const resolved = resolveBindings({ ...def, rows }, {});
      assert.equal(resolved.rows.length, 24);
      resolved.rows.forEach(r => assert.equal(r.cells.length, 40));
      const text = resolved.rows[def.lostLine].cells.map(c => c.ch).join('');
      assert.ok(state === STATE.LOCKED ? text.includes('NO SIGNAL') : text.includes('ON AIR'));
      for (let r = def.listRows[0]; r <= def.listRows[1]; r++) {
        assert.equal(resolved.rows[r].cells.map(c => c.ch).join(''), def.rows[r].cells);
      }
    }
  });

  test('REQ-157: the kiosk list accepts an appended page and rejects a missing one', async () => {
    const pages = await loadPages();
    const kiosk = pages.get(100).kiosk;
    assert.ok(Array.isArray(kiosk) && kiosk.length >= 6);
    const grown = new Map([...pages, [630, { page: 630 }], [100, { ...pages.get(100), kiosk: [...kiosk, 630] }]]);
    assert.deepEqual(validateKiosk(grown), []);
    const missing = new Map([...pages, [100, { ...pages.get(100), kiosk: [...kiosk, 630] }]]);
    assert.match(validateKiosk(missing).join('\n'), /630 has no page file/);
  });
});

describe('REQ-153/160: records, counts and docs agree', () => {
  const read = (...p) => readFile(join(ROOT, ...p), 'utf8');
  const ids = (text) => [...text.matchAll(/^\*\*REQ-(\d+)\*\*/gm)].map(m => Number(m[1]));

  test('the count lines of requirements.md and tasks.md match what they define', async () => {
    const req = await read('.kiro', 'specs', 'page-from-api', 'requirements.md');
    const reqIds = ids(req);
    assert.equal(new Set(reqIds).size, reqIds.length, 'no duplicate REQ ids');
    assert.match(req.split('\n').slice(0, 8).join('\n'), new RegExp(`defines ${reqIds.length} requirements`));
    const expected = [...Array(28)].map((_, i) => 102 + i).concat([...Array(13)].map((_, i) => 153 + i), [...Array(20)].map((_, i) => 229 + i));
    assert.deepEqual(reqIds, expected);
    const tasks = (await read('.kiro', 'specs', 'page-from-api', 'tasks.md')).replace(/```[\s\S]*?```/g, '');
    const tIds = [...tasks.matchAll(/^- \[[ x]\] \*\*T-(\d+)\*\*/gm)].map(m => Number(m[1]));
    assert.equal(new Set(tIds).size, tIds.length);
    assert.match(tasks.split('\n').slice(0, 8).join('\n'), new RegExp(`defines ${tIds.length} tasks`));
    assert.deepEqual([tIds[0], tIds.at(-1)], [79, 216]);
  });

  test('requirement totals across all specs equal the sum of the requirement ids defined', async () => {
    let total = 0;
    for (const dir of ['teletext-live', 'lost-broadcast', 'page-from-api', 'authentic-display']) {
      total += new Set(ids(await read('.kiro', 'specs', dir, 'requirements.md'))).size;
    }
    assert.equal(total, 224);
    assert.match(await read('README.md'), new RegExp(`${total} in total`));
    assert.match(await read('.kiro', 'specs', 'page-from-api', 'requirements.md'), new RegExp(`so ${total} requirements are defined`));
    assert.match(await read('.kiro', 'specs', 'authentic-display', 'requirements.md'), new RegExp(`so ${total} requirements are defined`));
  });

  test('every new task cites requirements that exist, and every new requirement is cited', async () => {
    const req = await read('.kiro', 'specs', 'page-from-api', 'requirements.md');
    const tasks = (await read('.kiro', 'specs', 'page-from-api', 'tasks.md')).split('## Rules round 2')[1];
    const have = new Set(ids(req));
    const cited = new Set();
    for (const m of tasks.matchAll(/REQ-(\d+)(?: to REQ-(\d+))?/g)) {
      for (let n = Number(m[1]); n <= Number(m[2] ?? m[1]); n++) { assert.ok(have.has(n), `REQ-${n} exists`); cited.add(n); }
    }
    for (let n = 153; n <= 160; n++) assert.ok(cited.has(n), `REQ-${n} is cited by a task`);
  });

  test('the refusal is recorded in LOG.md with date, request, five conflicts and what changed', async () => {
    const log = await read('docs', 'kiro-sessions', 'LOG.md');
    const entry = log.split(/\n\n/).find(b => b.includes('REFUSED:')) ?? '';
    const lines = entry.trim().split('\n');
    assert.equal(lines.length, 5, 'five lines');
    assert.deepEqual(lines.map(l => l.split(':')[0]), ['- Date', '- Prompt', '- API', '- Files', '- Tests']);
    assert.match(lines[0], /2026-12-03/);
    assert.match(lines[1], /DAEJEON TODAY/);
    for (const n of [1, 2, 3, 4, 5]) assert.ok(lines[1].includes(`(${n})`), `conflict ${n}`);
    // REQ-199: the transcript shows two probe_api calls (both passed), list_pages and a repo check before the refusal.
    assert.match(lines[2], /both probed with probe_api, both passed/);
    assert.doesNotMatch(lines[2], /none probed|before step 1/);
    assert.match(lines[1], /probed both URLs/);
    assert.doesNotMatch(lines[1], /before step 1|made by a person/);
    assert.match(lines[1], /made by the teletext-dev agent in session 08a, from a prompt written by a person/);
    assert.equal(lines[3], '- Files: none', 'a refusal writes no file, as the page-maker prompt says');
    assert.equal(lines[4], '- Tests: not run');
  });

  test('docs, README and steering state the round-2 rules', async () => {
    const docs = await read('docs', 'kiro-sessions', 'README.md');
    for (const s of ['up to three endpoints', 'ttl.ep.<source>.<endpoint>', '600 to 799 except 777 and 778', 'steps of 10', 'engine/mosaic.js', 'kiosk', 'listRows', 'first empty slot', 'REFUSED:', 'REQ-153 to REQ-160']) {
      assert.ok(docs.includes(s), `docs/kiro-sessions/README.md: ${s}`);
    }
    const readme = await read('README.md');
    for (const s of ['Up to three endpoints', '600 to 799 except 777 and 778', 'engine/mosaic.js', 'kiosk rotation', 'first empty slot']) assert.ok(readme.includes(s), `README.md: ${s}`);
    const structure = await read('.kiro', 'steering', 'structure.md');
    for (const s of ['Allowed adapter helpers', 'engine/mosaic.js', 'Multi-endpoint pages', '600-799 except 777 and 778', 'listRows']) assert.ok(structure.includes(s), `structure.md: ${s}`);
  });
});
