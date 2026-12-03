/**
 * engine/snapshot.js
 * Bundled last-good snapshots (REQ-175 to REQ-177).
 *
 * When a live source fails AND the page cache holds no copy, the engine shows
 * data/snapshots/<source>.json, always with a marker row, never as live data.
 * Order: live, then the page cache, then the snapshot, then the DATA ERROR page.
 *
 * Pure: no DOM, no globals. Fetching, the cache and the snapshot loader are injected.
 */

export const SNAPSHOT_DIR = 'data/snapshots/';
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const SOURCE_NAME = /^[a-z0-9]+$/;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** URL of a source's snapshot, or null for a name that is not a plain adapter name. */
export function snapshotUrl(source) {
  return typeof source === 'string' && SOURCE_NAME.test(source) ? `${SNAPSHOT_DIR}${source}.json` : null;
}

/**
 * Validate a parsed snapshot file for `source`.
 * @returns {{recordedAt:string, basis:string, result:Object}|null}
 */
export function parseSnapshot(json, source) {
  if (!json || typeof json !== 'object' || json.source !== source) return null;
  if (typeof json.recordedAt !== 'string' || !ISO_Z.test(json.recordedAt) || Number.isNaN(Date.parse(json.recordedAt))) return null;
  const r = json.result;
  if (!r || typeof r !== 'object' || r.error) return null;
  if (!r.bindings || typeof r.bindings !== 'object' || Array.isArray(r.bindings)) return null;
  return { recordedAt: json.recordedAt, basis: json.basis === 'fixture' ? 'fixture' : 'live', result: r };
}

/** "SNAPSHOT 03Dec - LIVE SOURCE UNAVAILABLE": exactly 40 characters (the viewer's local date, DDMon). */
export function snapshotMarkerText(recordedAt) {
  const d = new Date(recordedAt);
  const date = Number.isNaN(d.getTime()) ? '??Xxx' : `${String(d.getDate()).padStart(2, '0')}${MON[d.getMonth()]}`;
  return `SNAPSHOT ${date} - LIVE SOURCE UNAVAILABLE`;
}

/** The 40 cells of the marker row: black on yellow. */
export function snapshotMarkerCells(recordedAt) {
  const chars = Array.from(snapshotMarkerText(recordedAt)).slice(0, 40);
  while (chars.length < 40) chars.push(' ');
  return chars.map(ch => ({ ch, fg: 'black', bg: 'yellow', flash: false, conceal: false }));
}

/**
 * Decide what a page shows for one source.
 * @param {Object} deps
 * @param {string} deps.source
 * @param {() => Promise<Object>} deps.fetchLive   the adapter call; may throw
 * @param {(source:string) => ({payload:*, timestamp:string|null}|null)} deps.readCache
 * @param {(source:string, payload:*) => void} deps.writeCache
 * @param {(source:string) => Promise<*>} deps.loadSnapshot  parsed JSON of the snapshot file; may throw
 * @returns {Promise<{origin:'live'|'cache'|'snapshot'|'none', result:Object|null, error:string|null, recordedAt?:string}>}
 */
export async function resolveSource({ source, fetchLive, readCache, writeCache, loadSnapshot }) {
  let error = null;
  try {
    const live = await fetchLive();
    if (live && !live.error) {
      writeCache(source, live);
      return { origin: 'live', result: live, error: null };
    }
    error = live?.error ?? 'No data';
  } catch (err) {
    error = err?.message ?? 'Network error';
  }

  const cached = readCache(source);
  if (cached) {
    return { origin: 'cache', result: { ...cached.payload, fetchTime: cached.timestamp, _cached: true }, error };
  }

  let snap = null;
  try { snap = parseSnapshot(await loadSnapshot(source), source); } catch (_) { snap = null; }
  if (snap) {
    // The snapshot is never written to the page cache: it must not pass as a cached live copy.
    return {
      origin: 'snapshot',
      result: { ...snap.result, fetchTime: snap.recordedAt, _snapshot: true },
      recordedAt: snap.recordedAt,
      error,
    };
  }
  return { origin: 'none', result: null, error };
}
