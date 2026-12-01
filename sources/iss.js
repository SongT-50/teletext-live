/**
 * sources/iss.js
 * Where The ISS At adapter.
 *
 * Endpoint: https://api.wheretheiss.at/v1/satellites/25544
 * Keyless, CORS-enabled. Confirmed working 2026-12.
 *
 * Response: { latitude, longitude, altitude, velocity, ... }
 *
 * Returns bindings:
 *   lat        — e.g. " 18.49°N" (9 chars)
 *   lon        — e.g. "112.32°E" (9 chars)
 *   alt        — e.g. "415.3 km" (8 chars)
 *   vel        — e.g. "27598 km/h" (10 chars)
 *   __mapRows__ — JSON array of 10 row objects forming a block-graphics world map
 *                 with the ISS position plotted as a flashing white-on-red cell
 *   mapRow0..mapRow9 — plain string form of each map row (40 chars) for
 *                      {{mapRowN}} template fallback
 */

const SOURCE_URL = 'https://api.wheretheiss.at/v1/satellites/25544';

// ── World map (10 rows × 40 cols) ─────────────────────────────────────
//
// Grid resolution:
//   10 rows  → each row covers 180° / 10 = 18° of latitude
//   Row 0: 90°N–72°N  Row 1: 72°N–54°N  Row 2: 54°N–36°N
//   Row 3: 36°N–18°N  Row 4: 18°N–0°    Row 5: 0°–18°S
//   Row 6: 18°S–36°S  Row 7: 36°S–54°S  Row 8: 54°S–72°S
//   Row 9: 72°S–90°S
//
//   40 cols → each col covers 360° / 40 = 9° of longitude
//   Col 0: 180°W–171°W  …  Col 20: 0°–9°E  …  Col 39: 171°E–180°E
//
// Coordinate mapping:
//   col = clamp(floor((lon + 180) / 9), 0, 39)
//   row = clamp(floor((90 - lat) / 18), 0, 9)
//
// Key landmark cols:
//   lon -180 → col 0   lon -90 → col 10   lon 0 → col 20
//   lon  90  → col 30  lon 180 → col 39(clamp)
//
// Land marked with '█' (U+2588). Ocean is space.
// Drawn for maximum recognisability at this resolution.
//
// Continent approximate col ranges (lon → col):
//   Alaska/W Canada     cols  0- 3   (lon -180 to -153)
//   Canada/USA/Mexico   cols  3-12   (lon -153 to  -72)
//   Caribbean/C.America cols  8-11   (lon -108 to  -72)
//   S. America          cols 10-16   (lon  -90 to  -34)
//   W. Europe / N.Afr.  cols 18-22   (lon  -18 to   18)
//   E. Europe / Arabia  cols 22-25   (lon   18 to   45)
//   Africa              cols 19-27   (lon  -18 to   63)
//   Central Asia        cols 24-30   (lon   36 to   90)
//   S. Asia / India     cols 26-29   (lon   54 to   81)
//   SE Asia             cols 28-32   (lon   72 to  108)
//   China/E. Asia       cols 29-35   (lon   81 to  135)
//   Japan               cols 34-35   (lon  126 to  135)
//   Australia           cols 31-36   (lon   99 to  144)
//   New Zealand         cols 36-37   (lon  144 to  153)
//   Siberia/Russia      cols 22-39   (lon   18 to  180) (rows 0-2)

const BASE_MAP = [
  //          1111111111222222222233333333334
  //0123456789012345678901234567890123456789
  '███        ████████         █████████  ',  // R0 90-72°N: Greenland, N.Can, N.Rus, N.Sib
  '████    ████████████ ████ █████████████',  // R1 72-54°N: Canada, NW Europe, Russia
  ' ████ ██ ██████ ████████████████  █████',  // R2 54-36°N: USA, Europe, C.Asia, China, Jpn
  '  ████  ███  ██  ████████████████  ███ ',  // R3 36-18°N: Mexico, N.Africa, Arabia, India
  '   ██   ██   █   ████  ████  ████  █   ',  // R4 18-0°N:  C.Am, W.Africa, E.Africa, SEA
  '    ██  █        ██     ████  ████     ',  // R5 0-18°S:  Amazonia, C.Africa, Madag, SEA
  '    ███           ██     ██   ██       ',  // R6 18-36°S: S.Brazil, S.Africa, W.Aus
  '     ██           ███         ████     ',  // R7 36-54°S: Patagonia, S.Afr.tip, S.Aus
  '      █            █                  ',  // R8 54-72°S: S.Patagonia, Falklands fringe
  '        █████████████████████          ',  // R9 72-90°S: Antarctica
];

// Verify at definition time that every row is exactly 40 chars.
// If not, pad/truncate silently so the map never breaks the grid invariant.
const SAFE_MAP = BASE_MAP.map(line => line.padEnd(40, ' ').slice(0, 40));

/**
 * Map a latitude/longitude to grid coordinates.
 * @param {number} lat  -90..90
 * @param {number} lon  -180..180
 * @returns {{ row: number, col: number }}
 */
export function latLonToCell(lat, lon) {
  const row = Math.min(9, Math.max(0, Math.floor((90 - lat) / 18)));
  const col = Math.min(39, Math.max(0, Math.floor((lon + 180) / 9)));
  return { row, col };
}

/**
 * Plot the ISS on a copy of the base map.
 * Returns 10 objects: { cells, hasISS, issCol }
 * The ISS cell on the ISS row is '●' (placeholder); cells is a string.
 */
function plotISS(lat, lon) {
  const { row: issRow, col: issCol } = latLonToCell(lat, lon);

  return SAFE_MAP.map((line, r) => {
    if (r !== issRow) {
      return { cells: line, hasISS: false, issCol: -1 };
    }
    const arr = line.split('');
    arr[issCol] = '\u25CF'; // marker placeholder
    return { cells: arr.join(''), hasISS: true, issCol };
  });
}

/**
 * Format latitude for display: "  51.50°N" (9 chars)
 */
function formatLat(lat) {
  const dir = lat >= 0 ? 'N' : 'S';
  return `${Math.abs(lat).toFixed(2).padStart(6, ' ')}°${dir}`;
}

/**
 * Format longitude for display: " 126.98°E" (9 chars)
 */
function formatLon(lon) {
  const dir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lon).toFixed(2).padStart(6, ' ')}°${dir}`;
}

export async function fetch() {
  let data;
  try {
    const res = await globalThis.fetch(SOURCE_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (err) {
    return {
      bindings: {},
      fetchTime: null,
      sourceUrl: SOURCE_URL,
      error: `ISS fetch failed: ${err.message}`,
    };
  }

  const lat = typeof data.latitude  === 'number' ? data.latitude  : 0;
  const lon = typeof data.longitude === 'number' ? data.longitude : 0;
  const alt = typeof data.altitude  === 'number' ? data.altitude  : 0;
  const vel = typeof data.velocity  === 'number' ? data.velocity  : 0;

  const mapEntries = plotISS(lat, lon);

  // Build row objects: green land on black, ISS marker = flashing white on red.
  const mapRows = mapEntries.map(entry => {
    const lineStr = entry.cells.padEnd(40, ' ').slice(0, 40);
    if (!entry.hasISS) {
      return {
        fg: 'green',
        bg: 'black',
        cells: lineStr,
      };
    }
    // Build a mixed-colour cell array for the ISS row.
    // ISS cell: flashing white block on red so it always stands out.
    const chars = lineStr.split('');
    const cells = chars.map((ch, c) => {
      if (c === entry.issCol) {
        return { ch: '\u2588', fg: 'white', bg: 'red', flash: true };
      }
      return { ch: ch === '\u25CF' ? ' ' : ch, fg: 'green', bg: 'black' };
    });
    return { fg: 'green', bg: 'black', cells };
  });

  // Plain string bindings for {{mapRowN}} template slots (no flash).
  // The ISS position is shown as '*' in the plain form.
  const mapBindings = {};
  mapEntries.forEach((entry, i) => {
    const plain = entry.cells
      .replace('\u25CF', '*')
      .padEnd(40, ' ')
      .slice(0, 40);
    mapBindings[`mapRow${i}`] = plain;
  });

  const fetchTime = new Date().toISOString().slice(0, 19) + 'Z';

  return {
    bindings: {
      lat:     formatLat(lat),
      lon:     formatLon(lon),
      alt:     `${alt.toFixed(1)} km`.padStart(10, ' '),
      vel:     `${Math.round(vel)} km/h`.padStart(11, ' '),
      __mapRows__: JSON.stringify(mapRows),
      ...mapBindings,
    },
    fetchTime,
    sourceUrl: SOURCE_URL,
  };
}
