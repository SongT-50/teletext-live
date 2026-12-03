#!/usr/bin/env node
// MCP server "teletext-screen" (dev-only tooling, Node built-ins only, no dependencies).
//
// Lets a Kiro agent read the rendered 40 x 24 grid as text: list pages, render a page with the real
// engine/renderer.js, validate one page with the real tools/validate-pages.mjs checks, and probe
// a public API for browser usability. All tools are read-only.
//
// Transport: MCP stdio. One JSON-RPC 2.0 message per line on stdin and stdout. Logs go to stderr.
// Spec checked: MCP 2025-11-25 / 2025-06-18 (lifecycle, transports, tools).

import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PLACEHOLDER, resolveBindings } from '../../engine/renderer.js';
import { formatLocalTime } from '../../engine/local-time.js';
import { validatePage, validateLost } from '../validate-pages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// TTL_PAGES_DIR lets tests point the read-only tools at a scratch copy of pages/.
const PAGES_DIR = process.env.TTL_PAGES_DIR || join(ROOT, 'pages');
const SERVER_NAME = 'teletext-screen';
const SERVER_VERSION = '1.0.0';
const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const COLS = 40;
const ROWS = 24;
const PROBE_TIMEOUT_MS = 8000;
const PROBE_MAX_BYTES = 200_000;
const PROBE_ORIGIN = 'https://example.org';
const COLOUR_LETTER = { black: 'k', red: 'r', green: 'g', yellow: 'y', blue: 'b', magenta: 'm', cyan: 'c', white: 'w' };

const INSTRUCTIONS =
  'Read-only tools for building Teletext Live pages. probe_api tells you whether a public API can be used from a browser without a key. ' +
  'render_page shows a page exactly as the engine draws it (24 lines x 40 characters, plus a colour map). validate_page runs the repo validator on one page.';

// ── Output ─────────────────────────────────────────────────────────────

/** The only function that writes to stdout. */
function send(message) {
  process.stdout.write(JSON.stringify(message) + '\n');
}
const log = (...args) => process.stderr.write(`[${SERVER_NAME}] ${args.join(' ')}\n`);

class ToolError extends Error {}   // becomes { isError: true }
class ProtocolError extends Error { // becomes a JSON-RPC error
  constructor(code, message) { super(message); this.code = code; }
}

const text = (t) => ({ type: 'text', text: t });
const fail = (message) => ({ content: [text(message)], isError: true });

// ── Argument checks ────────────────────────────────────────────────────

function pageArg(args) {
  const n = args.page;
  if (!Number.isInteger(n) || n < 100 || n > 999) throw new ToolError('"page" must be an integer from 100 to 999.');
  return n;
}

async function loadPageFile(n) {
  let raw;
  try {
    raw = await readFile(join(PAGES_DIR, `${n}.json`), 'utf8');
  } catch {
    throw new ToolError(`Page ${n} not found: pages/${n}.json does not exist.`);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new ToolError(`pages/${n}.json is not valid JSON: ${err.message}`);
  }
}

// ── list_pages ─────────────────────────────────────────────────────────

async function listPages() {
  const files = (await readdir(PAGES_DIR)).filter((f) => /^\d{3}\.json$/.test(f)).sort();
  const pages = [];
  for (const f of files) {
    try {
      const j = JSON.parse(await readFile(join(PAGES_DIR, f), 'utf8'));
      pages.push({ page: j.page ?? Number(f.slice(0, 3)), title: j.title ?? null, source: j.source ?? null, view: j.view ?? null });
    } catch (err) {
      pages.push({ page: Number(f.slice(0, 3)), title: null, source: null, view: null, error: `invalid JSON: ${err.message}` });
    }
  }
  pages.sort((a, b) => a.page - b.page);
  return { content: [text(JSON.stringify({ count: pages.length, pages }))] };
}

// ── render_page ────────────────────────────────────────────────────────

const isBlankFiller = (row) => typeof row.cells === 'string' && row.cells.trim() === '';
const isSlot = (row) => typeof row.cells === 'string' && row.cells.trim() === '__rows__';

/**
 * A "__rows__" slot that receives no rows must not reach the picture as text (REQ-218).
 * Returns the page with that row replaced by one placeholder row; adds a note when it did.
 */
function withoutSlot(pageDef, notes, noted = false) {
  const base = pageDef.rows ?? [];
  if (!base.some(isSlot)) return pageDef;
  if (!noted) notes.push('The page has a "__rows__" slot and no rows were supplied; the slot shows a placeholder row.');
  return { ...pageDef, rows: base.map((r) => (isSlot(r) ? { ...r, cells: PLACEHOLDER } : r)) };
}

/**
 * Compose the rows for a page whose source returned __rows__ / __mapRows__.
 * Mirrors engine/main.js renderWithSubPages() and renderWithMapRows(); everything else
 * (padding, truncation, bindings, fastext, fragments) is resolveBindings() from the renderer.
 */
function compose(pageDef, bindings, fetchTime, subpage, notes, tzOffsetMin = 0) {
  // The same formatter as the site (engine/local-time.js). The tool has no viewer zone: +00:00 unless "tz" is passed.
  const ft = fetchTime ? formatLocalTime(fetchTime, { tzOffsetMin }) : PLACEHOLDER;
  const parse = (v) => {
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch { return []; }
  };

  if (bindings.__mapRows__) {
    const mapRows = parse(bindings.__mapRows__);
    const { __mapRows__, ...textBindings } = bindings;
    const resolved = resolveBindings(withoutSlot(pageDef, notes), { ...textBindings, fetchTime: ft });
    if (Array.isArray(mapRows) && mapRows.length) {
      (pageDef.rows ?? []).forEach((orig, r) => {
        const m = typeof orig.cells === 'string' ? orig.cells.trim().match(/^\{\{mapRow(\d+)\}\}$/) : null;
        const rich = m ? mapRows[Number(m[1])] : null;
        if (rich) {
          const fg = rich.fg ?? 'green';
          const bg = rich.bg ?? 'black';
          const tmp = resolveBindings({ rows: [{ fg, bg, cells: rich.cells ?? '' }] }, {});
          resolved.rows[r] = { fg, bg, doubleHeight: false, cells: tmp.rows[0].cells };
        }
      });
    }
    return { resolved, subpage: 1, subpages: 1 };
  }

  if (bindings.__rows__) {
    const injected = parse(bindings.__rows__);
    const base = pageDef.rows ?? [];
    const idx = base.findIndex((r) => typeof r.cells === 'string' && r.cells.trim() === '__rows__');
    if (Array.isArray(injected) && injected.length && idx !== -1) {
      const before = base.slice(0, idx);
      const rawAfter = base.slice(idx + 1);
      let first = rawAfter.length;
      for (let i = 0; i < rawAfter.length - 1; i++) {
        if (!isBlankFiller(rawAfter[i])) { first = i; break; }
      }
      const after = rawAfter.slice(first);
      const perPage = Math.max(1, ROWS - before.length - after.length);
      const subPages = [];
      for (let i = 0; i < injected.length; i += perPage) subPages.push(injected.slice(i, i + perPage));
      const n = Math.min(Math.max(subpage, 1), subPages.length);
      if (n !== subpage) notes.push(`subpage ${subpage} is out of range; showing ${n}.`);
      const { __rows__, ...other } = bindings;
      const resolved = resolveBindings({ ...pageDef, rows: [...before, ...subPages[n - 1], ...after] }, { ...other, fetchTime: ft });
      if (subPages.length > 1) {
        const counter = `${n}/${subPages.length}`.padStart(4, ' ');
        [...counter].forEach((ch, i) => {
          resolved.rows[0].cells[20 + i] = { ch, fg: 'yellow', bg: 'black', flash: false, conceal: false };
        });
      }
      return { resolved, subpage: n, subpages: subPages.length };
    }
    const { __rows__, ...other } = bindings;
    notes.push(idx === -1 ? 'bindings carry __rows__ but the page has no "__rows__" row; drawn without them.' : '__rows__ is empty or not an array of rows; the slot shows a placeholder row.');
    return { resolved: resolveBindings(withoutSlot(pageDef, notes, idx !== -1), { ...other, fetchTime: ft }), subpage: 1, subpages: 1 };
  }

  return { resolved: resolveBindings(withoutSlot(pageDef, notes), { ...bindings, fetchTime: ft }), subpage: 1, subpages: 1 };
}

/** "tz": "+hh:mm", "-hh:mm" or "Z" -> minutes east of UTC; absent -> 0 (the tool has no viewer zone). */
function parseTz(tz) {
  if (tz === undefined || tz === 'Z') return 0;
  const m = typeof tz === 'string' ? tz.match(/^([+-])(\d\d):(\d\d)$/) : null;
  if (!m || Number(m[2]) > 14 || Number(m[3]) > 59) throw new ToolError('"tz" must be an offset like +09:00, -05:30 or Z.');
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

async function renderPage(args) {
  const n = pageArg(args);
  if (args.reveal !== undefined && typeof args.reveal !== 'boolean') throw new ToolError('"reveal" must be true or false.');
  if (args.fetch !== undefined && typeof args.fetch !== 'boolean') throw new ToolError('"fetch" must be true or false.');
  if (args.subpage !== undefined && !(Number.isInteger(args.subpage) && args.subpage >= 1)) throw new ToolError('"subpage" must be an integer >= 1.');
  if (args.bindings !== undefined && (typeof args.bindings !== 'object' || args.bindings === null || Array.isArray(args.bindings))) {
    throw new ToolError('"bindings" must be an object of string values.');
  }
  const tzOffsetMin = parseTz(args.tz);
  const pageDef = await loadPageFile(n);
  if (!Array.isArray(pageDef.rows)) throw new ToolError(`pages/${n}.json has no "rows" array.`);

  const notes = ['Row 0 is the static text of the page file; the live clock (engine/clock.js) is not simulated.'];
  let bindings = {};
  let fetchTime = null;

  if (args.fetch === true) {
    if (!pageDef.source) {
      notes.push('"fetch" ignored: the page has no source.');
    } else {
      const name = String(pageDef.source);
      if (!/^[a-z][a-z0-9]*$/.test(name) || name === 'meta') {
        notes.push(`"fetch" ignored: source "${name}" has no adapter module.`);
      } else {
        try {
          const mod = await import(pathToFileURL(join(ROOT, 'sources', `${name}.js`)).href);
          const res = await mod.fetch();
          if (res?.error) notes.push(`Adapter error: ${res.error}`);
          else {
            bindings = { ...(res?.bindings ?? {}) };
            fetchTime = res?.fetchTime ?? null;
            notes.push(`Live data from sources/${name}.js at ${fetchTime}.`);
          }
        } catch (err) {
          notes.push(`Adapter sources/${name}.js failed: ${err.message}`);
        }
      }
    }
  }
  if (args.bindings) {
    for (const [k, v] of Object.entries(args.bindings)) bindings[k] = typeof v === 'string' ? v : JSON.stringify(v);
    if (args.bindings.fetchTime !== undefined) fetchTime = String(args.bindings.fetchTime);
  }
  if (pageDef.view === 'lost') notes.push('"view": "lost": drawn from the static skeleton; the engine draws this page from game state.');

  const { resolved, subpage, subpages } = compose(pageDef, bindings, fetchTime, args.subpage ?? 1, notes, tzOffsetMin);

  const reveal = args.reveal === true;
  const lines = [];
  const fg = [];
  const bg = [];
  const concealed = [];
  const doubleHeight = [];
  resolved.rows.slice(0, ROWS).forEach((row, r) => {
    let line = '', f = '', b = '';
    let run = null;
    row.cells.slice(0, COLS).forEach((cell, c) => {
      const hide = cell.conceal === true && !reveal;
      line += hide ? ' ' : (cell.ch ?? ' ');
      f += COLOUR_LETTER[cell.fg] ?? 'w';
      b += COLOUR_LETTER[cell.bg] ?? 'k';
      if (cell.conceal === true) {
        if (run && run.col + run.length === c) run.length++;
        else { run = { row: r, col: c, length: 1 }; concealed.push(run); }
      }
    });
    lines.push(line); fg.push(f); bg.push(b);
    if (row.doubleHeight) doubleHeight.push(r);
  });
  if (concealed.length && !reveal) notes.push('Concealed text is hidden; pass reveal: true to show it.');
  if (doubleHeight.length) notes.push('Double-height rows are drawn once here; the browser doubles them vertically.');

  const bindingsUsed = [...new Set((JSON.stringify(pageDef.rows).match(/\{\{([^}|]+)/g) ?? []).map((s) => s.slice(2).trim()))]
    .filter((k) => Object.prototype.hasOwnProperty.call(bindings, k) || k === 'fetchTime');
  const meta = {
    page: n, title: pageDef.title ?? null, source: pageDef.source ?? null, view: pageDef.view ?? null,
    subpage, subpages, fg, bg, doubleHeight, concealed, bindingsUsed, notes,
    colourKey: 'k black, r red, g green, y yellow, b blue, m magenta, c cyan, w white',
  };
  return { content: [text(lines.join('\n')), text(JSON.stringify(meta))] };
}

// ── validate_page ──────────────────────────────────────────────────────

async function validateOnePage(args) {
  const n = pageArg(args);
  const file = `${n}.json`;
  let json;
  try {
    json = JSON.parse(await readFile(join(PAGES_DIR, file), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') throw new ToolError(`Page ${n} not found: pages/${file} does not exist.`);
    return { content: [text(JSON.stringify({ page: n, ok: false, findings: [`${file}: invalid JSON: ${err.message}`] }))] };
  }
  const findings = validatePage(file, json).map((e) => `${file}: ${e}`);
  if (json.page !== n) findings.push(`${file}: file name says ${n} but "page" is ${JSON.stringify(json.page)}`);

  // The Lost Broadcast cross-checks need every page that carries a fragment, plus 100, 777, 778.
  const all = new Map();
  for (const f of (await readdir(PAGES_DIR)).filter((x) => /^\d{3}\.json$/.test(x))) {
    try {
      const j = f === file ? json : JSON.parse(await readFile(join(PAGES_DIR, f), 'utf8'));
      if (typeof j?.page === 'number') all.set(j.page, j);
    } catch { /* another page's problem; validate_page for that page reports it */ }
  }
  const lostOwn = validateLost(all).filter((e) => e.startsWith(file) || !/^\d{3}\.json/.test(e));
  findings.push(...lostOwn.map((e) => (e.startsWith(file) ? e : `lost-broadcast: ${e}`)));
  return { content: [text(JSON.stringify({ page: n, ok: findings.length === 0, findings }))] };
}

// ── probe_api ──────────────────────────────────────────────────────────

/** Compact JSON structure: keys and type names, first array element only. */
function shape(v, depth = 0) {
  if (v === null) return 'null';
  if (Array.isArray(v)) {
    return depth >= 4 ? `array(${v.length})` : { $array: v.length, ...(v.length ? { $first: shape(v[0], depth + 1) } : {}) };
  }
  if (typeof v === 'object') {
    if (depth >= 4) return 'object';
    const out = {};
    const keys = Object.keys(v);
    keys.slice(0, 40).forEach((k) => { out[k] = shape(v[k], depth + 1); });
    if (keys.length > 40) out.$more = `${keys.length - 40} more keys`;
    return out;
  }
  return typeof v;
}

async function probeApi(args) {
  let url;
  try {
    url = new URL(String(args.url ?? ''));
  } catch {
    throw new ToolError('"url" must be an absolute http(s) URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ToolError('"url" must use http: or https:.');

  const reasons = [];
  const keyParam = [...url.searchParams.keys()].find((k) => /^(key|apikey|api_key|api-key|token|access_token|appid|app_id|auth)$/i.test(k));
  const report = {
    url: url.href, status: null, finalUrl: null, redirected: false, accessControlAllowOrigin: null,
    contentType: null, bytes: 0, truncated: false, shape: null,
    verdict: { usableFromBrowser: false, looksLikeKeyRequired: Boolean(keyParam), reasons },
  };
  if (keyParam) reasons.push(`The URL has a "${keyParam}" query parameter, which usually means an API key is required.`);

  let res;
  const started = Date.now();
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', Origin: PROBE_ORIGIN, 'User-Agent': 'teletext-live-probe/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    reasons.push(timedOut ? `No response within ${PROBE_TIMEOUT_MS / 1000} s.` : `Network error: ${err?.cause?.code ?? err?.message ?? err}`);
    return { content: [text(JSON.stringify(report))] };
  }

  report.status = res.status;
  report.finalUrl = res.url || url.href;
  report.redirected = res.redirected === true;
  report.accessControlAllowOrigin = res.headers.get('access-control-allow-origin');
  report.contentType = res.headers.get('content-type');

  // Read the body up to the cap, still honouring the overall deadline.
  const chunks = [];
  let bytes = 0;
  try {
    const reader = res.body?.getReader();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      if (bytes + value.length > PROBE_MAX_BYTES) {
        chunks.push(value.subarray(0, PROBE_MAX_BYTES - bytes));
        bytes = PROBE_MAX_BYTES;
        report.truncated = true;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      bytes += value.length;
    }
  } catch (err) {
    reasons.push(`Body read failed after ${Date.now() - started} ms: ${err?.message ?? err}`);
    report.bytes = bytes;
    return { content: [text(JSON.stringify(report))] };
  }
  report.bytes = bytes;

  let json;
  let jsonOk = false;
  if (!report.truncated) {
    try {
      json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      jsonOk = true;
      let s = JSON.stringify(shape(json));
      report.shape = s.length > 6000 ? s.slice(0, 6000) + '...(cut)' : JSON.parse(s);
    } catch { /* not JSON */ }
  }

  const ok2xx = res.status >= 200 && res.status < 300;
  const acao = report.accessControlAllowOrigin;
  const corsOk = acao === '*' || acao === PROBE_ORIGIN;
  if (!ok2xx) reasons.push(`HTTP status ${res.status}, not 2xx.`);
  if (res.status === 401 || res.status === 403) {
    report.verdict.looksLikeKeyRequired = true;
    reasons.push(`HTTP ${res.status}: the API probably requires a key or login.`);
  }
  if (!acao) reasons.push('No Access-Control-Allow-Origin header: a browser would block the response (no CORS).');
  else if (!corsOk) reasons.push(`Access-Control-Allow-Origin is "${acao}", which does not allow other origins.`);
  if (report.truncated) reasons.push(`Body is larger than ${PROBE_MAX_BYTES / 1000} kB; a teletext page needs a few kB.`);
  else if (!jsonOk) reasons.push('Body is not valid JSON.');
  if (report.redirected) reasons.push(`Redirected to ${report.finalUrl}. A redirect can break CORS in a browser (api.frankfurter.app did); use the final URL.`);

  report.verdict.usableFromBrowser = ok2xx && corsOk && jsonOk && !report.truncated;
  return { content: [text(JSON.stringify(report))] };
}

// ── Tool catalogue ─────────────────────────────────────────────────────

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
const TOOLS = [
  {
    name: 'list_pages',
    description: 'List every teletext page in pages/: number, title, source adapter name (or null) and view (or null).',
    inputSchema: { type: 'object', properties: {}, required: [] },
    annotations: { ...RO, openWorldHint: false },
    run: listPages,
  },
  {
    name: 'render_page',
    description:
      'Render a page exactly as engine/renderer.js draws it. Returns two text blocks: (1) 24 lines of exactly 40 characters, nothing else; ' +
      '(2) JSON with fg/bg colour maps (24 strings x 40 letters: k r g y b m c w), concealed cells, double-height rows, sub-page info and notes. ' +
      'For a page with a live source pass "bindings" (key -> string) or "fetch": true to call the real adapter. ' +
      'Row 0 keeps a fixed placeholder clock, 01Dec 00:00:00, on purpose: the output is the same on every call. The browser shows the real date and time there.',
    inputSchema: {
      type: 'object',
      properties: {
        page: { type: 'integer', minimum: 100, maximum: 999, description: 'Page number, e.g. 400.' },
        reveal: { type: 'boolean', description: 'Show concealed text. Default false.' },
        bindings: { type: 'object', additionalProperties: true, description: 'Values for {{key}} placeholders, e.g. {"fetchTime":"2026-01-01T00:00:00Z"}. Special keys: __rows__ (JSON array of row objects) and __mapRows__.' },
        fetch: { type: 'boolean', description: 'Call sources/<source>.js fetch() for live data (network). Default false.' },
        tz: { type: 'string', description: 'Offset used to draw the Fetched time: +hh:mm, -hh:mm or Z. Default +00:00, because the tool has no viewer zone; the browser uses its own.' },
        subpage: { type: 'integer', minimum: 1, description: 'Sub-page number (1-based) for pages whose data is split into sub-pages. Default 1.' },
      },
      required: ['page'],
    },
    annotations: { ...RO, openWorldHint: true },
    run: renderPage,
  },
  {
    name: 'validate_page',
    description: 'Run the same checks as tools/validate-pages.mjs (schema, 40 x 24, colours, Lost Broadcast cross-checks) for one page. Returns {page, ok, findings[]}.',
    inputSchema: { type: 'object', properties: { page: { type: 'integer', minimum: 100, maximum: 999 } }, required: ['page'] },
    annotations: { ...RO, openWorldHint: false },
    run: validateOnePage,
  },
  {
    name: 'probe_api',
    description:
      'GET a URL (8 s timeout, 200 kB cap, sends an Origin header like a browser) and report status, Access-Control-Allow-Origin, content-type, ' +
      'a JSON shape (keys and types, first array element) and a verdict on whether a browser could use it without a key.',
    inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'Absolute http(s) URL of the API endpoint.' } }, required: ['url'] },
    annotations: { ...RO, openWorldHint: true },
    run: probeApi,
  },
];

// ── JSON-RPC dispatch ──────────────────────────────────────────────────

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

async function handleRequest(msg) {
  const { method, params } = msg;
  switch (method) {
    case 'initialize': {
      const wanted = params?.protocolVersion;
      return {
        protocolVersion: SUPPORTED_VERSIONS.includes(wanted) ? wanted : SUPPORTED_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, title: 'Teletext screen', version: SERVER_VERSION },
        instructions: INSTRUCTIONS,
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS.map(({ run, ...def }) => def) };
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) throw new ProtocolError(-32602, `Unknown tool: ${JSON.stringify(params?.name)}`);
      const args = params.arguments ?? {};
      if (!isObject(args)) throw new ProtocolError(-32602, '"arguments" must be an object');
      try {
        return await tool.run(args);
      } catch (err) {
        if (!(err instanceof ToolError)) log('unexpected error in', tool.name, err?.stack ?? err);
        return fail(err instanceof ToolError ? err.message : `${tool.name} failed: ${err?.message ?? err}`);
      }
    }
    default:
      throw new ProtocolError(-32601, `Method not found: ${method}`);
  }
}

/** Returns a response object, or null for a notification. */
async function handleMessage(msg) {
  if (!isObject(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return { jsonrpc: '2.0', id: isObject(msg) && 'id' in msg ? msg.id : null, error: { code: -32600, message: 'Invalid Request' } };
  }
  if (!('id' in msg) || msg.id === null) {
    return null; // notification (notifications/initialized, notifications/cancelled, ...)
  }
  try {
    return { jsonrpc: '2.0', id: msg.id, result: await handleRequest(msg) };
  } catch (err) {
    const code = err instanceof ProtocolError ? err.code : -32603;
    return { jsonrpc: '2.0', id: msg.id, error: { code, message: err?.message ?? String(err) } };
  }
}

async function handleLine(line) {
  let data;
  try {
    data = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  if (Array.isArray(data)) {
    if (data.length === 0) { send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }); return; }
    const out = (await Promise.all(data.map(handleMessage))).filter(Boolean);
    if (out.length) send(out);
    return;
  }
  const res = await handleMessage(data);
  if (res) send(res);
}

// ── stdin loop ─────────────────────────────────────────────────────────

let buffer = '';
const pending = new Set();
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let nl;
  while ((nl = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    const p = handleLine(line).catch((err) => log('handler crashed:', err?.stack ?? err)).finally(() => pending.delete(p));
    pending.add(p);
  }
});
process.stdin.on('end', async () => {
  if (buffer.trim()) {
    const p = handleLine(buffer.trim()).catch((err) => log('handler crashed:', err?.stack ?? err));
    pending.add(p);
  }
  await Promise.allSettled([...pending]);
  process.exit(0);
});
process.on('uncaughtException', (err) => log('uncaught:', err?.stack ?? err));
process.on('unhandledRejection', (err) => log('unhandled:', err?.stack ?? err));
