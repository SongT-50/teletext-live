/**
 * sources/auction.js
 * Daejeon Noeun wholesale market, settled auction prices (pages 620 and 621).
 *
 * The prices come from the Korea Public Data Portal (aT wholesale market settlement API), which needs a
 * secret key and cannot be called from a browser. A scheduled job (tools/fetch-auction.mjs, run by
 * .github/workflows/auction.yml) calls it with the key, adds up the rows to market totals per item and
 * commits data/auction/latest.json. This adapter reads that same-origin static file: no key, no API call.
 * (.kiro/specs/page-from-api/requirements.md, REQ-229 and REQ-235.)
 *
 * Returns bindings for both pages:
 *   headline          "SETTLED Fri 27 Nov  vs Thu 26 Nov", or "NO SETTLED DATA YET"
 *   __rows__          JSON array of item rows for page 620 (all items; the engine makes sub-pages)
 *   rise1..rise5      the five largest rises, fall1..fall5 the five largest falls (page 621)
 * fetchTime is the time the file was generated (the portal was read then); with no file it is the time of the check.
 */
import { bitmapToSextants } from '../engine/mosaic.js';

const FILE_URL = 'data/auction/latest.json';
const SOURCE_URL = 'https://apis.data.go.kr/B552845/katSale/trades';
const WIDTH = 40;
const MIN_MOVER_KG = 1000;
const BAR_PIXELS = 12; // six cells of two pixels
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const NO_DATA = 'NO SETTLED DATA YET';

// Strings are measured in code points, so a sextant character counts as one cell.
const cut = (s, n) => Array.from(s).slice(0, n).join('');
const padEnd = (s, n) => { const a = Array.from(s).slice(0, n); while (a.length < n) a.push(' '); return a.join(''); };
const padStart = (s, n) => { const a = Array.from(s).slice(-n); while (a.length < n) a.unshift(' '); return a.join(''); };
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const comma = (n) => Math.round(n).toLocaleString('en-US');

/** "Fri 27 Nov" from YYYY-MM-DD, or null. */
function dayLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.toISOString().slice(0, 10) !== iso) return null;
  return `${DAY[d.getUTCDay()]} ${m[3]} ${MON[d.getUTCMonth()]}`;
}

/** Item name in 15 columns: ASCII only (the font has no Hangul), a star marks a romanised name. */
function nameCell(it) {
  const base = (typeof it.en === 'string' && it.en.trim() ? it.en : '?').replace(/[^\x20-\x7e]/g, '?').trim();
  return padEnd(it.romanised === true ? cut(base, 14) + '*' : base, 15);
}
function priceCell(v) {
  const n = num(v);
  const s = n === null || n < 0 ? '--' : comma(n);
  return padStart(s.length > 7 ? '--' : s, 7);
}
/** Arrow and percent in 6 columns: ▲ 3.2%, ▼ 3.2%, = 0.0%, or n/a. */
function changeCell(v) {
  const n = num(v);
  if (n === null) return padStart('n/a', 6);
  const r = Math.round(n * 10) / 10 || 0;
  const mag = Math.abs(r);
  const text = mag >= 1000 ? '>999%' : mag >= 100 ? `${Math.round(mag)}%` : `${mag.toFixed(1)}%`;
  return (r > 0 ? '▲' : r < 0 ? '▼' : '=') + padStart(text, 5);
}
function tonnesCell(kg) {
  const n = num(kg);
  if (n === null || n < 0) return padStart('--', 7);
  const t = n / 1000;
  return padStart(t < 100 ? `${t.toFixed(1)}t` : `${comma(t)}t`, 7);
}
const colourOf = (v) => {
  const n = num(v);
  if (n === null) return 'white';
  const r = Math.round(n * 10) / 10 || 0;
  return r > 0 ? 'green' : r < 0 ? 'red' : 'white';
};

function itemRow(it) {
  return { fg: colourOf(it.changePct), bg: 'black', cells: padEnd(` ${nameCell(it)} ${priceCell(it.avgKrwPerKg)} ${changeCell(it.changePct)} ${tonnesCell(it.kg)}`, WIDTH) };
}

/** A bar of 1..12 pixels, full height, as six sextant cells. */
function bar(pixels) {
  const rows = Array.from({ length: 3 }, () => Array.from({ length: BAR_PIXELS }, (_, x) => (x < pixels ? 1 : 0)));
  return bitmapToSextants(rows)[0];
}
function moverRow(it, scale) {
  const px = Math.max(1, Math.min(BAR_PIXELS, Math.round((Math.abs(it.changePct) / scale) * BAR_PIXELS)));
  return padEnd(` ${nameCell(it)} ${priceCell(it.avgKrwPerKg)} ${changeCell(it.changePct)} ${bar(px)}`, WIDTH);
}

/** Five largest rises and falls among items with at least 1,000 kg on both dates. */
function movers(items) {
  const ok = items.filter((i) => num(i.changePct) !== null && (num(i.kg) ?? 0) >= MIN_MOVER_KG && (num(i.prevKg) ?? 0) >= MIN_MOVER_KG);
  const rank = (a, b) => Math.abs(b.changePct) - Math.abs(a.changePct) || (num(b.amountKrw) ?? 0) - (num(a.amountKrw) ?? 0);
  const up = ok.filter((i) => Math.round(i.changePct * 10) > 0).sort(rank).slice(0, 5);
  const down = ok.filter((i) => Math.round(i.changePct * 10) < 0).sort(rank).slice(0, 5);
  const scale = Math.max(1e-9, ...[...up, ...down].map((i) => Math.abs(i.changePct)));
  const fill = (list) => Array.from({ length: 5 }, (_, k) => (list[k] ? moverRow(list[k], scale) : padEnd(' -- none --', WIDTH)));
  return { rises: fill(up), falls: fill(down) };
}

function emptyBindings(fetchTime, bodyBytes) {
  const rows = [
    { fg: 'yellow', bg: 'black', cells: padEnd(` ${NO_DATA}`, WIDTH) },
    { fg: 'white', bg: 'black', cells: padEnd(' No auction prices file has been published', WIDTH) },
    { fg: 'white', bg: 'black', cells: padEnd(' yet. A scheduled job writes it three', WIDTH) },
    { fg: 'white', bg: 'black', cells: padEnd(' times a day once a market day is settled.', WIDTH) },
    { fg: 'white', bg: 'black', cells: padEnd(' Settlement takes about two days.', WIDTH) },
  ];
  const blank = padEnd('', WIDTH);
  const bindings = { headline: NO_DATA, __rows__: JSON.stringify(rows) };
  ['rise', 'fall'].forEach((k) => {
    for (let i = 1; i <= 5; i++) bindings[k + i] = k === 'rise' && i === 1 ? padEnd(` ${NO_DATA}`, WIDTH) : blank;
  });
  return { bindings, fetchTime, sourceUrl: SOURCE_URL, bodyBytes };
}

const now = () => new Date().toISOString().slice(0, 19) + 'Z';

export async function fetch() {
  let text;
  try {
    const res = await globalThis.fetch(FILE_URL, { signal: AbortSignal.timeout(8000), cache: 'no-cache' });
    if (res.status === 404) return emptyBindings(now(), 0);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    text = await res.text();
  } catch (err) {
    return { bindings: {}, fetchTime: null, sourceUrl: SOURCE_URL, error: `Auction file fetch failed: ${err?.message ?? err}` };
  }
  const bodyBytes = new TextEncoder().encode(text).length;
  if (text.trim() === '') return emptyBindings(now(), bodyBytes);

  let data;
  try { data = JSON.parse(text); } catch {
    return { bindings: {}, fetchTime: null, sourceUrl: SOURCE_URL, error: 'Auction file is not valid JSON' };
  }
  const settled = dayLabel(data?.settledDate);
  const items = Array.isArray(data?.items) ? data.items.filter((i) => i && typeof i === 'object') : [];
  if (!settled || items.length === 0) return emptyBindings(now(), bodyBytes);

  const compare = dayLabel(data.compareDate);
  const headline = cut(`SETTLED ${settled}  ${compare ? `vs ${compare}` : 'no earlier day'}`, WIDTH);
  const sorted = [...items].sort((a, b) => (num(b.amountKrw) ?? 0) - (num(a.amountKrw) ?? 0));
  const m = movers(sorted);
  const bindings = { headline, __rows__: JSON.stringify(sorted.map(itemRow)) };
  m.rises.forEach((r, i) => { bindings[`rise${i + 1}`] = r; });
  m.falls.forEach((r, i) => { bindings[`fall${i + 1}`] = r; });
  if (!compare) {
    bindings.rise1 = padEnd(' no earlier day to compare with', WIDTH);
    bindings.fall1 = padEnd(' -- none --', WIDTH);
  }
  const fetchTime = typeof data.generatedAt === 'string' && ISO_Z.test(data.generatedAt) ? data.generatedAt : now();
  return { bindings, fetchTime, sourceUrl: SOURCE_URL, bodyBytes };
}
