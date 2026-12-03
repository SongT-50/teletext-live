/**
 * engine/display.js
 * Display options from the URL and storage (REQ-144, REQ-146). Pure: callers
 * pass `location.search` and the stored value; main.js applies the result.
 *
 *   ?crt=0 / ?crt=1   CRT overlay off / on for this visit (not stored)
 *   ?kiosk=1          unattended display mode
 */

/** localStorage key holding the visitor's CRT choice: "1" or "0". */
export const CRT_KEY = 'ttl.crt.v1';

/**
 * @param {string} search  e.g. location.search ("?crt=0&kiosk=1")
 * @returns {{ crt: boolean|null, kiosk: boolean }}
 */
export function parseDisplayOptions(search = '') {
  const params = new URLSearchParams(String(search).replace(/^\?/, ''));
  const crtRaw = params.get('crt');
  const crt = crtRaw === '0' ? false : crtRaw === '1' ? true : null;
  return { crt, kiosk: params.get('kiosk') === '1' };
}

/**
 * The URL value wins, then the stored choice, then the default (on).
 * @param {{ param: boolean|null, stored: string|null }} input
 * @returns {boolean}
 */
export function resolveCrt({ param = null, stored = null } = {}) {
  if (param === true || param === false) return param;
  if (stored === '0') return false;
  if (stored === '1') return true;
  return true;
}
