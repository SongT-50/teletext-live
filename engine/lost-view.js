/**
 * engine/lost-view.js
 * Render glue for "The Lost Broadcast" (pages 777 and 778, plus the page-100
 * index line). Builds resolved-page row objects from the pure game state in
 * lost.js and drives the page-scoped animation timers.
 *
 * No direct DOM access: main.js supplies `render`, `announce`, `setCapture`
 * and the timer functions, which keeps this module testable in Node.
 */

import {
  STATE, FRAGMENTS, FRAGMENT_COUNT, BULLETIN_SOURCES,
  staticRowCells, composeBulletin,
} from './lost.js';
import { buildHeaderRow } from './clock.js';
import { noiseSextantRow } from './mosaic.js';
import { formatLocalTime } from './local-time.js';

const COLS = 40;
const BODY_ROWS = 22; // grid rows 1..22 (row 0 = header, row 23 = Fastext)
const PANEL_COL = 2;
const PANEL_WIDTH = 36;

/** About 3 static re-randomisations per second (kept at or below the WCAG flash limit). */
export const NOISE_INTERVAL_MS = 340;
export const RESTORE_FRAME_MS = 200;
export const RESTORE_FRAMES = 15; // 15 x 200 ms = 3 s
export const BULLETIN_REFRESH_MS = 300 * 1000;
export const NO_CARRIER_MS = 1500;

// ── Pure row builders ──────────────────────────────────────────────────

/** A plain text row (string cells are padded/truncated by the renderer). */
export function textRow(text = '', fg = 'white', bg = 'black') {
  return { fg, bg, cells: String(text).padEnd(COLS, ' ').slice(0, COLS) };
}

/** Local "YYYY-MM-DD HH:MM" for an ISO timestamp. */
export function formatStamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '----/--/-- --:--';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Index-page (100) row for the hidden channel: 40 cells.
 * Locked: cyan "P777" and dots with a magenta "NO SIGNAL". Dark blue on black
 * was nearly invisible, so the quiet look comes from the short, dotted text.
 */
export function indexLostRow(state) {
  if (state === STATE.RESTORED) {
    return textRow('  P777 LAST BULLETIN ... ON AIR', 'yellow');
  }
  const text = '  P777 ......... NO SIGNAL'.padEnd(COLS, ' ');
  const signalAt = text.indexOf('NO SIGNAL');
  const cells = [...text].map((ch, i) => ({
    ch,
    fg: i >= signalAt && i < signalAt + 'NO SIGNAL'.length ? 'magenta' : 'cyan',
    bg: 'black',
  }));
  return { fg: 'cyan', bg: 'black', cells };
}

/** Mark static-noise cells so the renderer hides them from assistive technology. */
function decorate(cells) {
  return cells.map(c => ({ ...c, decor: true }));
}

/**
 * Overlay a text panel line onto a noise row (array of cells).
 * Returns a new 40-cell array.
 */
export function overlayCells(noiseCells, text, { fg = 'white', bg = 'black', flash = false } = {}) {
  const out = noiseCells.slice(0, COLS);
  const line = String(text).padEnd(PANEL_WIDTH, ' ').slice(0, PANEL_WIDTH);
  for (let i = 0; i < PANEL_WIDTH; i++) {
    out[PANEL_COL + i] = { ch: line[i], fg, bg, flash, conceal: false };
  }
  return out;
}

/** Dim palette only, so full-screen noise stays low contrast. */
const NOISE_FG = ['blue', 'blue', 'cyan'];

/**
 * One row of interference as 40 decorative cells: random 2 x 3 sextant
 * patterns (REQ-136), each sub-pixel lit with probability `pixelDensity`.
 */
export function noiseRowCells(rng = Math.random, pixelDensity = 0.5) {
  return [...noiseSextantRow(rng, pixelDensity, COLS)].map(ch => ({
    ch,
    fg: ch === ' ' ? 'blue' : NOISE_FG[Math.min(NOISE_FG.length - 1, Math.floor(rng() * NOISE_FG.length))],
    bg: 'black',
    decor: true,
  }));
}

/** Fresh array of 22 noise rows (cell arrays). `density` 1 = full static. */
export function makeNoise(rng = Math.random, density = 1) {
  return Array.from({ length: BODY_ROWS }, () => noiseRowCells(rng, 0.5 * density));
}

/**
 * A frame of the restore sweep: rows above the sweep line are clean, rows
 * below it are static that thins out as the sequence progresses.
 * @returns {Array<Array>} 22 cell arrays of 40 cells
 */
export function sweepNoise(frame, totalFrames, rng = Math.random) {
  const p = Math.min(1, Math.max(0, frame / totalFrames));
  const cleared = Math.floor(p * BODY_ROWS);
  return Array.from({ length: BODY_ROWS }, (_, r) =>
    noiseRowCells(rng, r < cleared ? 0 : 0.5 * (1 - p)));
}

/**
 * Compose a noise page with panel lines.
 * @param {Array<Array>} noise   22 cell arrays
 * @param {Array<{row:number,text:string,fg?:string,bg?:string,flash?:boolean}>} lines
 *        `row` is the absolute grid row (1..22)
 */
export function composeNoisePage(page, noise, lines, fastext, header = buildHeaderRow(page)) {
  const rows = [textRow(header)];
  for (let r = 1; r <= BODY_ROWS; r++) {
    const cells = noise[r - 1] ?? decorate(staticRowCells(() => 0.99, 0));
    const line = lines.find(l => l.row === r);
    rows.push({
      fg: 'blue', bg: 'black',
      cells: line ? overlayCells(cells, line.text, line) : cells,
    });
  }
  rows.push(textRow(''));
  return { page, title: 'LOST', fastext, rows };
}

function fragmentStatusLines(progress) {
  const status = FRAGMENTS.map(f =>
    `P${f.page} ${progress.collected.includes(f.page) ? 'FOUND ' : 'HIDDEN'}`);
  return [
    { row: 13, text: ` ${status[0]}  ${status[1]}`, fg: 'white' },
    { row: 14, text: ` ${status[2]}  ${status[3]}`, fg: 'white' },
  ];
}

export function lockedLines(progress) {
  return [
    { row: 6,  text: '', fg: 'white' },
    { row: 7,  text: '          N O   S I G N A L', fg: 'white', bg: 'red' },
    { row: 8,  text: '', fg: 'white' },
    { row: 9,  text: ' This channel went off air. Only you', fg: 'white' },
    { row: 10, text: ' can bring it back.', fg: 'white' },
    { row: 11, text: '', fg: 'white' },
    { row: 12, text: ` FRAGMENTS ${progress.count}/${progress.total}`, fg: 'yellow' },
    ...fragmentStatusLines(progress),
    { row: 15, text: '', fg: 'white' },
    { row: 16, text: ' HINT: press REVEAL (r) on the', fg: 'cyan' },
    { row: 17, text: ' live pages. Fragments hide there.', fg: 'cyan' },
    { row: 18, text: '', fg: 'white' },
  ];
}

export function tuningLines(input, noCarrier) {
  const slots = Array.from({ length: 4 }, (_, i) => input[i] ?? '_');
  return [
    { row: 6,  text: '', fg: 'white' },
    { row: 7,  text: '        SIGNAL FOUND - TUNING', fg: 'white', bg: 'blue' },
    { row: 8,  text: '', fg: 'white' },
    { row: 9,  text: ` All ${FRAGMENT_COUNT} fragments collected.`, fg: 'green' },
    { row: 10, text: ' Type the 4-digit restore code.', fg: 'white' },
    { row: 11, text: '', fg: 'white' },
    { row: 12, text: `          CODE [ ${slots.join(' ')} ]`, fg: 'yellow' },
    { row: 13, text: '', fg: 'white' },
    noCarrier
      ? { row: 14, text: '           NO CARRIER', fg: 'white', bg: 'red', flash: true }
      : { row: 14, text: ' Digits 0-9. Wrong code: no carrier.', fg: 'cyan' },
    { row: 15, text: '', fg: 'white' },
    { row: 16, text: ' RED key: leave without tuning.', fg: 'cyan' },
    { row: 17, text: '', fg: 'white' },
  ];
}

/** Last-bulletin page. `bulletin` may be null while sources are loading. */
export function buildBulletinPage(bulletin, restoredAt, header = buildHeaderRow(777)) {
  const b = bulletin ?? {
    weather: '...', earthquakes: '...', currency: '...', iss: '...', fetchTime: null,
  };
  const body = [
    textRow(header),
    { fg: 'green', bg: 'black', doubleHeight: true, cells: '   SIGNAL RESTORED'.padEnd(COLS) },
    textRow(''),
    textRow(` Restored by you: ${formatStamp(restoredAt)}`, 'yellow'),
    textRow(' LAST BULLETIN', 'cyan'),
    textRow(' ' + '-'.repeat(38), 'white'),
    textRow(' WEATHER', 'yellow'),
    textRow('  ' + b.weather, 'white'),
    textRow(''),
    textRow(' STRONGEST QUAKE, LAST 24 H', 'yellow'),
    textRow('  ' + b.earthquakes, 'white'),
    textRow(''),
    textRow(' CURRENCY', 'yellow'),
    textRow('  ' + b.currency, 'white'),
    textRow(''),
    textRow(' ISS POSITION', 'yellow'),
    textRow('  ' + b.iss, 'white'),
    textRow(''),
    textRow(' ' + '-'.repeat(38), 'white'),
    textRow(' api.open-meteo.com  earthquake.usgs.gov', 'green'),
    textRow(' api.frankfurter.dev api.wheretheiss.at', 'green'),
    textRow(` Fetched: ${b.fetchTime ? formatLocalTime(b.fetchTime) : '----'}`, 'white'),
    textRow(' GREEN 778 = reset signal (replay)', 'cyan'),
    textRow(''),
  ];
  return { page: 777, title: 'LAST BULLETIN', fastext: fastextFor('restored'), rows: body };
}

export function buildResetPage(header = buildHeaderRow(778)) {
  const rows = [
    textRow(header),
    { fg: 'cyan', bg: 'black', doubleHeight: true, cells: '   RESET SIGNAL'.padEnd(COLS) },
    textRow(''),
    textRow('  Progress cleared.', 'green'),
    textRow('  All fragments are hidden again.', 'white'),
    textRow('  The channel is off air.', 'white'),
    textRow(''),
    textRow('  Find the fragments with REVEAL', 'yellow'),
    textRow('  on pages 200 300 400 500, then', 'yellow'),
    textRow('  visit page 777.', 'yellow'),
  ];
  while (rows.length < 24) rows.push(textRow(''));
  return { page: 778, title: 'RESET SIGNAL', fastext: fastextFor('reset'), rows };
}

export function fastextFor(mode) {
  switch (mode) {
    case 'locked':   return { red: 100, green: 200, yellow: 300, cyan: 400 };
    case 'restored': return { red: 100, green: 778, yellow: null, cyan: 200 };
    case 'reset':    return { red: 100, green: 777, yellow: null, cyan: null };
    default:         return { red: 100, green: null, yellow: null, cyan: null };
  }
}

// ── Controller ─────────────────────────────────────────────────────────

/**
 * @param {Object} deps
 * @param {ReturnType<import('./lost.js').createLostGame>} deps.game
 * @param {(pageObj:Object) => void} deps.render      draws a page object
 * @param {(text:string) => void}   [deps.announce]   screen-reader live region
 * @param {(links:Object) => void}  [deps.onFastext]
 * @param {(show:boolean) => void}  [deps.onCredit]    true once the bulletin is on screen (credit line, REQ-195)
 * @param {(fn:Function|null) => void} [deps.setCapture] digit capture hook
 * @param {(id:*) => *} deps.registerTimer
 * @param {(id:*) => void} [deps.releaseTimer]
 * @param {(opts:{onSource:Function}) => Promise<Object>} deps.loadSources  calls onSource(name, result) as each source settles
 * @param {() => number} [deps.rng]
 * @param {() => boolean} [deps.reducedMotion]
 */
export function createLostView({
  game, render, announce = () => {}, onFastext = () => {}, onCredit = () => {}, setCapture = () => {},
  registerTimer, releaseTimer = () => {}, loadSources,
  rng = Math.random, reducedMotion = () => false,
}) {
  let gen = 0;            // bumped on every show()/leave(); stale callbacks bail out
  let isCurrent = () => true;
  let mode = null;        // 'locked' | 'tuning' | 'restoring' | 'restored' | 'reset' | null
  let input = '';
  let noCarrier = false;
  let noise = makeNoise(rng);
  let frame = 0;
  let bulletin = null;
  let loadedGen = -1;     // generation in which `bulletin` was last loaded
  let lastResults = null; // raw per-source results of the last finished load

  const alive = g => g === gen && isCurrent();

  function schedule(g, ms, fn) {
    const id = registerTimer(setTimeout(() => {
      releaseTimer(id);
      if (alive(g)) fn();
    }, ms));
    return id;
  }

  function present(pageObj) {
    onFastext(pageObj.fastext);
    render(pageObj);
  }

  function draw(fresh = false) {
    if (fresh) noise = makeNoise(rng);
    if (mode === 'locked') {
      present(composeNoisePage(777, noise, lockedLines(game.progress()), fastextFor('locked')));
    } else if (mode === 'tuning') {
      present(composeNoisePage(777, noise, tuningLines(input, noCarrier), fastextFor('tuning')));
    } else if (mode === 'restoring') {
      const n = sweepNoise(frame, RESTORE_FRAMES, rng);
      const pct = Math.round((frame / RESTORE_FRAMES) * 100);
      present(composeNoisePage(777, n, [
        { row: 11, text: `        SIGNAL LOCK ${String(pct).padStart(3, ' ')}%`, fg: 'white', bg: 'blue' },
      ], fastextFor('restoring')));
    } else if (mode === 'restored') {
      present(buildBulletinPage(bulletin, game.getRestoredAt() ?? new Date().toISOString()));
    } else if (mode === 'reset') {
      present(buildResetPage());
    }
  }

  function noiseLoop(g) {
    if (!alive(g) || (mode !== 'locked' && mode !== 'tuning')) return;
    draw(true);
    if (reducedMotion()) return; // one still frame
    schedule(g, NOISE_INTERVAL_MS, () => noiseLoop(g));
  }

  function onDigit(d) {
    if (mode !== 'tuning' || !isCurrent()) return false;
    if (!/^[0-9]$/.test(d)) return true;
    input += d;
    if (input.length < 4) {
      announce(`Digit ${input.length} of 4 entered.`);
      draw();
      return true;
    }
    const attempt = input;
    input = '';
    const res = game.submitCode(attempt);
    if (res.ok) {
      setCapture(null);
      startRestore();
    } else {
      noCarrier = true;
      announce('No carrier. Wrong code. Input cleared.');
      draw();
      const g = gen;
      schedule(g, NO_CARRIER_MS, () => { noCarrier = false; draw(); });
    }
    return true;
  }

  function startRestore() {
    const g = gen;
    mode = 'restoring';
    announce('Code accepted. Restoring signal.');
    loadBulletin(g); // load in parallel with the animation
    if (reducedMotion()) {
      finishRestore();
      return;
    }
    frame = 0;
    draw();
    const step = () => {
      frame += 1;
      if (frame >= RESTORE_FRAMES) { finishRestore(); return; }
      draw();
      schedule(g, RESTORE_FRAME_MS, step);
    };
    schedule(g, RESTORE_FRAME_MS, step);
  }

  function finishRestore() {
    game.finishRestore();
    mode = 'restored';
    onCredit(true);
    draw();
    announceBulletin('Signal restored.');
    // If the data arrived during the animation, its refresh was not scheduled yet.
    if (bulletin && loadedGen === gen) scheduleRefresh(gen);
  }

  function scheduleRefresh(g) {
    schedule(g, BULLETIN_REFRESH_MS, () => loadBulletin(g));
  }

  function announceBulletin(prefix) {
    if (!bulletin) { announce(`${prefix} Loading last bulletin.`); return; }
    announce(`${prefix} Last bulletin. ${bulletin.weather}. ${bulletin.earthquakes}. ${bulletin.currency}. ${bulletin.iss}.`);
  }

  async function loadBulletin(g) {
    // Lines fill in as each source answers. On a refresh the old lines stay
    // until their own source answers; on the first load they show "...".
    const partial = lastResults ? { ...lastResults } : {};
    const pending = new Set(lastResults ? [] : BULLETIN_SOURCES);
    const onSource = (name, res) => {
      if (!alive(g)) return;
      partial[name] = res;
      pending.delete(name);
      bulletin = composeBulletin(partial, [...pending]);
      if (mode === 'restored') draw();
    };
    let results = {};
    try { results = await loadSources({ onSource }); } catch (_) { results = {}; }
    if (!alive(g)) return;
    lastResults = results;
    bulletin = composeBulletin(results);
    loadedGen = g;
    if (mode === 'restored') {
      draw();
      announceBulletin('Last bulletin updated.');
      scheduleRefresh(g);
    }
  }

  return {
    /** Enter page 777 or 778. `current` returns false once navigation moved on. */
    show(page, current = () => true) {
      gen += 1;
      isCurrent = current;
      onCredit(false);
      const g = gen;
      input = '';
      noCarrier = false;
      frame = 0;
      setCapture(null);

      if (page === 778) {
        game.reset();
        bulletin = null;
        lastResults = null;
        mode = 'reset';
        draw();
        announce('Signal reset. Progress cleared. Find the fragments again with Reveal.');
        return;
      }

      let state = game.getState();
      if (state === STATE.RESTORING) { game.finishRestore(); state = game.getState(); }

      if (state === STATE.RESTORED) {
        mode = 'restored';
        onCredit(true);
        draw();
        announceBulletin('Signal restored.');
        loadBulletin(g);
      } else if (state === STATE.TUNING) {
        mode = 'tuning';
        setCapture(onDigit);
        announce('Tuning. All four fragments collected. Type the four digit restore code.');
        noiseLoop(g);
      } else {
        mode = 'locked';
        const p = game.progress();
        announce(`No signal. Fragments ${p.count} of ${p.total}. Still hidden on pages ${p.missing.join(', ') || 'none'}. Press Reveal on the live pages to uncover them.`);
        noiseLoop(g);
      }
    },

    /** Re-draw the current frame (e.g. after a reveal toggle). */
    refresh() {
      if (mode) draw();
    },

    /** Called on every navigation: drops partial input and stops callbacks. */
    leave() {
      gen += 1;
      input = '';
      noCarrier = false;
      setCapture(null);
      if (game.getState() === STATE.RESTORING) game.finishRestore();
      mode = null;
    },

    getMode() { return mode; },
    getInput() { return input; },
    /** Exposed for tests: feed a digit as if typed. */
    handleDigit: onDigit,
  };
}
