/**
 * engine/timers.js
 * Lightweight page-scoped timer bookkeeper.
 *
 * All timers that must be cancelled on navigation are registered here.
 * Call cancelAll() at the start of navigateTo() to clear every pending
 * timer in one shot. Pure module — no DOM dependencies, no imports.
 *
 * Usage:
 *   import { registerTimer, cancelAll } from './timers.js';
 *
 *   // schedule a timer and track it
 *   const id = setTimeout(cb, ms);
 *   registerTimer(id);
 *
 *   // on navigation: cancel everything
 *   cancelAll();
 */

/** @type {Set<number>} */
const _ids = new Set();

/**
 * Register a timer ID returned by setTimeout so that cancelAll() can
 * clear it on the next navigation.
 * @param {number} id
 * @returns {number} the same id (for one-liner convenience)
 */
export function registerTimer(id) {
  _ids.add(id);
  return id;
}

/**
 * Cancel and deregister all currently tracked timers.
 */
export function cancelAll() {
  for (const id of _ids) {
    clearTimeout(id);
  }
  _ids.clear();
}

/**
 * Returns the number of currently tracked (live) timers.
 * Useful in tests with fake timers.
 * @returns {number}
 */
export function timerCount() {
  return _ids.size;
}

/**
 * Forget a timer that has already fired (does not clear it). Keeps the set
 * small for self-rescheduling loops such as the static animation.
 * @param {number} id
 */
export function releaseTimer(id) {
  _ids.delete(id);
}
