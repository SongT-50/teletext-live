/**
 * sources/earthquakes.js
 * USGS GeoJSON feed adapter — M 4.5+ in the past day.
 *
 * API endpoint: https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson
 * Keyless, CORS-enabled. Confirmed working 2026-12.
 *
 * Response: GeoJSON FeatureCollection
 *   feature.properties: { mag, place, time }
 *   feature.geometry.coordinates: [lon, lat, depth]
 *
 * Returns:
 *   bindings.__rows__  — JSON array of row objects, each cells ≤ 40 chars
 *   bindings.fetchTime — ISO timestamp
 *   bindings.count     — number of events found
 *
 * Row colours:
 *   mag >= 6.0 → red
 *   mag >= 5.0 → yellow
 *   otherwise  → cyan
 */

const SOURCE_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson';

/**
 * Truncate a location string to fit within the available columns.
 * Format per row: "M5.6 123km Location here"  padded to exactly 40 chars.
 * prefix: "M{mag} {depth,3}km " = typically 10–11 chars; remaining for place.
 */
function formatRow(feature) {
  const props = feature.properties ?? {};
  const coords = feature.geometry?.coordinates ?? [];
  const mag     = typeof props.mag === 'number' ? props.mag.toFixed(1) : '?';
  const depth   = coords[2] != null ? Math.round(coords[2]) : '?';
  const place   = (props.place ?? 'Unknown location').replace(/,/g, '').trim();

  // "M5.6 123km " = 10–11 chars; remaining = 29–30 for place
  const prefix = `M${mag} ${String(depth).padStart(3, ' ')}km `;
  const available = 40 - prefix.length;
  const placeStr = place.length > available
    ? place.slice(0, available - 1) + '\u2026' // …
    : place;

  return (prefix + placeStr).padEnd(40, ' ').slice(0, 40);
}

/**
 * Assign a foreground colour based on magnitude.
 * @param {number|null} mag
 * @returns {'red'|'yellow'|'cyan'}
 */
function magColour(mag) {
  if (typeof mag !== 'number') return 'cyan';
  if (mag >= 6.0) return 'red';
  if (mag >= 5.0) return 'yellow';
  return 'cyan';
}

// REQ-203: read a response as text, so the byte length of the body (UTF-8, uncompressed, before parsing)
// can be reported. A response object without text() still parses with json() and reports 0 bytes.
async function readBody(res) {
  if (typeof res.text !== 'function') return { data: await res.json(), bytes: 0 };
  const text = await res.text();
  return { data: JSON.parse(text), bytes: new TextEncoder().encode(text).length };
}
export async function fetch() {
  let data;
  let bodyBytes = 0;
  try {
    const res = await globalThis.fetch(SOURCE_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    ({ data, bytes: bodyBytes } = await readBody(res));
  } catch (err) {
    return {
      bindings: {},
      fetchTime: null,
      sourceUrl: SOURCE_URL,
      error: `Earthquake fetch failed: ${err.message}`,
    };
  }

  const features = data?.features ?? [];
  const fetchTime = new Date().toISOString().slice(0, 19) + 'Z';

  if (features.length === 0) {
    // No events — return a single informational row
    const rows = [
      { fg: 'yellow', bg: 'black', cells: 'No events M4.5+ in last 24 hours    '.slice(0, 40) },
    ];
    return {
      bindings: {
        __rows__: JSON.stringify(rows),
        count: '0',
      },
      fetchTime,
      sourceUrl: SOURCE_URL,
      bodyBytes,
    };
  }

  // Sort by time descending (most recent first)
  const sorted = [...features].sort(
    (a, b) => (b.properties?.time ?? 0) - (a.properties?.time ?? 0)
  );

  const rows = sorted.map(f => ({
    fg: magColour(f.properties?.mag),
    bg: 'black',
    cells: formatRow(f),
  }));

  return {
    bindings: {
      __rows__: JSON.stringify(rows),
      count: String(sorted.length),
    },
    fetchTime,
    sourceUrl: SOURCE_URL,
    bodyBytes,
  };
}
