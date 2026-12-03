/**
 * engine/kiosk.js
 * Kiosk mode for an unattended public display (REQ-146 to REQ-149).
 *
 * Rotates through a list of pages every `rotateMs`. Any input pauses the
 * rotation for `pauseMs` from that moment. The rotation keeps an absolute
 * deadline, so a page's own refresh (which navigates and clears all timers)
 * does not postpone it: navigateTo() calls arm() right after cancelAll().
 *
 * No DOM access. The clock and the timer functions are injected.
 */

export const KIOSK_ROTATE_MS = 20 * 1000;
export const KIOSK_PAUSE_MS = 60 * 1000;
export const DEFAULT_KIOSK_PAGES = Object.freeze([100, 110, 200, 300, 400, 500]);
/** Pages that never rotate: the hidden channel (777, 778), the kiosk log (910, REQ-173) and the build status (920, REQ-217). */
const HIDDEN = new Set([777, 778, 910, 920]);

/**
 * Keep integer page numbers 100..999, drop the hidden channel and duplicates.
 * Falls back to the default list when nothing valid is left.
 * @param {*} value  the `kiosk` array from pages/100.json
 * @returns {number[]}
 */
export function normaliseKioskPages(value) {
  const out = [];
  if (Array.isArray(value)) {
    for (const n of value) {
      if (Number.isInteger(n) && n >= 100 && n <= 999 && !HIDDEN.has(n) && !out.includes(n)) out.push(n);
    }
  }
  return out.length ? out : [...DEFAULT_KIOSK_PAGES];
}

/** Next page after `current`; the first page when `current` is not listed. */
export function nextKioskPage(pages, current) {
  const i = pages.indexOf(current);
  return i === -1 ? pages[0] : pages[(i + 1) % pages.length];
}

/**
 * @param {Object} deps
 * @param {number[]} [deps.pages]
 * @param {number} [deps.rotateMs]
 * @param {number} [deps.pauseMs]
 * @param {() => number} deps.now
 * @param {(page:number) => void} deps.navigate
 * @param {() => number} deps.current
 * @param {(id:*) => *} deps.registerTimer
 * @param {(id:*) => void} [deps.releaseTimer]
 * @param {(fn:Function, ms:number) => *} [deps.setTimer]
 * @param {(id:*) => void} [deps.clearTimer]
 * @param {() => void} [deps.onPause]  called when a key or tap starts a pause (not when it extends one)
 */
export function createKiosk({
  pages = DEFAULT_KIOSK_PAGES, rotateMs = KIOSK_ROTATE_MS, pauseMs = KIOSK_PAUSE_MS,
  now, navigate, current, registerTimer, releaseTimer = () => {},
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = id => clearTimeout(id),
  onPause = () => {},
}) {
  let list = normaliseKioskPages(pages);
  let dueAt = null;       // absolute time of the next rotation
  let pausedUntil = 0;
  let timer = null;
  let stopped = false;

  function clear() {
    if (timer !== null) {
      clearTimer(timer);
      releaseTimer(timer);
      timer = null;
    }
  }

  function fire() {
    timer = null;
    dueAt = now() + rotateMs;
    navigate(nextKioskPage(list, current())); // navigateTo() re-arms
    arm();
  }

  /** (Re-)register the rotation timer. Safe to call after cancelAll(). */
  function arm() {
    if (stopped) return;
    clear();
    if (dueAt === null) dueAt = now() + rotateMs;
    const delay = Math.max(0, dueAt - now());
    const id = registerTimer(setTimer(() => {
      releaseTimer(id);
      if (timer !== id) return;
      fire();
    }, delay));
    timer = id;
  }

  return {
    arm,
    /** A key press or tap: pause rotation for pauseMs from now. */
    interact() {
      const starting = now() >= pausedUntil;
      pausedUntil = now() + pauseMs;
      dueAt = pausedUntil;
      arm();
      if (starting) onPause();
    },
    stop() {
      stopped = true;
      clear();
    },
    setPages(value) { list = normaliseKioskPages(value); },
    pausedUntil: () => pausedUntil,
    /** Absolute time of the next rotation (ms), or null before the first arm(). The countdown reads it (REQ-210). */
    dueAt: () => dueAt,
    /** The page the next rotation goes to. */
    next: () => nextKioskPage(list, current()),
    pages: () => [...list],
  };
}
