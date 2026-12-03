/**
 * main.js
 * Boot module. Reads URL hash → initial page, listens for navigate events,
 * loads /pages/<NNN>.json, resolves source bindings, renders, updates hash,
 * starts the clock.
 */

import { PLACEHOLDER, renderPage, resolveBindings, setReveal, enforceRowCells, setRenderHook, applyFragment, patchRowText } from './renderer.js';
import { initNavigator, setCurrentPage, updateFastextLinks, getRevealActive, setDigitCapture } from './navigator.js';
import { startClock, buildHeaderRow } from './clock.js';
import { readCache, writeCache } from './cache.js';
import { initScaler } from './scaler.js';
import { registerTimer, releaseTimer, cancelAll as cancelAllTimers } from './timers.js';
import { createLostGame, loadBulletinSources } from './lost.js';
import { createLostView, indexLostRow } from './lost-view.js';
import { createSeeker } from './seek.js';
import { renderCredit, creditKey } from './credit.js';
import { parseDisplayOptions, resolveCrt, CRT_KEY } from './display.js';
import { createKiosk, DEFAULT_KIOSK_PAGES } from './kiosk.js';
import { parseCaption, nextLabel } from './caption.js';
import { createKioskLog } from './kiosk-log.js';
import { resolveSource, snapshotUrl, snapshotMarkerCells } from './snapshot.js';
import { formatLocalTime, isoSourceRow } from './local-time.js';
import { createKioskLogRuntime, createResetGate, kioskLogBindings, LOG_REFRESH_MS } from './kiosk-log-view.js';
import { buildStatusPage, loadBuildStatus, STATUS_REFRESH_MS } from './build-status-view.js';

const COLS = 40;
const ROWS = 24;

// ── Built-in page skeletons ────────────────────────────────────────────

/**
 * Build a "loading" page displayed while a fetch is in progress.
 * @param {number} pageNum
 * @returns {Object} resolved page object
 */
function buildLoadingPage(pageNum) {
  return { ...buildLoadingRows(pageNum), _loading: true };
}

function buildLoadingRows(pageNum) {
  return buildSystemPage(pageNum, 'cyan', [
    '',
    '',
    '        PLEASE WAIT...                 ',
    `        Loading page ${String(pageNum).padEnd(3, ' ')}             `,
    '',
  ]);
}

/**
 * Build a "page not found" page.
 * @param {number} pageNum
 * @returns {Object} resolved page object
 */
function buildNotFoundPage(pageNum) {
  return buildSystemPage(pageNum, 'yellow', [
    '',
    '',
    '        PAGE NOT FOUND                  ',
    `        Page ${String(pageNum).padStart(3, '0')} does not exist.    `,
    '',
    '        Enter a new page number:        ',
    '          100 Index                     ',
    '          200 Weather                   ',
    '          300 World quakes              ',
    '          400 Currency rates            ',
    '          500 ISS position              ',
    '          900 Meta / source viewer      ',
  ]);
}

/**
 * Build a "data error" page when a source fetch fails with no cache.
 * @param {number} pageNum
 * @param {string} errorMsg
 * @returns {Object} resolved page object
 */
function buildErrorPage(pageNum, errorMsg) {
  const truncated = String(errorMsg ?? 'Unknown error').slice(0, 36);
  return buildSystemPage(pageNum, 'white', [
    '',
    '',
  ], [
    { fg: 'white', bg: 'red',   cells: `  DATA ERROR                            `.slice(0, 40) },
    { fg: 'white', bg: 'red',   cells: `  ${truncated.padEnd(38, ' ')}`.slice(0, 40) },
    { fg: 'white', bg: 'red',   cells: `  No cached data available.             `.slice(0, 40) },
  ]);
}

/**
 * Build a "page format error" page.
 * @param {number} pageNum
 * @returns {Object} resolved page object
 */
function buildFormatErrorPage(pageNum) {
  return buildSystemPage(pageNum, 'white', [], [
    { fg: 'white', bg: 'red', cells: '  PAGE FORMAT ERROR                     ' },
    { fg: 'white', bg: 'red', cells: '  The page definition is invalid.       ' },
    { fg: 'white', bg: 'red', cells: '  Check pages/' + String(pageNum).padStart(3,'0') + '.json           ' },
  ]);
}

/**
 * Generic system page builder.
 * @param {number}   pageNum
 * @param {string}   accentColour
 * @param {string[]} textLines      - plain text rows (after the header)
 * @param {Object[]} [errorRows]    - optional pre-built row objects inserted after textLines
 * @returns {Object}
 */
function buildSystemPage(pageNum, accentColour, textLines = [], errorRows = []) {
  const header = buildHeaderRow(pageNum);
  const rows = [
    // Row 0: header
    { fg: 'white', bg: 'black', cells: header },
  ];

  // Text lines
  textLines.forEach(line => {
    rows.push({ fg: accentColour, bg: 'black', cells: line });
  });

  // Error rows (coloured)
  errorRows.forEach(r => rows.push(r));

  // Pad to 23 rows with blank lines
  while (rows.length < ROWS - 1) {
    rows.push({ fg: 'white', bg: 'black', cells: '' });
  }

  // Row 23: Fastext bar placeholder
  rows.push({ fg: 'white', bg: 'black', cells: '' });

  const pageObj = { page: pageNum, title: 'SYSTEM', rows };
  return resolveBindings(pageObj, {});
}

// ── State ──────────────────────────────────────────────────────────────

let _currentPageNum = 100;
let _currentPageDef = null;
let _stopClock = null;
let _subPageIndex = 0;
/**
 * What was last drawn for the current page load (REQ-213): the bindings and fetch
 * time of a data page, or the resolved error page. A REVEAL toggle redraws from
 * this, never from an empty binding set. Reset when a new page definition loads.
 * @type {{page:number, bindings?:Object, fetchTime?:string, resolved?:Object}|null}
 */
let _drawn = null;
let _gridEl = null;
/** Header page-number roll while a page loads (REQ-139). */
let _seeker = null;
/** Kiosk rotation (REQ-146..REQ-149); null unless ?kiosk=1. */
let _kiosk = null;
/** Kiosk run log (REQ-168 to REQ-174). The log object always exists so page 910 can read and reset it. */
let _log = null;
/** Heartbeat and resource observer; null unless ?kiosk=1. */
let _logRuntime = null;
let _resetGate = null;
/** recordedAt of the snapshot on screen, or null when the page shows live or cached data (REQ-177). */
let _snapshotMark = null;

function safeStorage() {
  try { return window.localStorage; } catch (_) { return null; }
}

/**
 * The one way main.js calls an adapter. It records the attempt in the kiosk log
 * (one attempt per call, failed when the result carries an error or the call
 * throws) and returns the result, or rethrows, unchanged.
 */
async function fetchSource(name) {
  try {
    const result = await (await import(`../sources/${name}.js`)).fetch();
    if (_logRuntime) _log.fetchResult(name, !(result && result.error), result?.error, result?.bodyBytes);
    return result;
  } catch (err) {
    if (_logRuntime) _log.fetchResult(name, false, err?.message ?? String(err));
    throw err;
  }
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Row 23 (the Fastext bar) becomes the snapshot marker while a snapshot is shown.
 * On-screen colour keys and F1-F4 do not read the bar, so navigation still works.
 */
function withSnapshotMarker(pageObj, recordedAt) {
  const rows = (pageObj.rows ?? []).slice();
  while (rows.length < ROWS) rows.push({ fg: 'white', bg: 'black', doubleHeight: false, cells: enforceRowCells('', 'white', 'black') });
  rows[ROWS - 1] = { fg: 'black', bg: 'yellow', doubleHeight: false, cells: snapshotMarkerCells(recordedAt) };
  return { ...pageObj, rows };
}

async function loadSnapshot(name) {
  const url = snapshotUrl(name);
  if (!url) return null;
  const res = await fetch(url);
  return res.ok ? res.json() : null;
}

/**
 * The one way main.js draws a page. Any page other than the loading page is
 * the page arriving, so the header roll stops first (REQ-139).
 */
function paint(pageObj, gridEl = _gridEl) {
  if (!pageObj._loading && _seeker) _seeker.stop();
  renderPage(_snapshotMark && !pageObj._loading ? withSnapshotMarker(pageObj, _snapshotMark) : pageObj, gridEl);
}

/**
 * Monotonically-increasing navigation token.
 * Incremented on every navigateTo() call. Any async continuation that holds
 * an old token value must discard its result — the user has already navigated
 * away. Checked before every render that follows an `await`.
 */
let _navToken = 0;

/**
 * Token of the navigation whose page definition is currently in `_currentPageDef`.
 * While `_loadedToken !== _navToken` a navigation is in progress and the stored
 * definition belongs to a page that is being left.
 */
let _loadedToken = 0;

/**
 * Which page definition a REVEAL toggle may re-render. Returns null while a
 * navigation is in progress (REQ-092): the definition on hand belongs to the
 * page being left, and re-rendering it, or restarting the lost view for it,
 * would revive a page the user has already left.
 * @param {Object|null} pageDef
 * @param {number} loadedToken
 * @param {number} navToken
 * @returns {Object|null}
 */
function revealRerenderTarget(pageDef, loadedToken, navToken) {
  return pageDef && loadedToken === navToken ? pageDef : null;
}

// ── The Lost Broadcast (hidden second mode) ────────────────────────────

let _lostGame = null;
let _lostView = null;

/** Write a message to the visually hidden aria-live region. */
function announce(text) {
  const el = typeof document !== 'undefined' ? document.getElementById('tt-live') : null;
  if (!el) return;
  el.textContent = '';
  // Re-set on the next tick so identical consecutive messages are re-announced.
  setTimeout(() => { el.textContent = text; }, 30);
}

let _creditKey = null;

/**
 * Credit line under the picture (REQ-195). A refresh of the same page passes
 * the same credit and leaves the footer alone, so a focused link keeps focus.
 */
function setCredit(credit) {
  const el = typeof document !== 'undefined' ? document.getElementById('tt-credit') : null;
  if (!el) return;
  const key = creditKey(credit);
  if (key === _creditKey) return;
  _creditKey = key;
  renderCredit(el, credit, document);
}

function initLostBroadcast() {
  _lostGame = createLostGame();
  _lostView = createLostView({
    game: _lostGame,
    onCredit: on => setCredit(on && _currentPageDef ? _currentPageDef.credit : null),
    render: pageObj => paint(resolveBindings(pageObj, {}), _gridEl),
    announce,
    onFastext: links => updateFastextLinks(links),
    setCapture: setDigitCapture,
    registerTimer,
    releaseTimer,
    loadSources: ({ onSource } = {}) => loadBulletinSources({
      fetchSource: name => fetchSource(name),
      readCache,
      writeCache,
      onSource,
      setTimer: (fn, ms) => {
        const id = registerTimer(setTimeout(() => { releaseTimer(id); fn(); }, ms));
        return id;
      },
      clearTimer: id => { clearTimeout(id); releaseTimer(id); },
    }),
    reducedMotion: () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });

  // A fragment counts as collected when REVEAL is active while its page is shown.
  setRenderHook((pageObj, revealActive) => {
    if (!pageObj.fragment || pageObj.page !== _currentPageNum) return;
    if (_lostGame.collect(pageObj.page, revealActive)) {
      const p = _lostGame.progress();
      announce(`Fragment ${pageObj.fragment.index} of ${p.total} collected. ${p.count} of ${p.total} found.`);
    }
  });
}

// ── Boot ───────────────────────────────────────────────────────────────

function boot() {
  _gridEl = document.getElementById('tt-grid');
  if (!_gridEl) {
    console.error('[main] #tt-grid not found');
    return;
  }

  _log = createKioskLog({ storage: safeStorage(), now: () => Date.now() });
  _resetGate = createResetGate({ now: () => Date.now() });
  initDisplayOptions();

  _seeker = createSeeker({
    patch: text => patchRowText(_gridEl, 0, 21, text, 'white', 'black'),
    registerTimer,
    releaseTimer,
    reducedMotion: prefersReducedMotion,
  });

  // Show loading state immediately so there's always something on screen
  paint(buildLoadingPage(100), _gridEl);

  // Initialise viewport scaler (must come before first real render so the
  // natural grid dimensions are correct).
  initScaler();

  // Start clock
  _stopClock = startClock(_gridEl);

  // Init navigator
  initNavigator(_gridEl);
  initLostBroadcast();

  // Listen for navigation events (from keypad / keyboard)
  window.addEventListener('navigate', e => navigateTo(e.detail.page));
  window.addEventListener('reveal-change', e => {
    setReveal(e.detail.active);
    // Re-render only a settled page. While a navigation is in progress the
    // stored definition belongs to the page being left (REQ-092).
    const target = revealRerenderTarget(_currentPageDef, _loadedToken, _navToken);
    if (target) renderCurrentPage(target);
  });

  // Page 910: x twice within 5 s resets the kiosk log (REQ-174). Other pages ignore x.
  window.addEventListener('keydown', e => {
    if (_currentPageNum !== 910 || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key !== 'x' && e.key !== 'X') return;
    if (_resetGate.press() === 'reset') {
      _log.reset();
      if (_logRuntime) _logRuntime.arm();
    }
    if (_currentPageDef && _currentPageDef.view === 'kiosklog') renderKioskLogPage(_currentPageDef);
  });

  // Listen for hold-change to update header indicator
  window.addEventListener('hold-change', e => {
    updateHoldIndicator(e.detail.active);
  });

  // Handle browser back/forward and manual URL-hash changes (REQ-012)
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace('#', '');
    const target = parseInt(hash, 10);
    if (!isNaN(target) && target >= 100 && target <= 999 && target !== _currentPageNum) {
      navigateTo(target);
    }
  });

  // Determine initial page from URL hash
  const hash = window.location.hash.replace('#', '');
  const initial = parseInt(hash, 10);
  navigateTo(!isNaN(initial) && initial >= 100 && initial <= 999 ? initial : 100);
}

// ── Display options: CRT switch and kiosk mode ──────────────────────

function readStoredCrt() {
  try { return window.localStorage.getItem(CRT_KEY); } catch (_) { return null; }
}

function applyCrt(on) {
  document.body.classList.toggle('tt-crt-off', !on);
  const btn = document.getElementById('btn-crt');
  if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

function initDisplayOptions() {
  const opts = parseDisplayOptions(window.location.search);
  let crtOn = resolveCrt({ param: opts.crt, stored: readStoredCrt() });
  applyCrt(crtOn);
  const btn = document.getElementById('btn-crt');
  if (btn) {
    btn.addEventListener('click', () => {
      crtOn = !crtOn;
      applyCrt(crtOn);
      try { window.localStorage.setItem(CRT_KEY, crtOn ? '1' : '0'); } catch (_) {}
    });
  }
  if (opts.kiosk) initKiosk();
}

function initKiosk() {
  document.body.classList.add('tt-kiosk');
  _kiosk = createKiosk({
    pages: DEFAULT_KIOSK_PAGES,
    now: () => Date.now(),
    navigate: page => navigateTo(page),
    current: () => _currentPageNum,
    registerTimer,
    releaseTimer,
    onPause: () => _log.paused(),
  });
  _logRuntime = createKioskLogRuntime({
    log: _log,
    doc: document,
    registerTimer,
    releaseTimer,
    observe: typeof PerformanceObserver === 'function'
      ? cb => new PerformanceObserver(list => cb(list.getEntries())).observe({ type: 'resource', buffered: true })
      : null,
    perf: typeof performance !== 'undefined' ? performance : null,
    ownOrigin: window.location.origin,
  });
  _logRuntime.start();
  initCaption();
  // The rotation list lives in pages/100.json ("kiosk").
  fetch('pages/100.json')
    .then(res => (res.ok ? res.json() : null))
    .then(def => { if (def && _kiosk) _kiosk.setPages(def.kiosk); })
    .catch(() => {});

  const interact = () => { if (_kiosk) _kiosk.interact(); };
  window.addEventListener('keydown', e => {
    interact();
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const el = document.documentElement;
      if (!document.fullscreenElement && typeof el.requestFullscreen === 'function') {
        try { el.requestFullscreen().catch(() => {}); } catch (_) {}
      }
    }
  }, true);
  window.addEventListener('pointerdown', interact, { passive: true, capture: true });
  window.addEventListener('touchstart', interact, { passive: true, capture: true });
}

// ── Caption strip and next-page countdown (REQ-207, REQ-208, REQ-210) ──

/** Page titles for the "next:" label, from the page JSON the site already serves. '' = none (yet). */
const _titles = new Map();

function titleOf(page) {
  if (!_titles.has(page)) {
    _titles.set(page, '');
    fetch(`pages/${page}.json`)
      .then(res => (res.ok ? res.json() : null))
      .then(def => { if (def && typeof def.title === 'string') _titles.set(page, def.title); })
      .catch(() => {});
  }
  return _titles.get(page);
}

/**
 * Fills the caption (plain text, textContent only) and starts the once-per-second
 * countdown. The timer is not a page timer: navigation does not clear it.
 * No animation: the text is simply replaced when it changes.
 */
function initCaption() {
  const textEl = document.getElementById('tt-caption-text');
  const nextEl = document.getElementById('tt-next');
  if (textEl) textEl.textContent = parseCaption(window.location.search);
  if (!nextEl) return;
  let last = '';
  const tick = () => {
    if (!_kiosk || _kiosk.dueAt() === null) return;
    const page = _kiosk.next();
    const label = nextLabel({ page, title: titleOf(page), seconds: (_kiosk.dueAt() - Date.now()) / 1000 });
    if (label !== last) { last = label; nextEl.textContent = label; }
  };
  // A self-rescheduling timer, not a page timer: navigation does not clear it.
  const loop = () => { tick(); setTimeout(loop, 1000); };
  loop();
}
// ── Navigation ─────────────────────────────────────────────────────────

async function navigateTo(pageNum) {
  cancelAllTimers();
  if (_kiosk) _kiosk.arm();
  if (_logRuntime) { _logRuntime.arm(); _log.turn(pageNum); }
  if (_lostView) _lostView.leave(); // reset partial code input, release digit capture
  _subPageIndex = 0;
  _snapshotMark = null;

  // Stamp this navigation so any in-flight async continuations from a previous
  // navigateTo() can detect they are stale and must not render.
  const myToken = ++_navToken;

  // Update URL hash
  window.location.hash = String(pageNum);

  // Show loading state; the header number rolls until the page arrives
  paint(buildLoadingPage(pageNum), _gridEl);
  _seeker.start(pageNum);

  // Load page definition
  let pageDef;
  try {
    const res = await fetch(`pages/${pageNum}.json`);
    if (myToken !== _navToken) return; // navigated away while fetching JSON
    if (!res.ok) {
      showNotFound(pageNum);
      return;
    }
    pageDef = await res.json();
    if (myToken !== _navToken) return; // navigated away while parsing JSON
  } catch (err) {
    if (myToken !== _navToken) return;
    showNotFound(pageNum);
    return;
  }

  // Validate basic schema
  if (!pageDef || typeof pageDef !== 'object' || !Array.isArray(pageDef.rows)) {
    if (myToken !== _navToken) return;
    setCredit(null);
    paint(buildFormatErrorPage(pageNum), _gridEl);
    setCurrentPage(pageNum);
    _currentPageNum = pageNum;
    return;
  }

  _currentPageNum = pageNum;
  _currentPageDef = pageDef;
  _drawn = null;
  _loadedToken = myToken;
  setCurrentPage(pageNum);

  // Page 100: the hidden channel's index line reflects the game state.
  if (Number.isInteger(pageDef.lostLine) && _lostGame) {
    const rows = pageDef.rows.slice();
    rows[pageDef.lostLine] = indexLostRow(_lostGame.getState());
    pageDef = { ...pageDef, rows };
    _currentPageDef = pageDef;
  }

  // Hidden channel pages (777, 778) are drawn by lost-view.js, which also
  // decides when the credit line shows (only once the signal is restored).
  if (pageDef.view !== 'lost') setCredit(pageDef.credit);
  if (pageDef.view === 'lost' && _lostView) {
    window._ttLastPageDef = pageDef;
    _lostView.show(pageNum, () => myToken === _navToken);
    return;
  }

  // Update fastext links
  if (pageDef.fastext) {
    updateFastextLinks(pageDef.fastext);
  } else {
    updateFastextLinks({});
  }

  // Page 910: the kiosk log, drawn from the stored counters (REQ-173).
  if (pageDef.view === 'kiosklog') {
    _resetGate.disarm();
    renderKioskLogPage(pageDef, myToken);
    return;
  }

  // Page 920: the agent's build status, re-read from data/build-status.json every 3 s (REQ-217).
  if (pageDef.view === 'buildstatus') {
    await renderBuildStatusPage(pageDef, myToken);
    return;
  }

  // Resolve source
  await resolveAndRender(pageDef, myToken);

  // Remember last non-meta page def for page 900
  if (pageDef.source !== 'meta') {
    window._ttLastPageDef = pageDef;
  }

  // Set up auto-refresh (only if still on this page)
  if (myToken !== _navToken) return;
  if (pageDef.refreshSeconds && pageDef.refreshSeconds > 0) {
    if (pageDef.page === 500 && pageDef.refreshSeconds === 5) {
      // ISS special: patch cells without full re-render flicker
      registerTimer(setTimeout(() => issQuickRefresh(pageDef), pageDef.refreshSeconds * 1000));
    } else {
      registerTimer(setTimeout(() => navigateTo(pageNum), pageDef.refreshSeconds * 1000));
    }
  }
}

/**
 * Draw page 910 from the stored log and, when a navigation token is given,
 * schedule the next redraw (timers.js, so leaving the page cancels it).
 */
function renderKioskLogPage(pageDef, navToken) {
  const bindings = kioskLogBindings(_log.read(), Date.now(), { confirm: _resetGate.armed() });
  paint(resolveBindings(pageDef, bindings), _gridEl);
  if (navToken !== undefined) {
    registerTimer(setTimeout(() => {
      if (navToken === _navToken) renderKioskLogPage(pageDef, navToken);
    }, LOG_REFRESH_MS));
  }
}

/**
 * Draw page 920 from data/build-status.json (same origin, never cached) and schedule the
 * next read (timers.js, so leaving the page cancels it). A response that arrives after
 * navigation is dropped by the token. Identical cells are not repainted, so the flashing
 * state line does not restart its phase every 3 s. A missing file is a state, not a stop.
 */
async function renderBuildStatusPage(pageDef, navToken) {
  const input = await loadBuildStatus((url, init) => fetch(url, init));
  if (navToken !== _navToken) return;
  const resolved = buildStatusPage(pageDef, input, Date.now());
  const same = _drawn && _drawn.page === pageDef.page && JSON.stringify(_drawn.resolved?.rows) === JSON.stringify(resolved.rows);
  if (!same) {
    _drawn = { page: pageDef.page, resolved };
    paint(resolved, _gridEl);
  }
  const id = registerTimer(setTimeout(() => {
    releaseTimer(id);
    if (navToken === _navToken) renderBuildStatusPage(pageDef, navToken);
  }, STATUS_REFRESH_MS));
}

/**
 * Show page-not-found state. Reverts to previous page after 2 s.
 */
function showNotFound(pageNum) {
  paint(buildNotFoundPage(pageNum), _gridEl);
  // Show "PAGE NNN NOT FOUND" in header for 2 s, then restore
  registerTimer(setTimeout(() => {
    if (_currentPageDef) {
      _loadedToken = _navToken; // the previous page is on screen again
      renderCurrentPage(_currentPageDef);
      setCurrentPage(_currentPageNum);
    }
    // Restore hash to current page
    window.location.hash = String(_currentPageNum);
  }, 2000));
}

/**
 * Fetch source data, resolve bindings, render.
 * @param {Object} pageDef
 * @param {number} navToken  — the token captured at the start of navigateTo();
 *   after every await we check _navToken === navToken and bail if not.
 */
async function resolveAndRender(pageDef, navToken) {
  if (!pageDef.source) {
    // Static page
    renderCurrentPage(pageDef);
    return;
  }

  // Special meta source
  if (pageDef.source === 'meta') {
    renderMetaPage(pageDef);
    return;
  }

  let sourceResult = null;
  let usedCache = false;

  // Show cached data immediately while the network request is in-flight.
  // This eliminates the "PLEASE WAIT" delay on pages with slow APIs.
  const cachedEntry = readCache(pageDef.source);
  if (cachedEntry) {
    const cachedResult = { ...cachedEntry.payload, fetchTime: cachedEntry.timestamp, _cached: true };
    const cachedBindings = { ...( cachedResult.bindings ?? {}), _cacheIndicator: `CACHED ${formatLocalTime(cachedEntry.timestamp)}`.slice(0, 26) };
    drawData(pageDef, cachedBindings, cachedResult.fetchTime, navToken);
  }

  // Live, then the page cache, then the bundled snapshot (REQ-176). A snapshot is
  // never written to the cache and always draws its marker row (REQ-177).
  const outcome = await resolveSource({
    source: pageDef.source,
    fetchLive: () => fetchSource(pageDef.source),
    readCache,
    writeCache,
    loadSnapshot,
  });
  if (navToken !== _navToken) return; // user navigated away while fetching data

  if (outcome.origin === 'none') {
    const errPage = buildErrorPage(_currentPageNum, outcome.error ?? 'Network error');
    if (pageDef.fragment) {
      // Keep the Lost Broadcast fragment collectable even when offline.
      applyFragment(errPage.rows, pageDef.fragment);
      errPage.fragment = pageDef.fragment;
    }
    _drawn = { page: pageDef.page, resolved: errPage };
    paint(errPage, _gridEl);
    return;
  }
  sourceResult = outcome.result;
  usedCache = outcome.origin === 'cache';
  _snapshotMark = outcome.origin === 'snapshot' ? outcome.recordedAt : null;
  if (outcome.origin !== 'live') console.warn(`[main] Source "${pageDef.source}" failed (${outcome.error}); showing ${outcome.origin}`);

  // Inject CACHED indicator if using cached data
  let bindings = sourceResult.bindings ?? {};
  if (usedCache) {
    bindings = { ...bindings, _cacheIndicator: `CACHED ${formatLocalTime(sourceResult.fetchTime)}`.slice(0, 26) };
  }

  drawData(pageDef, bindings, sourceResult.fetchTime, navToken);
}

/**
 * The one way a data page is drawn (REQ-213). Records the bindings so a REVEAL
 * toggle can redraw exactly what is on screen, then draws: sub-pages for
 * __rows__ (earthquakes, air quality), map rows for __mapRows__ (ISS), or the
 * plain template. Cached pre-render and fresh render both come through here.
 */
/** The time a page shows: local, readable; the placeholder dots while there is none. The stored value stays ISO. */
function shownTime(fetchTime) {
  return fetchTime ? formatLocalTime(fetchTime) : PLACEHOLDER;
}

function drawData(pageDef, bindings, fetchTime, navToken) {
  _drawn = { page: pageDef.page, bindings, fetchTime };
  if (typeof window !== 'undefined') window._ttLastFetch = { page: pageDef.page, iso: fetchTime };
  if (bindings.__rows__) {
    renderWithSubPages(pageDef, bindings, fetchTime, navToken);
  } else {
    paint(buildDataPage(pageDef, bindings, fetchTime), _gridEl);
  }
}

/**
 * Resolve a data page without sub-pages: the plain template, or the template
 * with the rich map rows of __mapRows__ swapped in. Pure; the same input draws
 * the same page, which is what a REVEAL redraw relies on (REQ-213).
 */
function buildDataPage(pageDef, bindings, fetchTime) {
  if (bindings.__mapRows__) return buildMapRowsPage(pageDef, bindings, fetchTime);
  return resolveBindings(pageDef, {
    ...bindings,
    __rows__: undefined,
    fetchTime: shownTime(fetchTime),
  });
}

/**
 * Inject rich map row objects from __mapRows__ into the page.
 * Rows in the page whose cells string is "{{mapRowN}}" are replaced with
 * the corresponding rich row object (which may contain per-cell flash).
 */
function buildMapRowsPage(pageDef, bindings, fetchTime) {
  let mapRows;
  try {
    mapRows = typeof bindings.__mapRows__ === 'string'
      ? JSON.parse(bindings.__mapRows__)
      : bindings.__mapRows__;
  } catch (_) {
    mapRows = [];
  }

  // Build a bindings map without __mapRows__ for text substitution
  const textBindings = {};
  Object.entries(bindings).forEach(([k, v]) => {
    if (k !== '__mapRows__') textBindings[k] = v;
  });

  // Normal text-binding resolve pass
  const resolved = resolveBindings(pageDef, {
    ...textBindings,
    fetchTime: shownTime(fetchTime),
  });

  // Replace rows that originated from "{{mapRowN}}" templates with rich objects.
  if (Array.isArray(mapRows) && mapRows.length > 0) {
    const baseRows = pageDef.rows ?? [];
    baseRows.forEach((origRow, r) => {
      const tpl = typeof origRow.cells === 'string' ? origRow.cells.trim() : '';
      const match = tpl.match(/^\{\{mapRow(\d+)\}\}$/);
      if (match) {
        const mapIdx = parseInt(match[1], 10);
        const richRow = mapRows[mapIdx];
        if (richRow) {
          const fg = richRow.fg ?? 'green';
          const bg = richRow.bg ?? 'black';
          resolved.rows[r] = {
            fg,
            bg,
            doubleHeight: false,
            cells: Array.isArray(richRow.cells)
              ? enforceRowCells(richRow.cells, fg, bg)
              : enforceRowCells(richRow.cells ?? '', fg, bg),
          };
        }
      }
    });
  }

  return resolved;
}

/**
 * Split injected __rows__ into sub-pages around the "__rows__" slot of the page
 * template. Pure. Returns null when there are no rows or no slot, so the caller
 * draws the plain template instead.
 */
function layoutSubPages(pageDef, bindings) {
  let injectedRows;
  try {
    injectedRows = typeof bindings.__rows__ === 'string'
      ? JSON.parse(bindings.__rows__)
      : bindings.__rows__;
  } catch (_) {
    injectedRows = [];
  }
  if (!Array.isArray(injectedRows) || injectedRows.length === 0) return null;

  // Find the injection point in the page rows (a row whose cells is "__rows__")
  const baseRows = pageDef.rows ?? [];
  const injectionIdx = baseRows.findIndex(r =>
    typeof r.cells === 'string' && r.cells.trim() === '__rows__'
  );
  if (injectionIdx === -1) return null;

  const staticBefore = baseRows.slice(0, injectionIdx);
  // staticAfter: rows after the injection slot, skipping leading blank filler
  // rows (padding in the base template) so the data area is as large as possible.
  // The last row (fastext bar) is always kept.
  const rawAfter = baseRows.slice(injectionIdx + 1);
  function isBlankFiller(row) {
    if (typeof row.cells !== 'string') return false;
    return row.cells.trim() === '' || /^\s+$/.test(row.cells);
  }
  let firstNonBlank = rawAfter.length;
  for (let i = 0; i < rawAfter.length - 1; i++) {
    if (!isBlankFiller(rawAfter[i])) {
      firstNonBlank = i;
      break;
    }
  }
  const staticAfter = rawAfter.slice(firstNonBlank);

  // Each sub-page holds (ROWS - static rows) data rows
  const perPage = Math.max(1, ROWS - staticBefore.length - staticAfter.length);
  const subPages = [];
  for (let i = 0; i < injectedRows.length; i += perPage) {
    subPages.push(injectedRows.slice(i, i + perPage));
  }
  return { subPages, staticBefore, staticAfter };
}

function renderWithSubPages(pageDef, bindings, fetchTime, navToken) {
  const layout = layoutSubPages(pageDef, bindings);
  if (!layout) {
    // No rows or no injection slot: render the base page
    paint(buildDataPage(pageDef, bindings, fetchTime), _gridEl);
    return;
  }
  const { subPages, staticBefore, staticAfter } = layout;

  // Store sub-pages on the def for the rotation timer
  _currentPageDef = { ...pageDef, _subPages: subPages, _fetchTime: fetchTime };

  renderSubPage(subPages, _subPageIndex, pageDef, staticBefore, staticAfter, bindings, fetchTime);

  // Start rotation if more than one sub-page and not on HOLD
  if (subPages.length > 1) {
    scheduleSubPageRotation(subPages, pageDef, staticBefore, staticAfter, bindings, fetchTime, navToken);
  }
}

function renderSubPage(subPages, idx, pageDef, staticBefore, staticAfter, bindings, fetchTime) {
  const dataRows = subPages[idx] ?? [];
  const allRows = [
    ...staticBefore,
    ...dataRows,
    ...staticAfter,
  ];
  const tempDef = { ...pageDef, rows: allRows };
  const otherBindings = {};
  Object.entries(bindings).forEach(([k, v]) => {
    if (k !== '__rows__') otherBindings[k] = v;
  });
  const resolved = resolveBindings(tempDef, {
    ...otherBindings,
    fetchTime: shownTime(fetchTime),
  });
  paint(resolved, _gridEl);

  // Patch sub-page counter into header row at cols 20-23 ("1/3" right-aligned
  // to 4 chars) so the user can see which sub-page they're on.
  const total = subPages.length;
  if (total > 1) {
    const counter = `${idx + 1}/${total}`;
    // Cols 20-23 of row 0 (4 chars, right-aligned)
    const padded = counter.padStart(4, ' ');
    import('./renderer.js').then(({ patchRowText }) => {
      patchRowText(_gridEl, 0, 20, padded, 'yellow', 'black');
    });
  }
}

function scheduleSubPageRotation(subPages, pageDef, staticBefore, staticAfter, bindings, fetchTime, navToken) {
  const rotateSeconds = pageDef.subPageRotateSeconds ?? 10;

  function advance() {
    // Discard if the user has navigated away since this timer was started.
    if (navToken !== _navToken) return;
    // Check hold state dynamically
    if (window._ttHoldActive) {
      registerTimer(setTimeout(advance, rotateSeconds * 1000));
      return;
    }
    _subPageIndex = (_subPageIndex + 1) % subPages.length;
    renderSubPage(subPages, _subPageIndex, pageDef, staticBefore, staticAfter, bindings, fetchTime);
    registerTimer(setTimeout(advance, rotateSeconds * 1000));
  }

  registerTimer(setTimeout(advance, rotateSeconds * 1000));
}

/**
 * Render the current page definition (used for reveal re-renders).
 */
function renderCurrentPage(pageDef) {
  if (!pageDef) return;
  if (pageDef.view === 'lost' && _lostView) {
    if (_lostView.getMode()) {
      _lostView.refresh();
    } else {
      // e.g. reverting from a "page not found" back to 777 after leave()
      const token = _navToken;
      _lostView.show(_currentPageNum, () => token === _navToken);
    }
    return;
  }
  // A data page redraws from the bindings last drawn for it (REQ-213).
  if ((pageDef.source || pageDef.view === 'buildstatus') && _drawn && _drawn.page === pageDef.page) {
    if (_drawn.resolved) {
      paint(_drawn.resolved, _gridEl);
      return;
    }
    const { bindings, fetchTime } = _drawn;
    const layout = bindings.__rows__ ? layoutSubPages(pageDef, bindings) : null;
    if (layout) {
      _subPageIndex = Math.min(_subPageIndex, layout.subPages.length - 1);
      renderSubPage(layout.subPages, _subPageIndex, pageDef, layout.staticBefore, layout.staticAfter, bindings, fetchTime);
    } else {
      paint(buildDataPage(pageDef, bindings, fetchTime), _gridEl);
    }
    return;
  }
  const resolved = resolveBindings(pageDef, {});
  paint(resolved, _gridEl);
}

function updateHoldIndicator(active) {
  window._ttHoldActive = active;
  // Patch "HOLD" into header at cols 10-13 when active
  if (!_gridEl) return;
  if (active) {
    // Show "HOLD" in header
    import('./renderer.js').then(({ patchRowText }) => {
      patchRowText(_gridEl, 0, 6, 'HOLD', 'yellow', 'black');
    });
  } else {
    // Restore "TELE" portion
    import('./renderer.js').then(({ patchRowText }) => {
      patchRowText(_gridEl, 0, 6, 'TELETEXT LIVE', 'white', 'black');
    });
  }
}

function renderMetaPage(pageDef) {
  // Render the JSON of the last visited non-meta page
  // Stored as a module-level variable
  const targetDef = window._ttLastPageDef;
  const json = targetDef ? JSON.stringify(targetDef, null, 1) : '{"note":"no page visited yet"}';
  const lines = json.split('\n');

  const rows = [
    { fg: 'white',  bg: 'black', cells: buildHeaderRow(900) },
    { fg: 'cyan',   bg: 'black', cells: ' PAGE 900  SOURCE VIEWER              ' },
    { fg: 'white',  bg: 'black', cells: ' ' + `Page ${targetDef?.page ?? '--'}`.padEnd(39, ' ') },
    { fg: 'white',  bg: 'black', cells: isoSourceRow(window._ttLastFetch, targetDef?.page) },
  ];

  for (let i = 0; i < 18; i++) {
    rows.push({
      fg: 'green',
      bg: 'black',
      cells: (lines[i] ?? '').slice(0, 40).padEnd(40, ' '),
    });
  }

  while (rows.length < 23) {
    rows.push({ fg: 'white', bg: 'black', cells: '' });
  }
  rows.push({ fg: 'white', bg: 'black', cells: '' }); // row 23

  const pageObj = { page: 900, title: 'META', rows };
  paint(resolveBindings(pageObj, {}), _gridEl);
}

/**
 * Test seam (REQ-213): point the drawing path at a grid and a settled page, as
 * navigateTo() does once a definition has loaded.
 */
function attachDrawingForTest({ gridEl, pageDef, subPageIndex = 0 }) {
  _gridEl = gridEl;
  _currentPageNum = pageDef.page;
  _currentPageDef = pageDef;
  _drawn = null;
  _subPageIndex = subPageIndex;
  _loadedToken = _navToken;
}

/**
 * Quick ISS refresh — fetch new position, patch only changed cells.
 * Falls back to full re-render if patching fails.
 */
async function issQuickRefresh(pageDef) {
  if (_currentPageNum !== 500) return; // navigated away
  const token = _navToken; // capture before any await

  let sourceResult = null;
  try {
    sourceResult = await fetchSource('iss');
    if (token !== _navToken) return; // navigated away while fetching data
  } catch (_) {}

  if (token !== _navToken) return; // final guard

  if (sourceResult && !sourceResult.error) {
    writeCache('iss', sourceResult);
    _snapshotMark = null; // a live result replaces any snapshot on screen
    // Re-render the whole page (ISS changes all map cells anyway)
    const bindings = sourceResult.bindings ?? {};
    drawData(pageDef, bindings, sourceResult.fetchTime, token);
  }

  // Schedule next refresh only if still on this page
  if (token === _navToken) {
    registerTimer(setTimeout(() => issQuickRefresh(pageDef), 5000));
  }
}

// ── Entry point ────────────────────────────────────────────────────────

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', boot);
}

// ── Exports (for testing) ──────────────────────────────────────────────
export {
  buildLoadingPage,
  buildNotFoundPage,
  buildErrorPage,
  buildFormatErrorPage,
  revealRerenderTarget,
  buildDataPage,
  layoutSubPages,
  drawData,
  renderCurrentPage,
  attachDrawingForTest,
};
