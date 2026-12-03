/**
 * engine/caption.js
 * Caption strip text and the "next page" label for kiosk mode (REQ-207 to REQ-210).
 * Pure: no DOM, no imports. main.js writes the results with textContent only.
 *
 *   ?kiosk=1&caption=<text>   replaces the default caption (plain text, 120 code points at most)
 */

export const DEFAULT_CAPTION = 'Live public data, 1980s teletext style - pages turn by themselves - no login, no ads, no tracking';
export const CAPTION_MAX = 120;
/** Longest page title in the "next:" label, in code points. */
const TITLE_MAX = 24;

// C0 and C1 controls; bidirectional marks, embeddings, overrides and isolates (they can reorder text visually).
const CONTROLS = /[\u0000-\u001F\u007F-\u009F]/g;
const BIDI = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * @param {string|null|undefined} search  e.g. location.search
 * @returns {string} the operator's caption, cleaned, or DEFAULT_CAPTION
 */
export function parseCaption(search) {
  let raw = null;
  try {
    raw = new URLSearchParams(String(search ?? '').replace(/^\?/, '')).get('caption');
  } catch (_) { /* unreachable for strings; keep the default */ }
  if (raw === null) return DEFAULT_CAPTION;
  const clean = raw
    .replace(CONTROLS, '')
    .replace(BIDI, '')
    .replace(/\s+/g, ' ')
    .trim();
  const capped = Array.from(clean).slice(0, CAPTION_MAX).join('').trim();
  return capped === '' ? DEFAULT_CAPTION : capped;
}

/**
 * "next: 300 EARTHQUAKES in 12 s". Seconds round up and never go below 0.
 * @param {{ page: number, title?: string|null, seconds: number }} p
 * @returns {string}
 */
export function nextLabel({ page, title, seconds }) {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
  const t = title ? Array.from(String(title).toUpperCase()).slice(0, TITLE_MAX).join('').trim() : '';
  return `next: ${page}${t ? ' ' + t : ''} in ${s} s`;
}
