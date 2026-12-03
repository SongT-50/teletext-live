/**
 * engine/local-time.js
 * A fetch or settlement time as the viewer reads it: "DDMon HH:MM +hh:mm" in local time
 * (18 characters), the same look as the header clock (REQ-247). Pure: no imports, no DOM.
 * The stored value stays the ISO string; only the drawing uses this.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n) => String(n).padStart(2, '0');

/**
 * "03Dec 17:26 +09:00" for an ISO time string, from the local getters and the offset in force at that moment.
 * A value that is not a time (placeholder dots, "----", text) is returned as a string unchanged; null and undefined give ''.
 */
export function formatLocalTime(value, { tzOffsetMin } = {}) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(text)) return text;
  const d = new Date(text);
  if (Number.isNaN(d.getTime())) return text;
  // With an explicit offset (minutes east of UTC) the UTC fields of the shifted time are read; without one, the viewer's zone.
  const fixed = Number.isFinite(tzOffsetMin);
  const t = fixed ? new Date(d.getTime() + tzOffsetMin * 60000) : d;
  const off = fixed ? tzOffsetMin : -d.getTimezoneOffset();
  const abs = Math.abs(off);
  const [day, mon, hh, mm] = fixed
    ? [t.getUTCDate(), t.getUTCMonth(), t.getUTCHours(), t.getUTCMinutes()]
    : [t.getDate(), t.getMonth(), t.getHours(), t.getMinutes()];
  return `${pad2(day)}${MONTHS[mon]} ${pad2(hh)}:${pad2(mm)} ` +
    `${off < 0 ? '-' : '+'}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

const ISO_UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;

/**
 * Row 3 of page 900: the full ISO fetch time of the page it describes, 40 characters.
 * Empty (spaces) for another page, no fetch yet, or a value that is not an ISO UTC time.
 */
export function isoSourceRow(last, page) {
  const ok = last && typeof last === 'object' && last.page === page && typeof last.iso === 'string' && ISO_UTC.test(last.iso);
  return (ok ? ` Fetched (ISO UTC): ${last.iso}` : '').slice(0, 40).padEnd(40, ' ');
}
