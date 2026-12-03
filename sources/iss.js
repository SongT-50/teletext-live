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
 *   __mapRows__ — JSON array of 12 row objects (40 cells each): a sextant
 *                 world map, the ISS cell a flashing white-on-red block
 *   mapRow0..mapRow11 — plain 40-character form of each map row for
 *                      {{mapRowN}} template fallback ('*' marks the ISS)
 */

const SOURCE_URL = 'https://api.wheretheiss.at/v1/satellites/25544';

// ── World map (80 x 36 pixels -> 12 rows x 40 sextant cells) ──────────
//
// Teletext draws pictures with 2 x 3 "sextant" mosaic cells, so 40 cells x 12
// rows give an 80 x 36 pixel map (REQ-135).
//
//   pixel  = 4.5 deg of longitude x 5 deg of latitude
//   cell   = 9 deg x 15 deg
//   col    = clamp(floor((lon + 180) / 9),  0, 39)
//   row    = clamp(floor((90 - lat) / 15),  0, 11)
//
// LAND_BITMAP was rasterised once from Natural Earth 1:110m land
// (ne_110m_land, public domain, naturalearthdata.com): a 5 x 5 sample grid in
// each pixel, '#' where at least 30 % of the samples are land.
//
// The sextant encoding below follows engine/mosaic.js (bit k-1 = cell k, row
// by row from the top left). It is repeated here because sources/ must not
// import from engine/; test/authentic-display.test.js checks they agree.

export const LAND_BITMAP = Object.freeze([
  '................................................................................',
  '.....................###############............................................',
  '...............#.######.############.......#.................####...............',
  '............############...########.................#..##############.###.......',
  '##.###################.###..######.........#####################################',
  '...#################.#.##....##..........#######################################',
  '....##...###########...###.............#.###.##########################....#....',
  '...........#################..........##.###############################...#....',
  '............##############.#...........################################.........',
  '............#############.............################################.#........',
  '.............##########...............####....#####################.#.##........',
  '..............########................########.####################..#..........',
  '...............####..#...............##############################.............',
  '................###.................#################..###########..............',
  '.................####...............#################...###..###................',
  '....................##..............###############......#....##................',
  '......................#####..........##############......#....#....#............',
  '......................#######.............########............#.###.............',
  '......................#########...........#######.............#####...##........',
  '......................##########...........######......................##.......',
  '.......................#########...........######....................#.#........',
  '........................#######...........#######.#................######.......',
  '........................#######............#####..#..............#########......',
  '........................#####..............####..................#########......',
  '........................#####...............###..................#########......',
  '.......................####............................................##.......',
  '.......................###....................................................#.',
  '.......................##.......................................................',
  '.......................##.......................................................',
  '................................................................................',
  '................................................................................',
  '.........................#.......................######...###############.......',
  '...................##.#####..........#########################################..',
  '.....###################.....#...############################################...',
  '......########################################################################..',
  '################################################################################',
]);

export const MAP_ROWS = 12;
export const MAP_COLS = 40;

/** 6-bit sextant pattern -> character (see engine/mosaic.js). */
function sextant(n) {
  if (n === 0) return ' ';
  if (n === 21) return '\u258C';
  if (n === 42) return '\u2590';
  if (n === 63) return '\u2588';
  return String.fromCodePoint(0x1FB00 + (n - 1) - (n > 21 ? 1 : 0) - (n > 42 ? 1 : 0));
}

/** 12 strings of 40 sextant characters, built once. */
const MAP_CELLS = Array.from({ length: MAP_ROWS }, (_, row) => {
  const cells = [];
  for (let col = 0; col < MAP_COLS; col++) {
    let n = 0;
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (LAND_BITMAP[row * 3 + dy][col * 2 + dx] === '#') n |= 1 << (dy * 2 + dx);
      }
    }
    cells.push(sextant(n));
  }
  return cells;
});

/**
 * Map a latitude/longitude to grid coordinates.
 * @param {number} lat  -90..90
 * @param {number} lon  -180..180
 * @returns {{ row: number, col: number }}
 */
export function latLonToCell(lat, lon) {
  const row = Math.min(MAP_ROWS - 1, Math.max(0, Math.floor((90 - lat) / 15)));
  const col = Math.min(MAP_COLS - 1, Math.max(0, Math.floor((lon + 180) / 9)));
  return { row, col };
}

/**
 * Rich map rows: green land on a blue sea, the ISS cell a flashing white full
 * block on red. Every row is exactly 40 cell objects.
 */
function buildMapRows(lat, lon) {
  const { row: issRow, col: issCol } = latLonToCell(lat, lon);
  return MAP_CELLS.map((chars, r) => ({
    fg: 'green',
    bg: 'blue',
    cells: chars.map((ch, c) => (r === issRow && c === issCol
      ? { ch: '\u2588', fg: 'white', bg: 'red', flash: true }
      : { ch, fg: 'green', bg: 'blue' })),
  }));
}

/** Plain 40-character strings for {{mapRowN}} template slots ('*' = ISS). */
function buildMapStrings(lat, lon) {
  const { row: issRow, col: issCol } = latLonToCell(lat, lon);
  return MAP_CELLS.map((chars, r) =>
    chars.map((ch, c) => (r === issRow && c === issCol ? '*' : ch)).join(''));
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
      error: `ISS fetch failed: ${err.message}`,
    };
  }

  const lat = typeof data.latitude  === 'number' ? data.latitude  : 0;
  const lon = typeof data.longitude === 'number' ? data.longitude : 0;
  const alt = typeof data.altitude  === 'number' ? data.altitude  : 0;
  const vel = typeof data.velocity  === 'number' ? data.velocity  : 0;

  const mapRows = buildMapRows(lat, lon);
  const mapBindings = {};
  buildMapStrings(lat, lon).forEach((s, i) => { mapBindings[`mapRow${i}`] = s; });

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
    bodyBytes,
  };
}
