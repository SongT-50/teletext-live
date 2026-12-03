/**
 * clock.js
 * Exports startClock(gridEl). Updates only the time and date cells in row 0
 * every second, using requestAnimationFrame gated by a 1 s threshold.
 *
 * Row 0 format (40 chars):
 *   P100  TELETEXT LIVE  NNN Weekday DD Mon HH:MM:SS
 *   0123456789012345678901234567890123456789
 *
 * The clock owns columns 24–39 of row 0 (date + time fields).
 * Column positions:
 *   24–30  Weekday (7 chars, e.g. "Monday " or "Tuesday")
 *   31–32  DD (2 chars)
 *   33     space
 *   34–36  Mon (3 chars)
 *   37     space
 *   38–45  HH:MM:SS (8 chars) → cols 32–39
 *
 * Actual layout (counted from 0):
 *   Col 0-3:   "P100" (page number, managed by navigator)
 *   Col 4-16:  "  TELETEXT LIVE" (service name)
 *   Col 17-19: " " + 3-digit page number (managed by navigator)
 *   Col 20:    " "
 *   Col 21-27: Weekday (padded to 7)
 *   Col 28-29: DD
 *   Col 30:    " "
 *   Col 31-33: Mon
 *   Col 34:    " "
 *   Col 35-42: HH:MM:SS  → but we only have cols 35-39 (5 chars) so pack
 *
 * Re-examining: 40 columns total:
 *   "P100  TELETEXT LIVE  100 Mon DD Mon HH:MM:SS"
 *    0         1         2         3         4
 *    0123456789012345678901234567890123456789
 *
 * Actual target layout:
 *   P{NNN}  TELETEXT LIVE  {NNN} {Day} {DD} {Mon} {HH:MM:SS}
 *
 * Let's define a fixed 40-char format and determine column positions:
 *   "P100  TELETEXT LIVE  100 Fri 31 Oct HH:MM:SS"
 *    P 1 0 0 _ _ T E L E T E X T _ L I V E _ _ 1 0 0 _ F r i _ 3 1 _ O c t _ H H : M M : S S
 *    0 1 2 3 4 5 6 7 8 9 ...
 *
 * Let me count carefully:
 *   "P100  TELETEXT LIVE  100 Fri 31 Oct HH:MM:SS"
 *    P=0, 1=1, 0=2, 0=3, ' '=4, ' '=5,
 *    T=6, E=7, L=8, E=9, T=10, E=11, X=12, T=13, ' '=14, L=15, I=16, V=17, E=18, ' '=19, ' '=20,
 *    1=21, 0=22, 0=23, ' '=24,
 *    F=25, r=26, i=27, ' '=28,
 *    3=29, 1=30, ' '=31,
 *    O=32, c=33, t=34, ' '=35,
 *    H=36, H=37, :=38, M=39
 *
 * That's 40 chars but time is cut off at "HH:M". That doesn't work.
 * Let's use a 3-letter day abbreviation and tighter spacing:
 *
 *   "P100  TELETEXT LIVE  100 Fri 31 Oct 21:00:00"
 *    0         1         2         3
 *    0123456789012345678901234567890123456789
 *
 *   P=0,1=1,0=2,0=3,' '=4,' '=5,T=6,E=7,L=8,E=9,T=10,E=11,X=12,T=13,' '=14,L=15,I=16,V=17,E=18,' '=19,' '=20
 *   1=21,0=22,0=23,' '=24,F=25,r=26,i=27,' '=28,3=29,1=30,' '=31,O=32,c=33,t=34,' '=35
 *   2=36,1=37,:=38,0=39   -- time still cut off
 *
 * Design says: "P<NNN>  TELETEXT LIVE  <NNN> <Weekday DD Mon> <HH:MM:SS>"
 * Let's count that exact string with real values:
 *   "P100  TELETEXT LIVE  100 Fri 31 Oct 21:00:00"
 * Length: let me count manually:
 *   P100  TELETEXT LIVE  100 Fri 31 Oct 21:00:00
 *   1234567890123456789012345678901234567890
 *   P=1,1=2,0=3,0=4,sp=5,sp=6,T=7,E=8,L=9,E=10,T=11,E=12,X=13,T=14,sp=15,L=16,I=17,V=18,E=19,sp=20,sp=21
 *   1=22,0=23,0=24,sp=25,F=26,r=27,i=28,sp=29,3=30,1=31,sp=32,O=33,c=34,t=35,sp=36,2=37,1=38,:=39,0=40,0=41,:=42,0=43,0=44
 * That's 44 characters! Too long.
 *
 * We need to fit in 40. Use short day (3 chars), no space between month and time:
 *   "P100  TELETEXT LIVE  100 Fri 31 Oct 21:00"  → 42 chars, still too long
 *
 * Solution: drop the repeating page number after the title, or abbreviate.
 * Looking at the design more carefully - "P<NNN>  TELETEXT LIVE  <NNN> <Weekday DD Mon> <HH:MM:SS>"
 * The second <NNN> is the sub-page indicator. Let's use a compact date:
 *   "P100  TELETEXT LIVE  1/1 Fri 31 Oct 21:00:00"  → still too long
 *
 * A broadcast header used: "P100  SERVICE  100 Fri 31 Oct 21:00:00"
 *   P=1,1=2,0=3,0=4,sp=5,sp=6,C=7,E=8,E=9,F=10,A=11,X=12,sp=13,sp=14,1=15,0=16,0=17,sp=18,
 *   F=19,r=20,i=21,sp=22,3=23,1=24,sp=25,O=26,c=27,t=28,sp=29,2=30,1=31,:=32,0=33,0=34,:=35,0=36,0=37
 *   = 37 chars. We have "TELETEXT LIVE" (13 chars) vs a 6-char service name, so +7.
 *   37 + 7 = 44. Still doesn't fit.
 *
 * Final approach: fit into 40 exactly:
 *   "P100  TELETEXT LIVE  100 31Oct 21:00:00"
 *    P100  TELETEXT LIVE  100 31Oct 21:00:00
 *    1234567890123456789012345678901234567890
 *   Count: P=1,1=2,0=3,0=4,sp=5,sp=6,T=7,E=8,L=9,E=10,T=11,E=12,X=13,T=14,sp=15,L=16,I=17,V=18,E=19,sp=20,sp=21
 *          1=22,0=23,0=24,sp=25,3=26,1=27,O=28,c=29,t=30,sp=31,2=32,1=33,:=34,0=35,0=36,:=37,0=38,0=39 = 39 chars. Need 1 more space.
 *
 * "P100  TELETEXT LIVE  100  31Oct 21:00:00" = 40? Let me count:
 *    P100  TELETEXT LIVE  100  31Oct 21:00:00
 *    1234567890123456789012345678901234567890
 *    P=1 1=2 0=3 0=4 ' '=5 ' '=6 T=7 E=8 L=9 E=10 T=11 E=12 X=13 T=14 ' '=15 L=16 I=17 V=18 E=19 ' '=20 ' '=21
 *    1=22 0=23 0=24 ' '=25 ' '=26 3=27 1=28 O=29 c=30 t=31 ' '=32 2=33 1=34 :=35 0=36 0=37 :=38 0=39 0=40 = exactly 40!
 *
 * So header format: "P{NNN}  TELETEXT LIVE  {NNN}  {DD}{Mon} {HH}:{MM}:{SS}"
 *
 * Column positions (0-indexed):
 *   0-3:   "P" + page number (4 chars)
 *   4-5:   "  "
 *   6-18:  "TELETEXT LIVE" (13 chars)
 *   19-20: "  "
 *   21-23: sub-page number (3 chars)
 *   24-25: "  "
 *   26-27: DD (2 chars)
 *   28-30: Mon (3 chars)
 *   31:    " "
 *   32-33: HH
 *   34:    ":"
 *   35-36: MM
 *   37:    ":"
 *   38-39: SS
 */

import { patchRowText } from './renderer.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad2(n) { return String(n).padStart(2, '0'); }

/**
 * Build the date/time segment (cols 26–39, 14 chars):
 *   "DDMon HH:MM:SS"
 *   e.g. "31Oct 21:00:00"
 */
function buildDateTimeSegment(now) {
  const dd  = pad2(now.getDate());
  const mon = MONTHS[now.getMonth()];
  const hh  = pad2(now.getHours());
  const mm  = pad2(now.getMinutes());
  const ss  = pad2(now.getSeconds());
  return `${dd}${mon} ${hh}:${mm}:${ss}`;
}

/**
 * Start the clock.
 * @param {Element} gridEl - the #tt-grid container element
 * @returns {Function} stop — call to cancel the clock
 */
export function startClock(gridEl) {
  let lastSecond = -1;
  let rafId;
  let stopped = false;

  function tick(ts) {
    if (stopped) return;
    const now = new Date();
    const sec = now.getSeconds();
    if (sec !== lastSecond) {
      lastSecond = sec;
      patchRowText(gridEl, 0, 26, buildDateTimeSegment(now), 'white', 'black');
    }
    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  return function stop() {
    stopped = true;
    if (rafId !== undefined) cancelAnimationFrame(rafId);
  };
}

/**
 * Build the full 40-char header string for a given page number.
 * Used by main.js when constructing the initial page object.
 *
 * @param {number|string} pageNum
 * @returns {string} exactly 40 characters
 */
export function buildHeaderRow(pageNum) {
  const pn = String(pageNum).padStart(3, '0');
  const now = new Date();
  const dateTime = buildDateTimeSegment(now);
  // "P{NNN}  TELETEXT LIVE  {NNN}  {DDMon HH:MM:SS}"
  //  0-3     4-5  6-18       19-20  21-23  24-25  26-39
  const header = `P${pn}  TELETEXT LIVE  ${pn}  ${dateTime}`;
  return header.padEnd(40, ' ').slice(0, 40);
}
