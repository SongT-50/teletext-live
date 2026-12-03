#!/usr/bin/env node
// Dev/CI tool (Node built-ins only, never loaded by the site): turn the aT wholesale market
// settlement rows of the Daejeon Noeun market into one small static file of market totals per item.
//
//   DATA_GO_KR_API_KEY=... node tools/fetch-auction.mjs [--out data/auction/latest.json] [--days 12]
//   DATA_GO_KR_API_KEY=... node tools/fetch-auction.mjs --date 2026-11-27     (prints a table, writes nothing)
//
// The key comes from the environment variable only. It is never read from a file, never printed,
// never written, and it is removed from every error text (REQ-230).
// Exit codes: 0 written or unchanged, 2 no settled date in range (previous file kept), 3 API or key error.
// Rules: .kiro/specs/page-from-api/requirements.md, "Rules round 3", REQ-229 to REQ-234.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const API_URL = 'https://apis.data.go.kr/B552845/katSale/trades';
export const MARKET_CODE = '250003'; // Daejeon Noeun
export const MARKET_NAME = 'Daejeon Noeun';
export const SOURCE_LINE = 'Korea Public Data Portal (data.go.kr), aT wholesale market settlement API, Daejeon Noeun';
// The two produce auction houses of market 250003 (corp_cd as the public API returns it). Rows of any other
// house are ignored: the fisheries house also reports rows under a produce class (REQ-243).
export const PRODUCE_HOUSES = Object.freeze(['25000301', '25000302']);
const DATE_TABLE_ITEMS = 15;
const DEFAULTS = { out: 'data/auction/latest.json', days: 12 };
const MAX_KRW_PER_KG = 100_000;
const REQUEST_TIMEOUT_MS = 30_000;

// ---- reading the API body ---------------------------------------------------

/** A number from a number or a numeric string (commas allowed); NaN for anything else. */
export function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  const s = v.replace(/,/g, '').trim();
  if (s === '') return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isRowLike = (v) => isObj(v) && ('totprc' in v || 'corp_cd' in v || 'gds_mclsf_nm' in v);

/** The array of row objects, wherever it sits in the envelope (a single row object is wrapped); null if none. */
export function findRows(body) {
  const visit = (v) => {
    if (Array.isArray(v)) {
      if (v.length && v.every(isObj) && v.some(isRowLike)) return v;
      for (const x of v) { const r = visit(x); if (r) return r; }
      return null;
    }
    if (isObj(v)) {
      if (isRowLike(v)) return [v];
      for (const x of Object.values(v)) { const r = visit(x); if (r) return r; }
    }
    return null;
  };
  return visit(body);
}

function findKey(body, names) {
  const seen = [];
  const visit = (v) => {
    if (!isObj(v) && !Array.isArray(v)) return undefined;
    if (seen.includes(v)) return undefined;
    seen.push(v);
    if (isObj(v)) for (const n of names) if (n in v && !isObj(v[n]) && !Array.isArray(v[n])) return v[n];
    for (const x of Object.values(v)) { const r = visit(x); if (r !== undefined) return r; }
    return undefined;
  };
  return visit(body);
}

const OK_CODES = new Set(['00', '0', '000', 'INFO-000', 'NORMAL_CODE']);

/**
 * Tell rows, an empty day and an error apart. An unknown shape is an error, never an empty day.
 * @returns {{kind:'rows', rows:Object[]}|{kind:'empty'}|{kind:'error', message:string}}
 */
export function classifyBody(body) {
  if (typeof body === 'string') {
    const m = /<(?:returnAuthMsg|errMsg|resultMsg)>([^<]*)</.exec(body);
    return { kind: 'error', message: `API answered with a non-JSON body${m ? ': ' + m[1] : ''}` };
  }
  if (!isObj(body) && !Array.isArray(body)) return { kind: 'error', message: 'API answered with no usable body' };
  const rows = findRows(body);
  const total = toNumber(findKey(body, ['totalCount', 'total_count', 'matchCount']));
  const code = findKey(body, ['resultCode', 'returnReasonCode', 'result_code']);
  const msg = findKey(body, ['resultMsg', 'returnAuthMsg', 'result_msg', 'msg', 'message']);
  const rawCode = findKey(body, ['code']);
  const codeBad = code !== undefined && !OK_CODES.has(String(code).trim());
  const plainBad = rawCode !== undefined && Number(rawCode) < 0;
  if (codeBad || plainBad) {
    return { kind: 'error', message: `API error ${code ?? rawCode}${msg ? ': ' + msg : ''}` };
  }
  if (rows && rows.length) {
    if (Number.isFinite(total) && rows.length < total) {
      return { kind: 'error', message: `incomplete answer: ${rows.length} of ${total} rows` };
    }
    return { kind: 'rows', rows };
  }
  if (Number.isFinite(total) && total > 0) return { kind: 'error', message: `answer holds no rows although the total count is ${total}` };
  if (total === 0 || (code !== undefined && OK_CODES.has(String(code).trim()))) return { kind: 'empty' };
  return { kind: 'error', message: 'unrecognised answer (no rows, no success marker)' };
}

// ---- filter and aggregation ---------------------------------------------------

/**
 * One API row to the numbers the tool needs, or null when the row is not produce or is unusable (REQ-232).
 * high/low are per kg and null when the row has no usable package weight.
 */
export function keepRow(r) {
  if (!isObj(r)) return null;
  const corp = String(r.corp_cd ?? '').trim();
  if (!PRODUCE_HOUSES.includes(corp)) return null;
  const cls = String(r.gds_lclsf_nm ?? '');
  if (cls.includes('수산') || cls.includes('축산')) return null;
  const item = String(r.gds_mclsf_nm ?? '').trim();
  if (!item) return null;
  const kg = toNumber(r.unit_tot_qty);
  const krw = toNumber(r.totprc);
  if (!(kg > 0) || !(krw > 0)) return null;
  if (krw / kg > MAX_KRW_PER_KG) return null;
  const q = toNumber(r.unit_qty);
  const hg = toNumber(r.hgprc);
  const lw = toNumber(r.lwprc);
  return {
    corp,
    item,
    kg,
    krw,
    high: q > 0 && hg > 0 ? hg / q : null,
    low: q > 0 && lw > 0 ? lw / q : null,
  };
}

/** Market totals of one day: { rows kept, houses (distinct corp_cd among kept rows), items: Map }. Rows are not kept. */
export function aggregateDay(rawRows) {
  const items = new Map();
  const houses = new Set();
  let rows = 0;
  for (const raw of rawRows ?? []) {
    const k = keepRow(raw);
    if (!k) continue;
    rows++;
    if (k.corp) houses.add(k.corp);
    const a = items.get(k.item) ?? { rows: 0, kg: 0, krw: 0, high: null, low: null };
    a.rows++;
    a.kg += k.kg;
    a.krw += k.krw;
    if (k.high !== null) a.high = a.high === null ? k.high : Math.max(a.high, k.high);
    if (k.low !== null) a.low = a.low === null ? k.low : Math.min(a.low, k.low);
    items.set(k.item, a);
  }
  return { rows, houses: houses.size, items };
}

// ---- dates ----------------------------------------------------------------------

/** Today's date in Korea (UTC+9, no daylight saving) as YYYY-MM-DD. */
export function koreaToday(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** `today` and the `n` days before it, newest first. */
export function datesBack(today, n) {
  const [y, m, d] = today.split('-').map(Number);
  return Array.from({ length: n + 1 }, (_, i) => new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
}

/** From days newest first: the newest day with two houses, and the next older one with two houses. */
export function pickDates(days) {
  const ok = days.filter((d) => d.houses >= 2);
  return { settled: ok[0] ?? null, compare: ok[1] ?? null };
}

// ---- names ----------------------------------------------------------------------

const INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const MEDIAL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
// Final consonant by index (jongseong order), as written at the end of a word or before a consonant.
const CODA = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
// Before a syllable that starts with the silent initial: [what stays as a final, what moves to the next syllable].
const LIAISON = [null, ['', 'g'], ['', 'kk'], ['k', 's'], ['', 'n'], ['n', 'j'], ['n', ''], ['', 'd'], ['', 'r'], ['l', 'g'], ['l', 'm'], ['l', 'b'], ['l', 's'], ['l', 't'], ['l', 'p'], ['l', ''], ['', 'm'], ['', 'b'], ['p', 's'], ['', 's'], ['', 'ss'], null, ['', 'j'], ['', 'ch'], ['', 'k'], ['', 't'], ['', 'p'], ['', '']];

/**
 * Revised Romanization of the written letters of a name (a transliteration, not a translation).
 * Hangul syllables become ASCII; a final consonant before a silent initial moves to the next syllable
 * (먹을 meogeul); no other sound change is applied. ASCII letters, digits and hyphens pass through,
 * every other character becomes a space. Title Case. Never throws; an empty result is "Unnamed".
 */
export function romanise(text) {
  const chars = Array.from(String(text ?? ''));
  const syl = (ch) => { const c = ch.codePointAt(0) - 0xac00; return c >= 0 && c < 11172 ? { i: Math.floor(c / 588), m: Math.floor((c % 588) / 28), f: c % 28 } : null; };
  let out = '';
  let carry = ''; // a final consonant moved onto the next syllable's silent initial
  for (let p = 0; p < chars.length; p++) {
    const s = syl(chars[p]);
    if (!s) { carry = ''; out += /^[A-Za-z0-9-]$/.test(chars[p]) ? chars[p] : ' '; continue; }
    const next = chars[p + 1] ? syl(chars[p + 1]) : null;
    const liaise = s.f !== 0 && next !== null && next.i === 11 && LIAISON[s.f] !== null;
    out += (s.i === 11 ? carry : INITIAL[s.i]) + MEDIAL[s.m] + (liaise ? LIAISON[s.f][0] : CODA[s.f]);
    carry = liaise ? LIAISON[s.f][1] : '';
  }
  return titleCase(out);
}

function titleCase(s) {
  const t = s.replace(/\s+/g, ' ').trim();
  if (!t) return 'Unnamed';
  return t.split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** { en, romanised } for an item name: the reviewed English name, else the romanisation. */
export function englishName(ko, names) {
  const reviewed = names?.reviewed;
  if (reviewed && Object.hasOwn(reviewed, ko) && typeof reviewed[ko] === 'string' && reviewed[ko]) return { en: reviewed[ko], romanised: false };
  return { en: romanise(ko), romanised: true };
}

// ---- key handling ------------------------------------------------------------------

/** Remove the key (raw, percent-encoded, decoded) and any serviceKey=... from a text. */
export function redact(text, key) {
  let s = String(text ?? '');
  const forms = new Set();
  const k = String(key ?? '').trim();
  if (k) {
    forms.add(k);
    forms.add(encodeURIComponent(k));
    try { forms.add(decodeURIComponent(k)); } catch { /* not percent-encoded */ }
  }
  for (const f of [...forms].sort((a, b) => b.length - a.length)) if (f) s = s.split(f).join('[REDACTED]');
  return s.replace(/serviceKey=[^&\s"']*/gi, 'serviceKey=[REDACTED]');
}

// ---- output ------------------------------------------------------------------------

const round1 = (x) => Math.round(x * 10) / 10 || 0;
const pct = (now, before) => (before > 0 ? round1((now / before - 1) * 100) : null);

/** The file content (REQ-233): market totals per item, nothing else. */
export function buildOutput({ settled, compare, names, now }) {
  const items = [];
  for (const [ko, a] of settled.items) {
    const prev = compare?.items.get(ko) ?? null;
    const avg = a.krw / a.kg;
    const { en, romanised } = englishName(ko, names);
    items.push({
      ko,
      en,
      romanised,
      avgKrwPerKg: Math.round(avg),
      highKrwPerKg: a.high === null ? null : Math.round(a.high),
      lowKrwPerKg: a.low === null ? null : Math.round(a.low),
      kg: Math.round(a.kg),
      prevKg: prev ? Math.round(prev.kg) : null,
      amountKrw: Math.round(a.krw),
      changePct: prev ? pct(avg, prev.krw / prev.kg) : null,
      kgChangePct: prev ? pct(a.kg, prev.kg) : null,
    });
  }
  items.sort((x, y) => y.amountKrw - x.amountKrw || (x.ko < y.ko ? -1 : x.ko > y.ko ? 1 : 0));
  return {
    schema: 1,
    market: MARKET_NAME,
    settledDate: settled.date,
    compareDate: compare?.date ?? null,
    generatedAt: now.toISOString().slice(0, 19) + 'Z',
    source: SOURCE_LINE,
    counts: { rows: settled.rows, items: items.length },
    items,
  };
}

const withoutStamp = (o) => { const c = { ...o }; delete c.generatedAt; return JSON.stringify(c); };

// ---- the run -----------------------------------------------------------------------

class ToolError extends Error {}

function parseArgs(argv) {
  const o = { out: null, days: DEFAULTS.days, date: null, names: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { if (i + 1 >= argv.length) throw new ToolError(`${a} needs a value`); return argv[++i]; };
    if (a === '--out') o.out = val();
    else if (a === '--names') o.names = val();
    else if (a === '--date') o.date = val();
    else if (a === '--days') {
      const n = Number(val());
      if (!Number.isInteger(n) || n < 0 || n > 60) throw new ToolError('--days must be a whole number from 0 to 60');
      o.days = n;
    } else throw new ToolError(`unknown option ${a}`);
  }
  if (o.date !== null) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(o.date);
    const ok = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === o.date;
    if (!ok) throw new ToolError('--date must be a real date as YYYY-MM-DD');
  }
  return o;
}

/**
 * The whole command, with everything it touches injected.
 * @returns {Promise<number>} the exit code
 */
export async function run({ argv = [], env = {}, fetchImpl = globalThis.fetch, now = new Date(), stdout = (s) => process.stdout.write(s), stderr = (s) => process.stderr.write(s) } = {}) {
  const key = String(env.DATA_GO_KR_API_KEY ?? '').trim();
  const say = (s) => stdout(s + '\n');
  const fail = (s) => stderr(redact(s, key) + '\n');
  let opts;
  try { opts = parseArgs(argv); } catch (e) {
    fail(`usage error: ${e.message}\nusage: node tools/fetch-auction.mjs [--out FILE] [--days N] [--date YYYY-MM-DD]`);
    return 1;
  }
  if (!key) {
    fail('DATA_GO_KR_API_KEY is not set. Put the portal key in that environment variable (a repository secret in CI); the tool reads no file.');
    return 3;
  }
  const outFile = resolve(opts.out ?? join(ROOT, DEFAULTS.out));
  const namesFile = resolve(opts.names ?? join(ROOT, 'data', 'auction', 'names.json'));

  const encodedKey = /%[0-9A-Fa-f]{2}/.test(key) ? key : encodeURIComponent(key);
  const query = (date) => [
    `serviceKey=${encodedKey}`, 'returnType=json', 'pageNo=1', 'numOfRows=50000',
    `cond${encodeURIComponent('[trd_clcln_ymd::EQ]')}=${date}`,
    `cond${encodeURIComponent('[whsl_mrkt_cd::EQ]')}=${MARKET_CODE}`,
  ].join('&');

  /** One date: { kind: 'rows'|'empty', rows } or throws ToolError. */
  const fetchDay = async (date) => {
    let res;
    try { res = await fetchImpl(`${API_URL}?${query(date)}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }); } catch (e) {
      throw new ToolError(`request for ${date} failed: ${e?.message ?? e}`);
    }
    if (!res.ok) throw new ToolError(`request for ${date} failed: HTTP ${res.status}`);
    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    const c = classifyBody(body);
    if (c.kind === 'error') throw new ToolError(`${date}: ${c.message}`);
    return c;
  };

  /** The one way a day is read, for the normal run and for --date: request, body check, aggregation (REQ-244). */
  const loadDay = async (date) => {
    const c = await fetchDay(date);
    return aggregateDay(c.kind === 'rows' ? c.rows : []);
  };

  try {
    let names = { reviewed: {} };
    try { names = JSON.parse(readFileSync(namesFile, 'utf8')); } catch { /* every name is romanised */ }

    if (opts.date) {
      const day = await loadDay(opts.date);
      say(`${opts.date}: ${day.rows} rows, ${day.items.size} items, ${Math.min(DATE_TABLE_ITEMS, day.items.size)} largest by amount`);
      say(['item', 'rows', 'kg', 'KRW', 'KRW/kg'].join('  '));
      const list = [...day.items].sort((a, b) => b[1].krw - a[1].krw || (a[0] < b[0] ? -1 : 1)).slice(0, DATE_TABLE_ITEMS);
      const fmt = (n) => Math.round(n).toLocaleString('en-US');
      for (const [ko, a] of list) say([ko, a.rows, fmt(a.kg), fmt(a.krw), fmt(a.krw / a.kg)].join('  '));
      return 0;
    }

    const days = [];
    let picked = { settled: null, compare: null };
    for (const date of datesBack(koreaToday(now), opts.days)) {
      days.push({ date, ...(await loadDay(date)) });
      picked = pickDates(days);
      if (picked.compare) break;
    }
    if (!picked.settled) {
      fail(`no settled date found (two houses with rows) in the last ${opts.days} days; the previous file is kept`);
      return 2;
    }
    const out = buildOutput({ ...picked, names, now });
    let unchanged = false;
    if (existsSync(outFile)) {
      try { unchanged = withoutStamp(JSON.parse(readFileSync(outFile, 'utf8'))) === withoutStamp(out); } catch { /* rewrite it */ }
    }
    const summary = `settled ${out.settledDate}, compare ${out.compareDate ?? 'none'}: ${out.counts.items} items, ${out.counts.rows} rows`;
    if (unchanged) { say(`${summary}; unchanged, nothing written`); return 0; }
    mkdirSync(dirname(outFile), { recursive: true });
    writeFileSync(outFile + '.tmp', JSON.stringify(out, null, 2) + '\n');
    renameSync(outFile + '.tmp', outFile);
    say(`${summary}; wrote ${opts.out ?? DEFAULTS.out}`);
    return 0;
  } catch (e) {
    fail(e instanceof ToolError ? e.message : `unexpected error: ${e?.message ?? e}`);
    return 3;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run({ argv: process.argv.slice(2), env: process.env }).then((code) => { process.exitCode = code; });
}
