/**
 * engine/lost.js
 * "The Lost Broadcast" game state. Pure module: no DOM, no imports. The only
 * timer is the per-source timeout in loadBulletinSources(), and its timer
 * functions are injectable.
 *
 * State machine:  LOCKED -> TUNING -> RESTORING -> RESTORED
 *   LOCKED     fewer than four fragments collected
 *   TUNING     all four collected, waiting for the restore code
 *   RESTORING  correct code entered, restoration sequence playing (memory only)
 *   RESTORED   sequence finished; restoredAt is persisted
 *
 * THE RESTORE CODE LIVES HERE: FRAGMENTS below is the only definition of the
 * four digits. pages/200|300|400|500.json repeat the fragment text so the
 * renderer can draw it, and tools/validate-pages.mjs fails if they disagree.
 */

export const STORAGE_KEY = 'ttl.lost.v1';

export const STATE = Object.freeze({
  LOCKED: 'LOCKED',
  TUNING: 'TUNING',
  RESTORING: 'RESTORING',
  RESTORED: 'RESTORED',
});

/**
 * Fragment definitions. `index` is the position of the digit in the code.
 * `row`/`col` is where the concealed text sits on the page (0-indexed).
 */
export const FRAGMENTS = Object.freeze([
  Object.freeze({ page: 200, index: 1, digit: '1', row: 19, col: 3 }),
  Object.freeze({ page: 300, index: 2, digit: '9', row: 3,  col: 25 }),
  Object.freeze({ page: 400, index: 3, digit: '8', row: 20, col: 3 }),
  Object.freeze({ page: 500, index: 4, digit: '4', row: 7,  col: 3 }),
]);

export const FRAGMENT_COUNT = FRAGMENTS.length;

/** The 4-digit restore code, derived from FRAGMENTS (never typed twice). */
export const CODE = [...FRAGMENTS]
  .sort((a, b) => a.index - b.index)
  .map(f => f.digit)
  .join('');

/** Text drawn (concealed) for a fragment, e.g. "FRAGMENT 2/4: 9". */
export function fragmentText(fragment) {
  return `FRAGMENT ${fragment.index}/${FRAGMENT_COUNT}: ${fragment.digit}`;
}

/** Fragment definition for a page number, or null. */
export function fragmentForPage(page) {
  return FRAGMENTS.find(f => f.page === page) ?? null;
}

// ── Storage ────────────────────────────────────────────────────────────

/**
 * Wrap a Storage-like object so that failures never throw. If the storage is
 * missing, blocked, or throws on write, values live in memory instead.
 * @param {() => Storage|undefined} [provider]
 */
export function createSafeStorage(provider = () => globalThis.localStorage) {
  // Reading and writing are independent: a full or write-protected storage can
  // still hold progress that must be loaded (REQ-096).
  const memory = new Map(); // session writes; `null` marks a removal that could not be stored
  let backing = null;
  let writable = false;
  try {
    const s = provider();
    if (s) {
      backing = s;
      try {
        const probe = '__ttl_probe__';
        s.setItem(probe, '1');
        s.removeItem(probe);
        writable = true;
      } catch (_) {
        writable = false;
      }
    }
  } catch (_) {
    backing = null;
  }

  return {
    get persistent() { return writable; },
    getItem(key) {
      if (memory.has(key)) return memory.get(key);
      if (backing) {
        try {
          const v = backing.getItem(key);
          if (v !== null && v !== undefined) return v;
        } catch (_) { /* unreadable: treat as empty */ }
      }
      return null;
    },
    setItem(key, value) {
      const v = String(value);
      memory.set(key, v);
      if (!backing) return;
      try { backing.setItem(key, v); writable = true; } catch (_) { writable = false; }
    },
    removeItem(key) {
      memory.set(key, null);
      if (!backing) return;
      try { backing.removeItem(key); memory.delete(key); } catch (_) { /* tombstone kept */ }
    },
  };
}

/**
 * Serialise persistent progress to a JSON string.
 * @param {{collected: Iterable<number>, restoredAt: string|null}} data
 */
export function serialise(data) {
  const collected = [...new Set(data.collected)]
    .filter(p => fragmentForPage(p))
    .sort((a, b) => a - b);
  return JSON.stringify({ v: 1, collected, restoredAt: data.restoredAt ?? null });
}

/**
 * Parse a stored string. Anything malformed yields empty progress.
 * @returns {{collected: number[], restoredAt: string|null}}
 */
export function deserialise(raw) {
  const empty = { collected: [], restoredAt: null };
  if (typeof raw !== 'string' || raw === '') return empty;
  let obj;
  try { obj = JSON.parse(raw); } catch (_) { return empty; }
  if (!obj || typeof obj !== 'object' || obj.v !== 1 || !Array.isArray(obj.collected)) return empty;
  const collected = [...new Set(obj.collected)]
    .filter(p => Number.isInteger(p) && fragmentForPage(p))
    .sort((a, b) => a - b);
  let restoredAt = null;
  if (typeof obj.restoredAt === 'string' && !Number.isNaN(Date.parse(obj.restoredAt))
      && collected.length === FRAGMENT_COUNT) {
    restoredAt = obj.restoredAt;
  }
  return { collected, restoredAt };
}

// ── Game ───────────────────────────────────────────────────────────────

/**
 * @param {{ storage?: {getItem, setItem, removeItem}, now?: () => Date }} [opts]
 */
export function createLostGame({ storage = createSafeStorage(), now = () => new Date() } = {}) {
  const loaded = deserialise(storage.getItem(STORAGE_KEY));
  const collected = new Set(loaded.collected);
  let restoredAt = loaded.restoredAt;
  let restoring = false;

  function persist() {
    storage.setItem(STORAGE_KEY, serialise({ collected, restoredAt }));
  }

  function getState() {
    if (restoredAt) return STATE.RESTORED;
    if (restoring) return STATE.RESTORING;
    return collected.size >= FRAGMENT_COUNT ? STATE.TUNING : STATE.LOCKED;
  }

  return {
    getState,

    /**
     * Record the fragment of `page` as collected. Only counts while REVEAL is
     * active and the game has not been solved.
     * @returns {boolean} true if this call newly collected a fragment
     */
    collect(page, revealActive) {
      if (revealActive !== true) return false;
      if (!fragmentForPage(page)) return false;
      const s = getState();
      if (s === STATE.RESTORING || s === STATE.RESTORED) return false;
      if (collected.has(page)) return false;
      collected.add(page);
      persist();
      return true;
    },

    /** @returns {{count:number,total:number,collected:number[],missing:number[]}} */
    progress() {
      const got = FRAGMENTS.map(f => f.page).filter(p => collected.has(p));
      return {
        count: got.length,
        total: FRAGMENT_COUNT,
        collected: got,
        missing: FRAGMENTS.map(f => f.page).filter(p => !collected.has(p)),
      };
    },

    /**
     * Check a typed code. Only meaningful in TUNING.
     * @returns {{ok:boolean, reason?:'not-tuning'|'invalid'|'wrong'}}
     */
    submitCode(code) {
      if (getState() !== STATE.TUNING) return { ok: false, reason: 'not-tuning' };
      const s = String(code ?? '');
      if (!/^\d{4}$/.test(s)) return { ok: false, reason: 'invalid' };
      if (s !== CODE) return { ok: false, reason: 'wrong' };
      restoring = true;
      return { ok: true };
    },

    /** Complete the restoration sequence and persist the timestamp. */
    finishRestore() {
      if (getState() === STATE.RESTORING) {
        restoredAt = now().toISOString();
        restoring = false;
        persist();
      }
      return restoredAt;
    },

    getRestoredAt() { return restoredAt; },

    /** Clear all progress (page 778). */
    reset() {
      collected.clear();
      restoredAt = null;
      restoring = false;
      storage.removeItem(STORAGE_KEY);
    },
  };
}

// ── Static noise ───────────────────────────────────────────────────────

/** Teletext-style mosaic characters (all BMP, U+2580..U+259F). */
export const NOISE_BLOCKS = Object.freeze([
  '\u2598', '\u259D', '\u2580', '\u2596', '\u258C', '\u259E', '\u259B', '\u2597',
  '\u259A', '\u2590', '\u259C', '\u2584', '\u2599', '\u259F', '\u2588',
]);

/** Dim palette only, so full-screen noise stays low contrast. */
export const NOISE_COLOURS = Object.freeze(['blue', 'blue', 'cyan']);

function pick(list, r) {
  return list[Math.min(list.length - 1, Math.max(0, Math.floor(r * list.length)))];
}

/**
 * One row of static as a string of exactly `width` characters.
 * @param {() => number} rng      returns [0,1)
 * @param {number} density        0 = blank, 1 = full
 */
export function staticRowText(rng = Math.random, density = 1, width = 40) {
  let out = '';
  for (let i = 0; i < width; i++) {
    out += rng() < density ? pick(NOISE_BLOCKS, rng()) : ' ';
  }
  return out;
}

/** One row of static as 40 cell objects (always exactly `width` cells). */
export function staticRowCells(rng = Math.random, density = 1, width = 40) {
  return [...staticRowText(rng, density, width)].map(ch => ({
    ch,
    fg: ch === ' ' ? 'blue' : pick(NOISE_COLOURS, rng()),
    bg: 'black',
  }));
}

/**
 * A frame of the restoration sequence: rows above the sweep line are clean,
 * rows below it are static whose density falls as the sequence progresses.
 * @param {number} frame   0..totalFrames
 * @param {number} totalFrames
 * @param {number} rows    number of rows in the frame (22)
 * @returns {string[]} `rows` strings of 40 chars; '' sweeps are blank rows
 */
export function restoreFrameRows(frame, totalFrames, rows = 22, rng = Math.random) {
  const p = Math.min(1, Math.max(0, frame / totalFrames));
  const cleared = Math.floor(p * rows);
  const density = Math.max(0, 1 - p);
  const out = [];
  for (let r = 0; r < rows; r++) {
    out.push(r < cleared ? ' '.repeat(40) : staticRowText(rng, density));
  }
  return out;
}

// ── Last bulletin ──────────────────────────────────────────────────────

export const BULLETIN_SOURCES = Object.freeze(['weather', 'earthquakes', 'currency', 'iss']);

export const BULLETIN_TIMEOUT_MS = 6000;

/**
 * Load all bulletin sources independently. Each source has its own timeout; a
 * failing or stalled source falls back to the cache, then to null.
 * @param {{ fetchSource: (name:string)=>Promise<Object>,
 *           readCache?: (name:string)=>({payload:Object,timestamp:string}|null),
 *           writeCache?: (name:string, payload:Object)=>void,
 *           timeoutMs?: number,
 *           setTimer?: (fn:Function, ms:number)=>*,
 *           clearTimer?: (id:*)=>void,
 *           onSource?: (name:string, result:Object|null)=>void }} deps
 *        `onSource` is called as each source settles, so callers can draw lines
 *        one by one. The timer functions are injectable so the caller can make
 *        them page-scoped.
 * @returns {Promise<Record<string, Object|null>>}
 */
export async function loadBulletinSources({
  fetchSource, readCache = () => null, writeCache = () => {},
  timeoutMs = BULLETIN_TIMEOUT_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = id => clearTimeout(id),
  onSource = () => {},
}) {
  const withTimeout = promise => new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimer(() => {
      if (settled) return;
      settled = true;
      reject(new Error('timeout'));
    }, timeoutMs);
    Promise.resolve(promise).then(
      v => { if (!settled) { settled = true; clearTimer(timer); resolve(v); } },
      e => { if (!settled) { settled = true; clearTimer(timer); reject(e); } },
    );
  });

  const loadOne = async name => {
    let result = null;
    try {
      const res = await withTimeout(fetchSource(name));
      if (res && !res.error && res.bindings) {
        try { writeCache(name, res); } catch (_) { /* cache is best effort */ }
        result = res;
      }
    } catch (_) { /* timeout or failure: fall through to cache */ }
    if (!result) {
      let cached = null;
      try { cached = readCache(name); } catch (_) { cached = null; }
      if (cached && cached.payload && cached.payload.bindings) {
        result = { ...cached.payload, fetchTime: cached.timestamp, _cached: true };
      }
    }
    try { onSource(name, result); } catch (_) { /* a drawing error must not break loading */ }
    return [name, result];
  };

  return Object.fromEntries(await Promise.all(BULLETIN_SOURCES.map(loadOne)));
}

function clip(text, width = 40) {
  return String(text).slice(0, width);
}

function weatherLine(res) {
  const b = res?.bindings;
  if (!b) return null;
  const temps = [];
  for (const [key, value] of Object.entries(b)) {
    const m = key.match(/^(.+)_temp$/);
    if (!m) continue;
    const n = parseInt(String(value).trim(), 10);
    if (Number.isFinite(n)) temps.push({ city: m[1], n });
  }
  if (temps.length === 0) return null;
  const warm = temps.reduce((a, c) => (c.n > a.n ? c : a));
  const cold = temps.reduce((a, c) => (c.n < a.n ? c : a));
  return `Warm ${warm.city} ${warm.n}C  Cold ${cold.city} ${cold.n}C`;
}

function quakeLine(res) {
  const raw = res?.bindings?.__rows__;
  if (raw === undefined) return null;
  let rows;
  try { rows = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) { return null; }
  if (!Array.isArray(rows)) return null;
  let best = null;
  for (const row of rows) {
    const m = String(row?.cells ?? '').match(/^M(\d+(?:\.\d)?)\s+\S+km\s+(.*?)\s*$/);
    if (!m) continue;
    const mag = parseFloat(m[1]);
    if (!best || mag > best.mag) best = { mag, place: m[2] };
  }
  if (!best) {
    return rows.some(r => /^No events/.test(String(r?.cells ?? ''))) ? 'No quakes M4.5+ in 24 h' : null;
  }
  return `M${best.mag.toFixed(1)} ${best.place}`;
}

function currencyLine(res) {
  const b = res?.bindings;
  const eur = b?.EUR_USD?.trim?.();
  const krw = b?.KRW_USD?.trim?.();
  if (!eur || !krw || eur.includes('?') || krw.includes('?')) return null;
  return `1 USD = ${eur} EUR  ${krw} KRW`;
}

function issLine(res) {
  const b = res?.bindings;
  const lat = b?.lat?.trim?.();
  const lon = b?.lon?.trim?.();
  if (!lat || !lon) return null;
  return `Lat ${lat}  Lon ${lon}`;
}

/**
 * Compose the four summary lines. Each failing source yields its own
 * fallback text and never affects the other lines. Sources listed in
 * `pending` have not answered yet: they show "..." and do not count as failed.
 * @param {Record<string, Object|null>} results
 * @param {string[]} [pending]
 * @returns {{ weather:string, earthquakes:string, currency:string, iss:string,
 *             fetchTime:string|null, failed:string[] }}
 */
export function composeBulletin(results = {}, pending = []) {
  const make = (name, fn, fallback) => {
    if (pending.includes(name)) return '...';
    let line = null;
    try { line = fn(results[name]); } catch (_) { line = null; }
    return line ? clip(line, 38) : fallback;
  };
  const lines = {
    weather:     make('weather', weatherLine, 'Weather: no signal'),
    earthquakes: make('earthquakes', quakeLine, 'Earthquakes: no signal'),
    currency:    make('currency', currencyLine, 'Currency: no signal'),
    iss:         make('iss', issLine, 'ISS: no signal'),
  };
  const fallbacks = {
    weather: 'Weather: no signal', earthquakes: 'Earthquakes: no signal',
    currency: 'Currency: no signal', iss: 'ISS: no signal',
  };
  const failed = BULLETIN_SOURCES.filter(n => !pending.includes(n) && lines[n] === fallbacks[n]);
  const times = BULLETIN_SOURCES
    .map(n => results[n]?.fetchTime)
    .filter(t => typeof t === 'string')
    .sort();
  return { ...lines, fetchTime: times.length ? times[times.length - 1] : null, failed };
}
