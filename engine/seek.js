/**
 * engine/seek.js
 * Header page-number roll (REQ-139, REQ-140). While a page is being fetched,
 * a real set showed the page numbers of the pages going past until the
 * requested one arrived. This module drives that roll in header columns 21-23.
 *
 * No DOM access: `patch(text)` writes the 3-digit number, and timers go
 * through the injected registerTimer/releaseTimer (engine/timers.js), so a
 * navigation's cancelAll() also stops the roll.
 */

export const SEEK_INTERVAL_MS = 40;

/**
 * Page number shown on roll step `step` while looking for `target`.
 * Starts at the number after the target and wraps 999 -> 100.
 * @param {number} target 100..999
 * @param {number} step   0, 1, 2, ...
 */
export function rollNumber(target, step) {
  return 100 + ((target - 100 + 1 + step) % 900);
}

/**
 * @param {Object} deps
 * @param {(text:string) => void} deps.patch
 * @param {(id:*) => *} deps.registerTimer
 * @param {(id:*) => void} [deps.releaseTimer]
 * @param {() => boolean} [deps.reducedMotion]
 * @param {number} [deps.intervalMs]
 * @param {(fn:Function, ms:number) => *} [deps.setTimer]
 * @param {(id:*) => void} [deps.clearTimer]
 */
export function createSeeker({
  patch, registerTimer, releaseTimer = () => {}, reducedMotion = () => false,
  intervalMs = SEEK_INTERVAL_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = id => clearTimeout(id),
}) {
  let gen = 0;
  let timer = null;
  let active = false;

  function stop() {
    gen += 1;
    active = false;
    if (timer !== null) {
      clearTimer(timer);
      releaseTimer(timer);
      timer = null;
    }
  }

  function start(target) {
    stop();
    if (reducedMotion()) return;
    const g = gen;
    active = true;
    let step = 0;
    const tick = () => {
      if (g !== gen) return;
      patch(String(rollNumber(target, step)).padStart(3, '0'));
      step += 1;
      const id = registerTimer(setTimer(() => {
        releaseTimer(id);
        if (timer === id) timer = null;
        tick();
      }, intervalMs));
      timer = id;
    };
    tick();
  }

  return {
    start,
    stop,
    /** True while a roll is in progress and its timer is still alive. */
    running: () => active && timer !== null,
  };
}
