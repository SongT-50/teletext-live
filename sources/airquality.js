/**
 * sources/airquality.js
 * Open-Meteo Air Quality API adapter: current European AQI, PM2.5 and PM10 in ten world cities.
 *
 * Endpoint (keyless, CORS-enabled):
 *   https://air-quality-api.open-meteo.com/v1/air-quality?latitude=...&longitude=...&current=european_aqi,pm2_5,pm10
 * Response: an array with one object per location, in request order, each with
 *   current: { european_aqi, pm2_5, pm10 }
 *
 * Returns bindings.__rows__ (JSON array of row objects, cells exactly 40 characters).
 * Row layout: 3 spaces, city (12), AQI (3), space, PM2.5 (5), space, PM10 (5), space, band word (9).
 * Colour by European AQI band, always with a word so colour is never the only signal:
 *   0-19 GOOD (green), 20-39 FAIR (yellow), 40-59 MODERATE (yellow),
 *   60-79 POOR (red), 80-99 V.POOR (red), 100+ EXTREME (red).
 */

const CITIES = [
  ['Seoul', 37.57, 126.98],
  ['London', 51.51, -0.13],
  ['New York', 40.71, -74.01],
  ['Tokyo', 35.68, 139.69],
  ['Delhi', 28.61, 77.21],
  ['Sydney', -33.87, 151.21],
  ['Lagos', 6.52, 3.38],
  ['Sao Paulo', -23.55, -46.63],
  ['Cairo', 30.04, 31.24],
  ['Mexico City', 19.43, -99.13],
];

const SOURCE_URL =
  'https://air-quality-api.open-meteo.com/v1/air-quality' +
  `?latitude=${CITIES.map(c => c[1]).join(',')}` +
  `&longitude=${CITIES.map(c => c[2]).join(',')}` +
  '&current=european_aqi,pm2_5,pm10';

/** @returns {{word:string, fg:string}} */
function band(aqi) {
  if (typeof aqi !== 'number' || !Number.isFinite(aqi)) return { word: 'NO DATA', fg: 'white' };
  if (aqi < 20) return { word: 'GOOD', fg: 'green' };
  if (aqi < 40) return { word: 'FAIR', fg: 'yellow' };
  if (aqi < 60) return { word: 'MODERATE', fg: 'yellow' };
  if (aqi < 80) return { word: 'POOR', fg: 'red' };
  if (aqi < 100) return { word: 'V.POOR', fg: 'red' };
  return { word: 'EXTREME', fg: 'red' };
}

const num = (v, digits, width) =>
  (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '--').padStart(width, ' ').slice(-width);

function buildRow(name, cur) {
  const aqi = cur?.european_aqi;
  const b = band(aqi);
  const cells =
    '   ' + name.padEnd(12, ' ').slice(0, 12) +
    num(aqi, 0, 3) + ' ' +
    num(cur?.pm2_5, 1, 5) + ' ' +
    num(cur?.pm10, 1, 5) + ' ' +
    b.word.padEnd(9, ' ').slice(0, 9);
  return { fg: b.fg, bg: 'black', cells: cells.padEnd(40, ' ').slice(0, 40) };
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
    const res = await globalThis.fetch(SOURCE_URL, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { data, bytes } = await readBody(res);
    const list = Array.isArray(data) ? data : [data];
    if (!list.some(d => d && d.current)) throw new Error('no current air quality data');
    const rows = CITIES.map(([name], i) => buildRow(name, list[i]?.current));
    return {
      bindings: { __rows__: JSON.stringify(rows) },
      fetchTime: new Date().toISOString().slice(0, 19) + 'Z',
      sourceUrl: SOURCE_URL,
      bodyBytes: bytes,
    };
  } catch (err) {
    return {
      bindings: {},
      fetchTime: null,
      sourceUrl: SOURCE_URL,
      error: `Air quality fetch failed: ${String(err?.message ?? err).split('\n')[0]}`.slice(0, 120),
    };
  }
}
