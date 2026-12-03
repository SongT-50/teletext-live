/**
 * sources/daejeon.js
 * Page 610, DAEJEON TODAY: the weather and the air quality for one place (Daejeon, South Korea)
 * from two Open-Meteo endpoints, plus a 24-hour temperature bar chart in sextant cells.
 *
 * Endpoints (keyless, CORS-enabled), both requested with timezone=Asia/Seoul so times are local:
 *   forecast   https://api.open-meteo.com/v1/forecast?latitude=36.35&longitude=127.38&current=...&daily=...&hourly=...
 *   airquality https://air-quality-api.open-meteo.com/v1/air-quality?latitude=36.35&longitude=127.38&current=european_aqi,pm2_5,pm10
 *
 * Each endpoint has its own fallback: live data, then its last good copy in localStorage
 * (ttl.ep.daejeon.<endpoint>, value { t, data }), then "--" fields. The status bindings say
 * LIVE, CACHED or NO DATA. When both endpoints fail, fetch() resolves the error form so the
 * engine's whole-page cache applies.
 *
 * Bindings and their widths (the page puts each one in a fixed column):
 *   temp 4 (right aligned), cond 28, feels 8, hum 6, wind 8, rain 6, hi 8, lo 6, rise 8, set 6,
 *   forecastStatus 7, airStatus 7, chart1..chart5 40 (four chart rows and the hour axis),
 *   __rows__ = three 40-character rows (AQI double-height row, its blank partner, PM row)
 *   coloured by the AQI band, the same bands as page 600.
 */
import { bitmapToSextants } from '../engine/mosaic.js';

const FORECAST_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=36.35&longitude=127.38' +
  '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
  '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset' +
  '&hourly=temperature_2m,precipitation_probability&forecast_days=1&timezone=Asia%2FSeoul';
const AIR_URL =
  'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=36.35&longitude=127.38' +
  '&current=european_aqi,pm2_5,pm10&timezone=Asia%2FSeoul';

const isObj = (v) => v !== null && typeof v === 'object';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

const ENDPOINTS = [
  { key: 'forecast', url: FORECAST_URL, valid: (d) => isObj(d) && isObj(d.current) },
  { key: 'airquality', url: AIR_URL, valid: (d) => isObj(d) && isObj(d.current) },
];

const fit = (s, w) => String(s).padEnd(w, ' ').slice(0, w);
const fitRight = (s, w) => String(s).padStart(w, ' ').slice(-w);
const stamp = () => new Date().toISOString().slice(0, 19) + 'Z';

const degC = (v) => (isNum(v) ? `${Math.round(v)}C` : '--');
const pct = (v) => (isNum(v) ? `${Math.round(v)}%` : '--');
const clock = (v) => {
  const m = /T(\d{2}:\d{2})/.exec(String(v ?? ''));
  return m ? m[1] : '--';
};

/** WMO weather code to one condition word. */
function condition(code) {
  if (!isNum(code)) return '--';
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mostly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return '--';
}

/** European AQI band, same words and colours as page 600. */
function band(aqi) {
  if (!isNum(aqi)) return { word: 'NO DATA', fg: 'white' };
  if (aqi < 20) return { word: 'GOOD', fg: 'green' };
  if (aqi < 40) return { word: 'FAIR', fg: 'yellow' };
  if (aqi < 60) return { word: 'MODERATE', fg: 'yellow' };
  if (aqi < 80) return { word: 'POOR', fg: 'red' };
  if (aqi < 100) return { word: 'V.POOR', fg: 'red' };
  return { word: 'EXTREME', fg: 'red' };
}

const num = (v, digits, width) => fitRight(isNum(v) ? v.toFixed(digits) : '--', width);

function airRows(cur) {
  const aqi = cur?.european_aqi;
  const b = band(aqi);
  const row = (cells, doubleHeight = false) => ({
    fg: b.fg, bg: 'black', doubleHeight, cells: fit(cells, 40),
  });
  return [
    row(`  AIR  AQI ${num(aqi, 0, 3)}  ${b.word}`, true),
    row(''),
    row(`  PM2.5 ${num(cur?.pm2_5, 1, 5)}  PM10 ${num(cur?.pm10, 1, 5)}  ug/m3`),
  ];
}

/**
 * Four chart rows and the hour axis, each exactly 40 characters.
 * One bar per hour: one pixel wide with a one pixel gap, 12 pixels tall (four cell rows).
 */
function chartRows(temps) {
  const values = Array.from({ length: 24 }, (_, h) => (isNum(temps?.[h]) ? temps[h] : null));
  const have = values.filter((v) => v !== null);
  if (!have.length) {
    return [fit('', 40), fit('  no hourly data', 40), fit('', 40), fit('', 40), fit('', 40)];
  }
  const lo = Math.min(...have);
  const hi = Math.max(...have);
  const pixels = Array.from({ length: 12 }, () => Array(48).fill(0));
  values.forEach((v, h) => {
    if (v === null) return;
    const height = hi === lo ? 6 : 1 + Math.round(((v - lo) / (hi - lo)) * 11);
    for (let k = 0; k < height; k++) pixels[11 - k][h * 2] = 1;
  });
  const lines = bitmapToSextants(pixels);
  const labels = [`max ${degC(hi)}`, '', '', `min ${degC(lo)}`];
  const rows = lines.map((line, i) => '  ' + line + '  ' + fit(labels[i], 12));
  const axis = Array(40).fill(' ');
  const put = (col, text) => [...text].forEach((ch, i) => { axis[col + i] = ch; });
  for (const h of [0, 6, 12, 18]) put(2 + h, String(h).padStart(2, '0'));
  put(25, '23');
  put(29, 'local hour');
  return [...rows, axis.join('')];
}

function readCopy(ep) {
  try {
    const store = globalThis.localStorage;
    if (!store) return null;
    const raw = store.getItem(`ttl.ep.daejeon.${ep.key}`);
    if (!raw) return null;
    const copy = JSON.parse(raw);
    return ep.valid(copy?.data) ? copy.data : null;
  } catch {
    return null;
  }
}

function writeCopy(ep, data, t) {
  try {
    const store = globalThis.localStorage;
    if (store) store.setItem(`ttl.ep.daejeon.${ep.key}`, JSON.stringify({ t, data }));
  } catch { /* storage full or blocked: the live data is still shown */ }
}

async function getJson(ep) {
  const res = await globalThis.fetch(ep.url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${ep.key} HTTP ${res.status}`);
  const { data, bytes } = await readBody(res);
  if (!ep.valid(data)) throw new Error(`${ep.key} has no current data`);
  return { data, bytes };
}

// REQ-203: read a response as text, so the byte length of the body (UTF-8, uncompressed, before parsing)
// can be reported. A response object without text() still parses with json() and reports 0 bytes.
async function readBody(res) {
  if (typeof res.text !== 'function') return { data: await res.json(), bytes: 0 };
  const text = await res.text();
  return { data: JSON.parse(text), bytes: new TextEncoder().encode(text).length };
}
export async function fetch() {
  try {
    const settled = await Promise.allSettled(ENDPOINTS.map(getJson));
    const t = stamp();
    const errors = [];
    let bodyBytes = 0;
    const parts = settled.map((r, i) => {
      const ep = ENDPOINTS[i];
      if (r.status === 'fulfilled') {
        writeCopy(ep, r.value.data, t);
        bodyBytes += r.value.bytes;
        return { data: r.value.data, status: 'LIVE' };
      }
      errors.push(String(r.reason?.message ?? r.reason).split('\n')[0]);
      const copy = readCopy(ep);
      return copy ? { data: copy, status: 'CACHED' } : { data: null, status: 'NO DATA' };
    });
    if (!parts.some((p) => p.status === 'LIVE')) throw new Error(errors.join('; '));

    const [fc, air] = parts;
    const cur = fc.data?.current;
    const day = fc.data?.daily;
    const chart = chartRows(fc.data?.hourly?.temperature_2m);
    const bindings = {
      temp: fitRight(degC(cur?.temperature_2m), 4),
      cond: fit(condition(cur?.weather_code), 28),
      feels: fit(degC(cur?.apparent_temperature), 8),
      hum: fit(pct(cur?.relative_humidity_2m), 6),
      wind: fit(isNum(cur?.wind_speed_10m) ? `${Math.round(cur.wind_speed_10m)} km/h` : '--', 8),
      rain: fit(pct(day?.precipitation_probability_max?.[0]), 6),
      hi: fit(degC(day?.temperature_2m_max?.[0]), 8),
      lo: fit(degC(day?.temperature_2m_min?.[0]), 6),
      rise: fit(clock(day?.sunrise?.[0]), 8),
      set: fit(clock(day?.sunset?.[0]), 6),
      forecastStatus: fit(fc.status, 7),
      airStatus: fit(air.status, 7),
      chart1: chart[0], chart2: chart[1], chart3: chart[2], chart4: chart[3], chart5: chart[4],
      __rows__: JSON.stringify(airRows(air.data?.current)),
    };
    return { bindings, fetchTime: t, sourceUrl: FORECAST_URL, sourceUrls: ENDPOINTS.map((e) => e.url), bodyBytes };
  } catch (err) {
    return {
      bindings: {},
      fetchTime: null,
      sourceUrl: FORECAST_URL,
      error: `Daejeon fetch failed: ${String(err?.message ?? err).split('\n')[0]}`.slice(0, 120),
    };
  }
}
