/**
 * sources/weather.js
 * Open-Meteo adapter for ~10 world cities.
 *
 * API endpoint: https://api.open-meteo.com/v1/forecast
 * Keyless, CORS-enabled. Confirmed working 2026-12-01.
 *
 * Response (batch, one object per city in an array):
 *   { latitude, longitude, current_units, current: { temperature_2m, weathercode } }
 *
 * Returns bindings:
 *   CITY_temp      e.g. "  8°C"  (right-aligned, 4 chars)
 *   CITY_condition e.g. "Clear sky          " (20 chars padded)
 */

const CITIES = [
  { name: 'Seoul',     lat: 37.5665,  lon: 126.9780 },
  { name: 'London',    lat: 51.5074,  lon:  -0.1278 },
  { name: 'New York',  lat: 40.7128,  lon: -74.0060 },
  { name: 'Tokyo',     lat: 35.6762,  lon: 139.6503 },
  { name: 'Sydney',    lat: -33.8688, lon: 151.2093 },
  { name: 'Lagos',     lat:  6.5244,  lon:   3.3792 },
  { name: 'Sao Paulo', lat: -23.5505, lon: -46.6333 },
  { name: 'Mumbai',    lat: 19.0760,  lon:  72.8777 },
  { name: 'Cairo',     lat: 30.0444,  lon:  31.2357 },
  { name: 'Toronto',   lat: 43.6532,  lon: -79.3832 },
];

/** WMO weather interpretation codes → short label */
const WMO_LABELS = {
  0:  'Clear sky',
  1:  'Mainly clear',
  2:  'Partly cloudy',
  3:  'Overcast',
  45: 'Foggy',
  48: 'Icy fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Heavy showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'T-storm w/ hail',
  99: 'T-storm heavy hail',
};

const SOURCE_URL = 'https://api.open-meteo.com/v1/forecast';

// REQ-203: read a response as text, so the byte length of the body (UTF-8, uncompressed, before parsing)
// can be reported. A response object without text() still parses with json() and reports 0 bytes.
async function readBody(res) {
  if (typeof res.text !== 'function') return { data: await res.json(), bytes: 0 };
  const text = await res.text();
  return { data: JSON.parse(text), bytes: new TextEncoder().encode(text).length };
}
export async function fetch() {
  const lats = CITIES.map(c => c.lat).join(',');
  const lons = CITIES.map(c => c.lon).join(',');
  const url = `${SOURCE_URL}?latitude=${lats}&longitude=${lons}&current=temperature_2m,weathercode&timezone=auto`;

  let data;
  let bodyBytes = 0;
  try {
    const res = await globalThis.fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    ({ data, bytes: bodyBytes } = await readBody(res));
  } catch (err) {
    return {
      bindings: {},
      fetchTime: null,
      sourceUrl: SOURCE_URL,
      error: `Weather fetch failed: ${err.message}`,
    };
  }

  // API returns an array when multiple locations are requested
  const items = Array.isArray(data) ? data : [data];

  const bindings = {};
  CITIES.forEach((city, i) => {
    const item = items[i];
    if (!item || !item.current) {
      bindings[`${city.name}_temp`]      = '  ?°C';
      bindings[`${city.name}_condition`] = 'Unknown             ';
      return;
    }
    const tempC = Math.round(item.current.temperature_2m);
    const code  = item.current.weathercode;
    const label = WMO_LABELS[code] ?? `Code ${code}`;

    // temp: right-aligned 4 chars + "°C"  → 6 chars total
    const tempStr = `${String(tempC).padStart(3, ' ')}°C`;
    // condition: left-aligned, 18 chars
    const condStr = label.padEnd(18, ' ').slice(0, 18);

    bindings[`${city.name}_temp`]      = tempStr;
    bindings[`${city.name}_condition`] = condStr;
  });

  const fetchTime = new Date().toISOString().slice(0, 19) + 'Z';

  return { bindings, fetchTime, sourceUrl: SOURCE_URL, bodyBytes };
}
