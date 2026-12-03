/**
 * engine/kiosk-log.js
 * Kiosk run log (REQ-168 to REQ-171): counters kept in one localStorage key so
 * a trial on a real screen can be reported with measured numbers.
 *
 * Pure: no imports, no DOM, no global timers. The clock and the storage are
 * injected. Every mutator loads the stored state, changes it and saves it, so
 * a second tab adds up instead of overwriting. lastBeat, lastVisible and
 * lastPage live in memory only (a reload loses at most one beat).
 */

export const KIOSK_LOG_KEY = 'ttl.kiosklog.v1';
export const BEAT_MS = 5000;
/** A gap longer than three beats means sleep, a closed lid or a frozen tab. */
export const MAX_GAP_FACTOR = 3;

const FONT_EXT = /\.(woff2?|otf|ttf)$/;
const SCRIPT_EXT = /\.(m?js)$/;

function count(v) {
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

function emptyState(startedAt) {
  return {
    startedAt,
    visibleMs: 0,
    gapsIgnored: 0,
    turns: 0,
    fetches: {},
    lastFailure: null,
    bytes: { page: 0, script: 0, font: 0, api: 0 },
    /** Sum of the JSON body sizes the adapters measured in script (REQ-203), uncompressed. */
    apiBodies: 0,
    unmeasured: 0,
    reloads: 0,
    pauses: 0,
  };
}

/** Coerce stored JSON into a state object, or null when it is not one. */
export function normaliseState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.startedAt !== 'string' || Number.isNaN(Date.parse(raw.startedAt))) return null;
  const s = emptyState(raw.startedAt);
  s.visibleMs = count(raw.visibleMs);
  s.gapsIgnored = count(raw.gapsIgnored);
  s.turns = count(raw.turns);
  s.unmeasured = count(raw.unmeasured);
  s.apiBodies = count(raw.apiBodies);
  s.reloads = count(raw.reloads);
  s.pauses = count(raw.pauses);
  if (raw.fetches && typeof raw.fetches === 'object' && !Array.isArray(raw.fetches)) {
    for (const [name, v] of Object.entries(raw.fetches)) {
      if (v && typeof v === 'object') s.fetches[String(name).slice(0, 24)] = { attempts: count(v.attempts), failures: count(v.failures) };
    }
  }
  const lf = raw.lastFailure;
  if (lf && typeof lf === 'object' && typeof lf.at === 'string') {
    s.lastFailure = { at: lf.at, source: String(lf.source ?? '').slice(0, 24), reason: String(lf.reason ?? '').slice(0, 60) };
  }
  if (raw.bytes && typeof raw.bytes === 'object') {
    for (const k of Object.keys(s.bytes)) s.bytes[k] = count(raw.bytes[k]);
  }
  return s;
}

function originOf(url, base) {
  try { return new URL(url, base).origin; } catch (_) { return null; }
}

function pathOf(url, base) {
  try { return new URL(url, base).pathname.toLowerCase(); } catch (_) { return String(url ?? '').toLowerCase(); }
}

/**
 * Classify a resource timing entry.
 * @returns {{ kind: 'bytes', cls: string, bytes: number } | { kind: 'unmeasured' }}
 */
export function classifyResource(entry, ownOrigin) {
  const transfer = count(entry?.transferSize);
  if (entry?.entryType === 'navigation') return { kind: 'bytes', cls: 'page', bytes: transfer };
  const foreign = originOf(entry?.name, ownOrigin) !== ownOrigin;
  const withheld = foreign && transfer === 0 && count(entry?.encodedBodySize) === 0 && count(entry?.decodedBodySize) === 0;
  if (withheld) return { kind: 'unmeasured' };
  const path = pathOf(entry?.name, ownOrigin);
  let cls = 'page';
  if (FONT_EXT.test(path)) cls = 'font';
  else if (SCRIPT_EXT.test(path)) cls = 'script';
  else if (foreign) cls = 'api';
  return { kind: 'bytes', cls, bytes: transfer };
}

/**
 * @param {Object} deps
 * @param {{getItem:Function,setItem:Function,removeItem:Function}} deps.storage
 * @param {() => number} deps.now  milliseconds since the epoch
 * @param {string} [deps.key]
 * @param {number} [deps.beatMs]
 */
export function createKioskLog({ storage, now, key = KIOSK_LOG_KEY, beatMs = BEAT_MS }) {
  const maxGap = beatMs * MAX_GAP_FACTOR;
  let lastBeat = null;
  let lastVisible = false;
  let lastPage = null;

  const iso = () => new Date(now()).toISOString().slice(0, 19) + 'Z';

  function read() {
    try {
      const raw = storage?.getItem(key);
      return raw ? normaliseState(JSON.parse(raw)) : null;
    } catch (_) {
      return null;
    }
  }

  function save(state) {
    try { storage?.setItem(key, JSON.stringify(state)); } catch (_) { /* quota or disabled: keep running */ }
  }

  function mutate(fn) {
    const s = read() ?? emptyState(iso());
    fn(s);
    save(s);
    return s;
  }

  return {
    read,

    /** Begin (or continue) a run. A stored log means this document is a reload. */
    start() {
      lastBeat = null;
      lastVisible = false;
      lastPage = null;
      const stored = read();
      const s = stored ?? emptyState(iso());
      if (stored) s.reloads += 1;
      save(s);
      return s;
    },

    /** Heartbeat and visibilitychange. Adds the gap since the last beat while the tab was visible. */
    beat(visible) {
      const t = now();
      const prev = lastBeat;
      const wasVisible = lastVisible;
      lastBeat = t;
      lastVisible = visible === true;
      if (prev === null || !wasVisible) return null;
      const gap = t - prev;
      return mutate(s => {
        if (gap >= 0 && gap <= maxGap) s.visibleMs += gap;
        else s.gapsIgnored += 1;
      });
    },

    /** A page turn is a change of page number within this document. */
    turn(page) {
      const changed = lastPage !== null && page !== lastPage;
      lastPage = page;
      return changed ? mutate(s => { s.turns += 1; }) : null;
    },

    /** One call of an adapter's fetch(). bodyBytes: the JSON text the adapter received, if it measured it. */
    fetchResult(source, ok, reason, bodyBytes) {
      const name = String(source ?? '?').slice(0, 24);
      return mutate(s => {
        const f = s.fetches[name] ?? { attempts: 0, failures: 0 };
        f.attempts += 1;
        if (!ok) {
          f.failures += 1;
          s.lastFailure = { at: iso(), source: name, reason: String(reason ?? 'unknown').slice(0, 60) };
        }
        s.fetches[name] = f;
        s.apiBodies += count(bodyBytes);
      });
    },

    /** A key or tap paused the rotation. */
    paused() {
      return mutate(s => { s.pauses += 1; });
    },

    /** A PerformanceResourceTiming-shaped entry (or a navigation entry). */
    addResource(entry, ownOrigin) {
      const c = classifyResource(entry, ownOrigin);
      return mutate(s => {
        if (c.kind === 'unmeasured') s.unmeasured += 1;
        else s.bytes[c.cls] += c.bytes;
      });
    },

    /** Remove the log and begin a new run now. */
    reset() {
      try { storage?.removeItem(key); } catch (_) { /* ignore */ }
      lastBeat = null;
      lastVisible = false;
      const s = emptyState(iso());
      save(s);
      return s;
    },
  };
}

/** 45s, 12m 05s, 47h 12m, 2d 03h */
export function formatDuration(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  if (total < 60) return `${s}s`;
  if (total < 3600) return `${m}m ${String(s).padStart(2, '0')}s`;
  if (h < 48) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${Math.floor(h / 24)}d ${String(h % 24).padStart(2, '0')}h`;
}

/** 812 B, 18.4 kB, 2.31 MB */
export function formatBytes(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v < 1000) return `${Math.floor(v)} B`;
  if (v < 1e6) return `${(v / 1e3).toFixed(1)} kB`;
  if (v < 1e9) return `${(v / 1e6).toFixed(2)} MB`;
  return `${(v / 1e9).toFixed(2)} GB`;
}
