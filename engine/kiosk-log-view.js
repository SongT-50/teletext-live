/**
 * engine/kiosk-log-view.js
 * View glue for the kiosk run log (REQ-172 to REQ-174): the runtime that feeds
 * engine/kiosk-log.js (heartbeat, visibility, resource timing), the two-press
 * reset gate, and the {{bindings}} for pages/910.json.
 *
 * Reads no global. The document, the performance observer, the timer functions
 * and the clock are injected, so Node tests drive it with fakes.
 */

import { BEAT_MS, formatBytes, formatDuration } from './kiosk-log.js';

export const RESET_CONFIRM_MS = 5000;
export const LOG_REFRESH_MS = 5000;
/** Sources listed first, in this order; any other source in the log follows. */
export const SOURCE_ORDER = ['weather', 'earthquakes', 'currency', 'iss', 'airquality', 'daejeon', 'auction'];

/**
 * @param {Object} deps
 * @param {ReturnType<typeof import('./kiosk-log.js').createKioskLog>} deps.log
 * @param {{visibilityState?:string, addEventListener:Function, removeEventListener?:Function}} deps.doc
 * @param {(id:*) => *} deps.registerTimer   engine/timers.js
 * @param {(id:*) => void} deps.releaseTimer
 * @param {(fn:Function, ms:number) => *} [deps.setTimer]
 * @param {(id:*) => void} [deps.clearTimer]
 * @param {((cb:(entries:Object[]) => void) => void)|null} [deps.observe]  feeds resource entries, buffered
 * @param {{getEntriesByType?:(t:string) => Object[]}|null} [deps.perf]
 * @param {string} deps.ownOrigin
 * @param {number} [deps.beatMs]
 */
export function createKioskLogRuntime({
  log, doc, registerTimer, releaseTimer,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = id => clearTimeout(id),
  observe = null, perf = null, ownOrigin, beatMs = BEAT_MS,
}) {
  let timer = null;
  let running = false;

  const visible = () => doc?.visibilityState === 'visible';
  const onVisibility = () => { if (running) log.beat(visible()); };

  function clear() {
    if (timer !== null) {
      clearTimer(timer);
      releaseTimer(timer);
      timer = null;
    }
  }

  /** (Re-)register the heartbeat. Safe to call after cancelAll(). */
  function arm() {
    if (!running) return;
    clear();
    const id = registerTimer(setTimer(() => {
      releaseTimer(id);
      if (timer !== id) return;
      timer = null;
      log.beat(visible());
      arm();
    }, beatMs));
    timer = id;
  }

  return {
    arm,
    start() {
      if (running) return;
      running = true;
      log.start();
      try {
        for (const e of perf?.getEntriesByType?.('navigation') ?? []) log.addResource({ ...e, entryType: 'navigation' }, ownOrigin);
      } catch (_) { /* no navigation timing */ }
      try {
        observe?.(entries => { for (const e of entries) log.addResource(e, ownOrigin); });
      } catch (_) { /* no PerformanceObserver: bytes stay at the navigation entry */ }
      doc?.addEventListener?.('visibilitychange', onVisibility);
      log.beat(visible());
      arm();
    },
    stop() {
      running = false;
      clear();
      doc?.removeEventListener?.('visibilitychange', onVisibility);
    },
    running: () => running,
  };
}

/**
 * Two presses of the reset key within windowMs reset the log. The first press
 * only arms the gate.
 * @param {{now:() => number, windowMs?:number}} deps
 */
export function createResetGate({ now, windowMs = RESET_CONFIRM_MS }) {
  let until = 0;
  return {
    /** @returns {'confirm'|'reset'} */
    press() {
      if (now() < until) { until = 0; return 'reset'; }
      until = now() + windowMs;
      return 'confirm';
    },
    armed: () => now() < until,
    disarm() { until = 0; },
  };
}

// ── page 910 bindings ───────────────────────────────────────────────────

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 03Dec 09:14 (UTC) from an ISO time; ?? when it is not a date. */
export function shortStamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '??';
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}${MON[d.getUTCMonth()]} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/**
 * 03Dec 18:14 in the viewer's local time, from an ISO time; ?? when it is not a date.
 * `offsetMin` (minutes east of UTC) is injected by tests; the default is the
 * zone the browser reports for that date, so daylight saving is right.
 * @param {string} iso
 * @param {number} [offsetMin]
 */
export function localStamp(iso, offsetMin) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '??';
  const off = Number.isFinite(offsetMin) ? offsetMin : -d.getTimezoneOffset();
  const t = new Date(d.getTime() + off * 60000);
  const p = n => String(n).padStart(2, '0');
  return `${p(t.getUTCDate())}${MON[t.getUTCMonth()]} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

/** +09:00, -03:30, +00:00: the zone offset that goes with a local stamp. */
export function zoneOffset(iso, offsetMin) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const off = Number.isFinite(offsetMin) ? offsetMin : -d.getTimezoneOffset();
  const a = Math.abs(Math.round(off));
  const p = n => String(n).padStart(2, '0');
  return `${off < 0 ? '-' : '+'}${p(Math.floor(a / 60))}:${p(a % 60)}`;
}

const num = n => String(n);

/**
 * Binding values for pages/910.json. Every value is a short fixed-purpose string;
 * the renderer pads or cuts each row to 40 cells.
 * @param {Object|null} state  the log, or null when none exists
 * @param {number} nowMs
 * @param {{confirm?:boolean, tzOffsetMin?:number}} [opts]  tzOffsetMin: minutes east of UTC, default the browser zone
 */
export function kioskLogBindings(state, nowMs, { confirm = false, tzOffsetMin } = {}) {
  const resetLine = confirm ? ' PRESS x AGAIN TO RESET THE LOG' : ' RESET LOG: press x twice within 5 s';
  if (!state) {
    return {
      title: ' KIOSK LOG', shown: ' NO LOG YET', turns: ' open ?kiosk=1', fetchLine: ' to start a run',
      dataTotal: ' SITE FILES --', dataSplitA: ' --', apiBodies: ' API BODIES --',
      counts: ' Reload --  Pause --  API hidden --', lastFail: ' Last fail: --',
      s0: ' --', s1: '', s2: '', resetLine,
    };
  }
  const b = state.bytes;
  // Site files only (REQ-202): API transfers are not in it; the browser hides their size.
  const total = b.page + b.script + b.font;
  const fetchVals = Object.values(state.fetches);
  const attempts = fetchVals.reduce((n, f) => n + f.attempts, 0);
  const failures = fetchVals.reduce((n, f) => n + f.failures, 0);
  const names = [...SOURCE_ORDER, ...Object.keys(state.fetches).filter(k => !SOURCE_ORDER.includes(k)).sort()];
  const cell = name => {
    const f = state.fetches[name];
    return (f ? ` ${name} ${f.attempts}/${f.failures}` : ` ${name} -`).slice(0, 20).padEnd(20, ' ');
  };
  let cells = names.map(cell);
  // Six slots fit the page. A seventh adapter must not vanish silently.
  if (cells.length > 6) cells = [...cells.slice(0, 5), ` +${cells.length - 5} more sources`.padEnd(20, ' ')];
  let split = ` page ${formatBytes(b.page)} js ${formatBytes(b.script)} font ${formatBytes(b.font)}`;
  // Only with hundreds of GB: shorter labels, so the row never reaches column 40.
  if (split.length > 40) split = ` p ${formatBytes(b.page)} j ${formatBytes(b.script)} f ${formatBytes(b.font)}`;
  const lf = state.lastFailure;
  const elapsed = Math.max(0, nowMs - Date.parse(state.startedAt));
  return {
    title: ` KIOSK LOG  since ${localStamp(state.startedAt, tzOffsetMin)} ${zoneOffset(state.startedAt, tzOffsetMin)}`,
    shown: ` SHOWN  ${formatDuration(state.visibleMs)}`,
    turns: ` TURNS  ${num(state.turns)}`,
    fetchLine: ` FETCH ${num(attempts)}  FAIL ${num(failures)}`,
    dataTotal: ` SITE FILES ${formatBytes(total)}`,
    dataSplitA: split,
    apiBodies: ` API BODIES ${formatBytes(state.apiBodies)}`,
    counts: ` Reload ${num(state.reloads)}  Pause ${num(state.pauses)}  API hidden ${num(state.unmeasured)}`,
    lastFail: lf ? ` Last fail ${localStamp(lf.at, tzOffsetMin)} ${lf.source}: ${lf.reason}` : ' Last fail: none',
    s0: cells.slice(0, 2).join(''),
    s1: cells.slice(2, 4).join(''),
    s2: cells.slice(4, 6).join(''),
    resetLine,
    runMs: elapsed,
  };
}
