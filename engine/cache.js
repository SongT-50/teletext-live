/**
 * cache.js
 * localStorage read/write helpers, keyed by source name.
 * All operations are wrapped in try/catch; silently degrades if storage is unavailable.
 */

const KEY_PREFIX = 'tt_cache_';

/**
 * Write a source payload to localStorage.
 *
 * @param {string} sourceKey   - e.g. "weather", "earthquakes"
 * @param {*}      payload     - any JSON-serialisable value
 */
export function writeCache(sourceKey, payload) {
  try {
    const entry = {
      payload,
      timestamp: new Date().toISOString().slice(0, 19) + 'Z',
    };
    localStorage.setItem(KEY_PREFIX + sourceKey, JSON.stringify(entry));
  } catch (_) {
    // localStorage unavailable or quota exceeded — continue silently
  }
}

/**
 * Read the cached payload for a source.
 *
 * @param {string} sourceKey
 * @returns {{ payload: *, timestamp: string } | null}
 */
export function readCache(sourceKey) {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + sourceKey);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry !== 'object' || entry.payload === undefined) return null;
    return { payload: entry.payload, timestamp: entry.timestamp ?? null };
  } catch (_) {
    return null;
  }
}

/**
 * Remove a cache entry. Used in tests / manual clearing.
 *
 * @param {string} sourceKey
 */
export function clearCache(sourceKey) {
  try {
    localStorage.removeItem(KEY_PREFIX + sourceKey);
  } catch (_) {
    // silent
  }
}
