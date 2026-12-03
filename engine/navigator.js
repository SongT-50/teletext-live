/**
 * navigator.js
 * Three-digit input FSM for page navigation.
 *
 * State machine:
 *   IDLE → DIGIT1 → DIGIT2 → DIGIT3 → fires 'navigate' → IDLE
 *
 * During digit entry the header page counter displays the partial number
 * with dashes for the remaining digits (e.g. "1--", "12-").
 *
 * Key bindings:
 *   Digits 0–9       → page entry
 *   F1 / red button  → fastext red
 *   F2 / green btn   → fastext green
 *   F3 / yellow btn  → fastext yellow
 *   F4 / cyan btn    → fastext cyan
 *   h                HOLD toggle (browser keys such as reload are never captured)
 *   r                REVEAL toggle
 *
 * Emits CustomEvents on `window`:
 *   navigate     { detail: { page: number } }
 *   hold-change  { detail: { active: boolean } }
 *   reveal-change { detail: { active: boolean } }
 *   fastext      { detail: { colour: string } }
 *   header-preview { detail: { text: string } }  — partial number during entry
 */

import { patchRowText } from './renderer.js';

const COLS = 40;
// Column positions of the page counter in the header row (0-indexed)
// In our header format "P{NNN}  TELETEXT LIVE  {NNN}  DDMon HH:MM:SS"
// The page number appears at cols 1-3 (after "P") and again at cols 21-23.
// Navigator updates the right-hand copy at cols 21-23 during digit entry.
const HEADER_PAGE_COL = 21; // start of sub-page counter

let _gridEl = null;
let _currentPage = 100;
let _digits = [];
let _holdActive = false;
let _revealActive = false;
/** Optional page-specific digit handler; return true to consume the digit. */
let _digitCapture = null;
let _currentFastext = { red: null, green: null, yellow: null, cyan: null };

/**
 * Map fastext colour to F-key index (F1=red, F2=green, F3=yellow, F4=cyan).
 */
const FASTEXT_KEYS = ['red', 'green', 'yellow', 'cyan'];

/**
 * Display the partial page number in the header during digit entry.
 * Shows entered digits plus dashes for the remaining.
 * e.g. after "1" → "1--", after "12" → "12-"
 */
function showPartialPage() {
  if (!_gridEl) return;
  const partial = _digits.join('').padEnd(3, '-');
  patchRowText(_gridEl, 0, HEADER_PAGE_COL, partial, 'cyan', 'black');
}

/**
 * Restore the confirmed page number to the header.
 */
function restorePageInHeader(pageNum) {
  if (!_gridEl) return;
  const pn = String(pageNum).padStart(3, '0');
  patchRowText(_gridEl, 0, HEADER_PAGE_COL, pn, 'white', 'black');
}

/**
 * Handle a single digit input.
 */
function handleDigit(d) {
  if (_digitCapture && _digitCapture(String(d)) === true) return;
  _digits.push(d);
  showPartialPage();

  if (_digits.length === 3) {
    const page = parseInt(_digits.join(''), 10);
    _digits = [];
    window.dispatchEvent(new CustomEvent('navigate', { detail: { page } }));
  }
}

/**
 * Process a keyboard event.
 * @param {KeyboardEvent} e
 */
function onKeyDown(e) {
  // Ignore if modifier keys are held (allow normal browser shortcuts)
  if (e.ctrlKey || e.altKey || e.metaKey) return;

  if (e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    handleDigit(e.key);
    return;
  }

  switch (e.key) {
    case 'F1': e.preventDefault(); fireFastext('red');    break;
    case 'F2': e.preventDefault(); fireFastext('green');  break;
    case 'F3': e.preventDefault(); fireFastext('yellow'); break;
    case 'F4': e.preventDefault(); fireFastext('cyan');   break;
    case 'h':
    case 'H':
      e.preventDefault();
      toggleHold();
      break;
    case 'r':
    case 'R':
      e.preventDefault();
      toggleReveal();
      break;
  }
}

function fireFastext(colour) {
  const page = _currentFastext[colour];
  if (page != null) {
    window.dispatchEvent(new CustomEvent('navigate', { detail: { page } }));
  }
  window.dispatchEvent(new CustomEvent('fastext', { detail: { colour } }));
}

function toggleHold() {
  _holdActive = !_holdActive;
  window.dispatchEvent(new CustomEvent('hold-change', { detail: { active: _holdActive } }));
  updateHoldButton();
}

function toggleReveal() {
  _revealActive = !_revealActive;
  window.dispatchEvent(new CustomEvent('reveal-change', { detail: { active: _revealActive } }));
  updateRevealButton();
}

function updateHoldButton() {
  const btn = document.getElementById('btn-hold');
  if (btn) btn.classList.toggle('active', _holdActive);
}

function updateRevealButton() {
  const btn = document.getElementById('btn-reveal');
  if (btn) btn.classList.toggle('active', _revealActive);
}

/**
 * Wire on-screen digit buttons.
 */
function wireKeypad() {
  document.querySelectorAll('.tt-digit').forEach(btn => {
    btn.addEventListener('click', () => handleDigit(btn.dataset.digit));
    btn.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleDigit(btn.dataset.digit);
      }
    });
  });

  const holdBtn = document.getElementById('btn-hold');
  if (holdBtn) {
    holdBtn.addEventListener('click', toggleHold);
    holdBtn.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleHold(); }
    });
  }

  const revealBtn = document.getElementById('btn-reveal');
  if (revealBtn) {
    revealBtn.addEventListener('click', toggleReveal);
    revealBtn.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleReveal(); }
    });
  }

  // Fastext on-screen keys
  document.querySelectorAll('.tt-fastext-key').forEach(btn => {
    const colour = btn.id.replace('fastext-', '');
    btn.addEventListener('click', () => fireFastext(colour));
    btn.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fireFastext(colour); }
    });
  });
}

/**
 * Update the fastext link map so button presses navigate correctly.
 * @param {{ red, green, yellow, cyan }} fastext
 */
export function updateFastextLinks(fastext) {
  _currentFastext = { red: null, green: null, yellow: null, cyan: null, ...fastext };

  // Update on-screen button labels
  FASTEXT_KEYS.forEach(colour => {
    const btn = document.getElementById(`fastext-${colour}`);
    if (!btn) return;
    const target = _currentFastext[colour];
    if (target != null) {
      btn.textContent = `${colour.toUpperCase()} ${target}`;
      btn.disabled = false;
      btn.style.opacity = '';
    } else {
      btn.textContent = colour.toUpperCase();
      btn.disabled = true;
      btn.style.opacity = '0.3';
    }
  });
}

/**
 * Install (or clear with null) a handler that sees every digit before the
 * three-digit page FSM. Installing or clearing discards partial page input.
 * @param {((digit:string) => boolean)|null} fn
 */
export function setDigitCapture(fn) {
  _digitCapture = typeof fn === 'function' ? fn : null;
  _digits = [];
}

/**
 * Set the confirmed current page number (used to restore header after partial entry).
 * @param {number} page
 */
export function setCurrentPage(page) {
  _currentPage = page;
  restorePageInHeader(page);
}

/**
 * Initialise the navigator. Call once on boot.
 * @param {Element} gridEl - the #tt-grid element, used for header patching
 */
export function initNavigator(gridEl) {
  _gridEl = gridEl;
  window.addEventListener('keydown', onKeyDown);
  wireKeypad();
}

export function getHoldActive()   { return _holdActive; }
export function getRevealActive() { return _revealActive; }
