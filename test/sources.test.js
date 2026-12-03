/**
 * test/sources.test.js
 * Unit tests for all four source adapters.
 * Uses a mock globalThis.fetch injected before each test.
 *
 * Run with: node --test test/sources.test.js
 */

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ── Mock fetch helper ──────────────────────────────────────────────────

function mockFetch(responses) {
  let callCount = 0;
  globalThis.fetch = async (url) => {
    const r = Array.isArray(responses) ? responses[callCount++ % responses.length] : responses;
    if (r.throws) throw new Error(r.throws);
    return {
      ok: r.ok ?? true,
      status: r.status ?? 200,
      json: async () => r.body,
    };
  };
}

function mockFetchError(message) {
  globalThis.fetch = async () => { throw new Error(message); };
}

// ── weather.js ─────────────────────────────────────────────────────────

test('weather: happy path returns bindings for all 10 cities', async () => {
  // Open-Meteo returns an array of objects when multiple locations are requested
  const cityResponse = Array.from({ length: 10 }, (_, i) => ({
    latitude: i,
    longitude: i,
    current: { temperature_2m: 20 + i, weathercode: 0 },
    current_units: { temperature_2m: '°C' },
  }));

  mockFetch({ body: cityResponse });

  const { fetch: fetchWeather } = await import('../sources/weather.js');
  const result = await fetchWeather();

  assert.ok(!result.error, `should not have error, got: ${result.error}`);
  assert.ok(result.bindings, 'should have bindings');
  assert.ok(result.fetchTime, 'should have fetchTime');
  assert.equal(result.sourceUrl, 'https://api.open-meteo.com/v1/forecast');

  const expectedCities = ['Seoul', 'London', 'New York', 'Tokyo', 'Sydney',
                           'Lagos', 'Sao Paulo', 'Mumbai', 'Cairo', 'Toronto'];
  expectedCities.forEach(city => {
    assert.ok(`${city}_temp` in result.bindings,       `missing ${city}_temp`);
    assert.ok(`${city}_condition` in result.bindings,  `missing ${city}_condition`);
    // temp binding should contain °C
    assert.ok(result.bindings[`${city}_temp`].includes('°C'), `${city}_temp should include °C`);
    // condition should be ≤18 chars
    assert.ok(result.bindings[`${city}_condition`].length <= 18, `${city}_condition too long`);
  });
});

test('weather: network error returns error result', async () => {
  mockFetchError('Network failure');
  // Re-import with fresh module cache workaround: re-call the same export
  const { fetch: fetchWeather } = await import('../sources/weather.js');
  const result = await fetchWeather();
  assert.ok(result.error, 'should have error field');
  assert.equal(result.fetchTime, null);
});

test('weather: HTTP 5xx returns error result', async () => {
  mockFetch({ ok: false, status: 503, body: {} });
  const { fetch: fetchWeather } = await import('../sources/weather.js');
  const result = await fetchWeather();
  assert.ok(result.error, 'should have error on HTTP 5xx');
});

// ── earthquakes.js ─────────────────────────────────────────────────────

test('earthquakes: happy path returns __rows__ array', async () => {
  const mockGeoJSON = {
    type: 'FeatureCollection',
    features: [
      {
        properties: { mag: 5.2, place: '100 km NW of Tokyo, Japan', time: 1700000002000 },
        geometry: { coordinates: [139.69, 35.69, 15] },
      },
      {
        properties: { mag: 4.8, place: '50 km SE of Santiago, Chile', time: 1700000001000 },
        geometry: { coordinates: [-70.65, -33.46, 60] },
      },
      {
        properties: { mag: 6.1, place: 'South Pacific Ocean', time: 1700000003000 },
        geometry: { coordinates: [-170.0, -25.0, 10] },
      },
    ],
  };

  mockFetch({ body: mockGeoJSON });
  const { fetch: fetchEq } = await import('../sources/earthquakes.js');
  const result = await fetchEq();

  assert.ok(!result.error, `no error expected, got: ${result.error}`);
  assert.ok(result.bindings.__rows__, 'should have __rows__');
  assert.ok(result.fetchTime, 'should have fetchTime');
  assert.equal(result.sourceUrl, 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');

  const rows = JSON.parse(result.bindings.__rows__);
  assert.ok(Array.isArray(rows), '__rows__ should be a JSON array');
  assert.equal(rows.length, 3, 'should have one row per feature');

  // Every row string must be exactly 40 chars
  rows.forEach((row, i) => {
    assert.equal(row.cells.length, 40, `row ${i} cells should be 40 chars`);
  });

  // Sorted most-recent first (time 3000 > 2000 > 1000)
  assert.ok(rows[0].cells.includes('6.1'), 'first row should be M6.1 (most recent)');
});

test('earthquakes: empty feature list returns "no events" row', async () => {
  mockFetch({ body: { type: 'FeatureCollection', features: [] } });
  const { fetch: fetchEq } = await import('../sources/earthquakes.js');
  const result = await fetchEq();

  assert.ok(!result.error, 'no error expected');
  const rows = JSON.parse(result.bindings.__rows__);
  assert.equal(rows.length, 1, 'should have exactly one row for the no-events message');
  assert.ok(rows[0].cells.includes('No events'), 'row should say No events');
});

test('earthquakes: network error returns error result', async () => {
  mockFetchError('DNS failure');
  const { fetch: fetchEq } = await import('../sources/earthquakes.js');
  const result = await fetchEq();
  assert.ok(result.error, 'should have error');
  assert.equal(result.fetchTime, null);
});

// ── currency.js ────────────────────────────────────────────────────────

test('currency: happy path returns all currency pair bindings', async () => {
  const usdRates = { AUD: 1.51, BRL: 5.56, CAD: 1.43, CHF: 0.84, CNY: 6.65,
                     EUR: 0.92, GBP: 0.77, INR: 92.3, JPY: 159.6, KRW: 1331 };
  const eurRates = { AUD: 1.65, BRL: 6.06, CAD: 1.56, CHF: 0.92, CNY: 7.25,
                     USD: 1.09, GBP: 0.83, INR: 100.6, JPY: 173.9, KRW: 1450 };

  // currency.js makes two fetch calls (USD and EUR) — provide both
  mockFetch([
    { body: { amount: 1, base: 'USD', date: '2026-11-30', rates: usdRates } },
    { body: { amount: 1, base: 'EUR', date: '2026-11-30', rates: eurRates } },
  ]);

  const { fetch: fetchCurrency } = await import('../sources/currency.js');
  const result = await fetchCurrency();

  assert.ok(!result.error, `no error expected, got: ${result.error}`);
  assert.ok(result.fetchTime, 'should have fetchTime');

  const ccys = ['GBP', 'JPY', 'KRW', 'CNY', 'CAD', 'AUD', 'CHF', 'INR', 'BRL'];
  ccys.forEach(ccy => {
    assert.ok(`${ccy}_USD` in result.bindings, `missing ${ccy}_USD`);
    assert.ok(`${ccy}_EUR` in result.bindings, `missing ${ccy}_EUR`);
  });
  assert.ok('EUR_USD' in result.bindings, 'missing EUR_USD');
  assert.ok('USD_EUR' in result.bindings, 'missing USD_EUR');
});

test('currency: HTTP 5xx returns error result', async () => {
  mockFetch({ ok: false, status: 500, body: {} });
  const { fetch: fetchCurrency } = await import('../sources/currency.js');
  const result = await fetchCurrency();
  assert.ok(result.error, 'should have error on HTTP 5xx');
  assert.equal(result.fetchTime, null);
});

test('currency: network error returns error result', async () => {
  mockFetchError('Timeout');
  const { fetch: fetchCurrency } = await import('../sources/currency.js');
  const result = await fetchCurrency();
  assert.ok(result.error, 'should have error');
});

// ── iss.js ─────────────────────────────────────────────────────────────

test('iss: happy path returns lat/lon/alt/vel bindings and __mapRows__', async () => {
  mockFetch({
    body: {
      name: 'iss',
      id: 25544,
      latitude: 18.49,
      longitude: 112.32,
      altitude: 415.3,
      velocity: 27598.4,
      visibility: 'daylight',
    },
  });

  const { fetch: fetchISS } = await import('../sources/iss.js');
  const result = await fetchISS();

  assert.ok(!result.error, `no error expected, got: ${result.error}`);
  assert.ok(result.bindings.lat,          'missing lat binding');
  assert.ok(result.bindings.lon,          'missing lon binding');
  assert.ok(result.bindings.alt,          'missing alt binding');
  assert.ok(result.bindings.vel,          'missing vel binding');
  assert.ok(result.bindings.__mapRows__,  'missing __mapRows__ binding');
  assert.ok(result.bindings.mapRow0,      'missing mapRow0 binding');

  // lat/lon should contain degree symbol and direction
  assert.ok(result.bindings.lat.includes('°'), 'lat should contain °');
  assert.ok(result.bindings.lon.includes('°'), 'lon should contain °');

  // __mapRows__ should be valid JSON array of 12 sextant rows (REQ-135), each 40 cells
  const mapRows = JSON.parse(result.bindings.__mapRows__);
  assert.equal(mapRows.length, 12, 'map should have 12 rows');
  mapRows.forEach((row, i) => {
    assert.equal(row.cells.length, 40, `map row ${i} should be 40 chars`);
  });

  // Individual mapRow bindings should each be 40 characters (code points: sextants are outside the BMP)
  for (let i = 0; i < 12; i++) {
    assert.equal([...result.bindings[`mapRow${i}`]].length, 40, `mapRow${i} should be 40 chars`);
  }
});

test('iss: network error returns error result', async () => {
  mockFetchError('ISS unreachable');
  const { fetch: fetchISS } = await import('../sources/iss.js');
  const result = await fetchISS();
  assert.ok(result.error, 'should have error');
  assert.equal(result.fetchTime, null);
});

test('iss: HTTP error returns error result', async () => {
  mockFetch({ ok: false, status: 429, body: {} });
  const { fetch: fetchISS } = await import('../sources/iss.js');
  const result = await fetchISS();
  assert.ok(result.error, 'should have error on HTTP 429');
});
