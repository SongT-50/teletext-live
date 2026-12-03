/**
 * test/mcp.test.js
 * The teletext-screen MCP server (tools/mcp/teletext-screen.mjs) over real stdio, plus the
 * registration and agent wiring checks. See .kiro/specs/page-from-api (REQ-102 to REQ-120).
 * probe_api is tested against an HTTP server started here on 127.0.0.1; no test uses the internet.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBindings, PLACEHOLDER } from '../engine/renderer.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = join(ROOT, 'tools', 'mcp', 'teletext-screen.mjs');

// ── stdio client ───────────────────────────────────────────────────────

function startClient(env = {}) {
  const child = spawn(process.execPath, [SERVER], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const lines = [];      // every stdout line, raw
  const waiters = new Map();
  let buf = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', d => { stderr += d; });
  child.stdout.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      lines.push(line);
      const msg = JSON.parse(line); // throws (fails the test) if stdout is not JSON
      const key = msg.id ?? null;
      if (waiters.has(key)) { waiters.get(key)(msg); waiters.delete(key); }
    }
  });
  const exited = new Promise(res => child.on('exit', code => res(code)));
  let nextId = 1;
  const client = {
    child, lines, exited, stderr: () => stderr,
    writeRaw: s => child.stdin.write(s + '\n'),
    request(method, params, timeout = 20000) {
      const id = nextId++;
      const p = new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`no reply to ${method} #${id}`)), timeout);
        waiters.set(id, m => { clearTimeout(t); resolve(m); });
      });
      client.writeRaw(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
      return p;
    },
    notify(method, params) { client.writeRaw(JSON.stringify({ jsonrpc: '2.0', method, params })); },
    expectNext(key = null, timeout = 5000) {
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('no message')), timeout);
        waiters.set(key, m => { clearTimeout(t); resolve(m); });
      });
    },
    async call(name, args) {
      const r = await client.request('tools/call', { name, arguments: args });
      return r;
    },
    async init(version = '2025-06-18') {
      const r = await client.request('initialize', { protocolVersion: version, capabilities: {}, clientInfo: { name: 'test', version: '0' } });
      client.notify('notifications/initialized');
      return r;
    },
    close() { child.stdin.end(); return exited; },
  };
  return client;
}

const textOf = r => r.result.content.map(c => c.text);
const jsonOf = (r, i = 0) => JSON.parse(textOf(r)[i]);

// ── local HTTP server for probe_api ────────────────────────────────────

let http, base;
before(async () => {
  http = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const json = (status, body, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    switch (u.pathname) {
      case '/ok': return json(200, { items: [{ id: 1, name: 'a', tags: ['x'] }, { id: 2 }], total: 2, ok: true, note: null }, { 'access-control-allow-origin': '*' });
      case '/nocors': return json(200, { a: 1 });
      case '/echo': return json(200, { a: 1 }, { 'access-control-allow-origin': req.headers.origin ?? 'none' });
      case '/other': return json(200, { a: 1 }, { 'access-control-allow-origin': 'https://not-you.example' });
      case '/denied': return json(401, { error: 'key required' }, { 'access-control-allow-origin': '*' });
      case '/keyed': return json(200, { a: 1 }, { 'access-control-allow-origin': '*' });
      case '/redirect': res.writeHead(302, { location: '/ok' }); return res.end();
      case '/text': res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }); return res.end('hello');
      case '/big': return json(200, '[' + '1,'.repeat(150_000) + '1]', { 'access-control-allow-origin': '*' });
      case '/slow': return; // never answers
      default: res.writeHead(404); return res.end();
    }
  });
  await new Promise(r => http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${http.address().port}`;
});
after(() => { http.closeAllConnections?.(); http.close(); });

// ── lifecycle and framing ──────────────────────────────────────────────

describe('MCP lifecycle and framing (REQ-102, REQ-103)', () => {
  let c;
  before(() => { c = startClient(); });
  after(async () => { await c.close(); });

  test('initialize echoes a supported protocol version and declares the tools capability', async () => {
    const r = await c.init('2025-06-18');
    assert.equal(r.jsonrpc, '2.0');
    assert.equal(r.result.protocolVersion, '2025-06-18');
    assert.deepEqual(r.result.capabilities, { tools: {} });
    assert.equal(r.result.serverInfo.name, 'teletext-screen');
    assert.match(r.result.serverInfo.version, /^\d+\.\d+\.\d+$/);
    assert.equal(typeof r.result.instructions, 'string');
  });

  test('initialize with an unsupported version answers with the newest supported one', async () => {
    const r = await c.request('initialize', { protocolVersion: '1999-01-01', capabilities: {}, clientInfo: { name: 't', version: '0' } });
    assert.equal(r.result.protocolVersion, '2025-11-25');
  });

  test('every supported version is echoed', async () => {
    for (const v of ['2025-11-25', '2025-03-26', '2024-11-05']) {
      const r = await c.request('initialize', { protocolVersion: v });
      assert.equal(r.result.protocolVersion, v);
    }
  });

  test('a notification gets no reply, ping gets an empty result', async () => {
    const before = c.lines.length;
    c.notify('notifications/initialized');
    c.notify('notifications/cancelled', { requestId: 99 });
    const r = await c.request('ping');
    assert.deepEqual(r.result, {});
    assert.equal(c.lines.length, before + 1, 'only the ping reply was written');
  });

  test('an unknown method returns -32601', async () => {
    const r = await c.request('resources/list');
    assert.equal(r.error.code, -32601);
  });

  test('malformed JSON returns -32700 with a null id and the server keeps running', async () => {
    const next = c.expectNext(null);
    c.writeRaw('{ this is not json');
    const e = await next;
    assert.equal(e.error.code, -32700);
    assert.equal(e.id, null);
    assert.deepEqual((await c.request('ping')).result, {});
  });

  test('an object that is not a JSON-RPC request returns -32600', async () => {
    const next = c.expectNext(7);
    c.writeRaw(JSON.stringify({ id: 7, method: 'ping' })); // no "jsonrpc"
    assert.equal((await next).error.code, -32600);
  });

  test('every stdout line is a single JSON object with jsonrpc 2.0', () => {
    assert.ok(c.lines.length > 5);
    for (const line of c.lines) {
      const m = JSON.parse(line);
      assert.equal(m.jsonrpc, '2.0');
      assert.ok(!line.includes('\n'));
    }
  });

  test('closing stdin ends the process with exit code 0', async () => {
    const own = startClient();
    await own.init();
    assert.equal(await own.close(), 0);
  });
});

// ── tools/list ─────────────────────────────────────────────────────────

describe('tools/list (REQ-104)', () => {
  let c;
  before(async () => { c = startClient(); await c.init(); });
  after(async () => { await c.close(); });

  test('lists exactly the four tools with schemas and read-only annotations', async () => {
    const { result } = await c.request('tools/list');
    assert.deepEqual(result.tools.map(t => t.name).sort(), ['list_pages', 'probe_api', 'render_page', 'validate_page']);
    for (const t of result.tools) {
      assert.equal(typeof t.description, 'string');
      assert.equal(t.inputSchema.type, 'object');
      assert.ok(t.inputSchema.properties && Array.isArray(t.inputSchema.required));
      assert.equal(t.annotations.readOnlyHint, true, t.name);
      assert.equal(t.run, undefined, 'internals are not leaked');
    }
    const by = Object.fromEntries(result.tools.map(t => [t.name, t]));
    assert.deepEqual(by.render_page.inputSchema.required, ['page']);
    assert.deepEqual(by.probe_api.inputSchema.required, ['url']);
    assert.equal(by.probe_api.annotations.openWorldHint, true);
    assert.equal(by.render_page.annotations.openWorldHint, true);
  });

  test('an unknown tool and non-object arguments are protocol errors (-32602)', async () => {
    assert.equal((await c.call('nope', {})).error.code, -32602);
    const r = await c.request('tools/call', { name: 'list_pages', arguments: [1] });
    assert.equal(r.error.code, -32602);
  });
});

// ── list_pages ─────────────────────────────────────────────────────────

describe('list_pages (REQ-107)', () => {
  test('lists every page file with title, source and view, sorted', async () => {
    const c = startClient(); await c.init();
    const r = await c.call('list_pages', {});
    const data = jsonOf(r);
    const files = readdirSync(join(ROOT, 'pages')).filter(f => f.endsWith('.json'));
    assert.equal(data.count, files.length);
    assert.deepEqual(data.pages.map(p => p.page), [...data.pages.map(p => p.page)].sort((a, b) => a - b));
    const p200 = data.pages.find(p => p.page === 200);
    assert.deepEqual(p200, { page: 200, title: 'WEATHER', source: 'weather', view: null });
    assert.equal(data.pages.find(p => p.page === 777).view, 'lost');
    assert.equal(data.pages.find(p => p.page === 100).source, null);
    await c.close();
  });

  test('a broken page file is reported in place and does not abort the list', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ttl-pages-'));
    try {
      writeFileSync(join(dir, '650.json'), '{ nope');
      cpSync(join(ROOT, 'pages', '100.json'), join(dir, '100.json'));
      const c = startClient({ TTL_PAGES_DIR: dir }); await c.init();
      const data = jsonOf(await c.call('list_pages', {}));
      assert.equal(data.count, 2);
      assert.match(data.pages.find(p => p.page === 650).error, /invalid JSON/);
      await c.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

// ── render_page ────────────────────────────────────────────────────────

describe('render_page (REQ-108, REQ-109)', () => {
  let c;
  before(async () => { c = startClient(); await c.init(); });
  after(async () => { await c.close(); });

  test('every page file renders as exactly 24 lines of 40 characters plus a colour map', async () => {
    for (const f of readdirSync(join(ROOT, 'pages')).filter(x => x.endsWith('.json'))) {
      const n = Number(f.slice(0, 3));
      const r = await c.call('render_page', { page: n });
      assert.ok(!r.result.isError, `${n}: ${textOf(r)[0]}`);
      const [pic, metaText] = textOf(r);
      const lines = pic.split('\n');
      assert.equal(lines.length, 24, `page ${n}`);
      lines.forEach((l, i) => assert.equal([...l].length, 40, `page ${n} row ${i}`));
      const meta = JSON.parse(metaText);
      assert.equal(meta.page, n);
      assert.equal(meta.fg.length, 24);
      assert.equal(meta.bg.length, 24);
      meta.fg.forEach(s => assert.match(s, /^[krgybmcw]{40}$/));
      meta.bg.forEach(s => assert.match(s, /^[krgybmcw]{40}$/));
    }
  });

  test('the picture equals what resolveBindings() gives for a static page', async () => {
    const def = JSON.parse(readFileSync(join(ROOT, 'pages', '100.json'), 'utf8'));
    const expected = resolveBindings(def, { fetchTime: PLACEHOLDER }).rows.map(r => r.cells.map(x => x.ch).join(''));
    const r = await c.call('render_page', { page: 100 });
    assert.deepEqual(textOf(r)[0].split('\n'), expected);
    const meta = jsonOf(r, 1);
    assert.deepEqual(meta.doubleHeight, [4]); // INDEX line below the 3-row mosaic masthead (REQ-134)
    assert.equal(meta.source, null);
    assert.ok(meta.notes.some(n => /clock/.test(n)));
    // fastext bar: row 23, coloured keys
    assert.match(textOf(r)[0].split('\n')[23], /^\s+GRE 101\s+YEL 200\s+CYA 300\s*$/);
  });

  test('bindings fill {{key}} placeholders and a missing key shows the placeholder dots', async () => {
    const full = await c.call('render_page', { page: 400, bindings: { GBP_USD: '  1.2345', fetchTime: '2026-01-02T03:04:05Z' } });
    const lines = textOf(full)[0].split('\n');
    assert.ok(lines.some(l => l.includes('GBP') && l.includes('1.2345')));
    assert.ok(lines.some(l => l.includes('Fetched: 2026-01-02T03:04:05Z')));
    assert.ok(lines.some(l => l.includes(PLACEHOLDER)), 'unbound keys render as the placeholder');
    lines.forEach(l => assert.equal(l.length, 40));
    assert.ok(jsonOf(full, 1).bindingsUsed.includes('GBP_USD'));
  });

  test('concealed cells are blank unless reveal is true, and are listed in the map', async () => {
    const hidden = await c.call('render_page', { page: 200 });
    const shown = await c.call('render_page', { page: 200, reveal: true });
    assert.ok(!textOf(hidden)[0].includes('FRAGMENT'));
    assert.match(textOf(shown)[0], /FRAGMENT 1\/4/);
    const m = jsonOf(hidden, 1);
    assert.equal(m.concealed.length, 1);
    assert.equal(m.concealed[0].row, 19);
    assert.equal(m.concealed[0].length, 15);
    assert.deepEqual(jsonOf(shown, 1).concealed, m.concealed);
  });

  test('__rows__ bindings are split into sub-pages and subpage selects one', async () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ fg: 'cyan', bg: 'black', cells: `M5.${i % 10} ${String(i).padStart(3)}km ROW-${i}`.padEnd(40) }));
    const args = { page: 300, bindings: { __rows__: rows, count: '40', fetchTime: '2026-01-02T03:04:05Z' } };
    const p1 = await c.call('render_page', { ...args, subpage: 1 });
    const meta1 = jsonOf(p1, 1);
    assert.ok(meta1.subpages > 1, 'forty rows need more than one sub-page');
    assert.equal(meta1.subpage, 1);
    const l1 = textOf(p1)[0].split('\n');
    assert.equal(l1.length, 24);
    assert.ok(l1.some(l => l.includes('ROW-0')));
    assert.match(l1[0].slice(20, 24), new RegExp(`1/${meta1.subpages}`));
    const p2 = await c.call('render_page', { ...args, subpage: 2 });
    const l2 = textOf(p2)[0].split('\n');
    assert.equal(jsonOf(p2, 1).subpage, 2);
    assert.ok(!l2.some(l => l.includes('ROW-0 ')) && l2.some(l => /ROW-\d\d/.test(l)));
    assert.match(l2[0].slice(20, 24), new RegExp(`2/${meta1.subpages}`));
    const perPage = l1.filter(l => l.includes('ROW-')).length;
    assert.ok(perPage > 5 && perPage < 24);
    const far = await c.call('render_page', { ...args, subpage: 99 });
    assert.equal(jsonOf(far, 1).subpage, meta1.subpages);
    assert.ok(jsonOf(far, 1).notes.some(n => /out of range/.test(n)));
  });

  test('the "__rows__" marker never reaches the picture: no rows, empty rows, bad rows, or other bindings only', async () => {
    const variants = [
      undefined,
      { fetchTime: '2026-01-02T03:04:05Z' },
      { temp: ' 11C', fetchTime: '2026-01-02T03:04:05Z' },
      { __rows__: [], fetchTime: '2026-01-02T03:04:05Z' },
      { __rows__: '[]' },
      { __rows__: 'not json' },
      { __rows__: '{"a":1}' },
    ];
    for (const f of readdirSync(join(ROOT, 'pages')).filter(x => x.endsWith('.json'))) {
      const n = Number(f.slice(0, 3));
      for (const bindings of variants) {
        const r = await c.call('render_page', bindings === undefined ? { page: n } : { page: n, bindings });
        assert.ok(!r.result.isError, `${n}: ${textOf(r)[0]}`);
        const pic = textOf(r)[0];
        assert.ok(!pic.includes('__rows__'), `page ${n} with ${JSON.stringify(bindings)} shows the raw marker`);
        assert.equal(pic.split('\n').length, 24);
      }
    }
  });

  test('a page with a __rows__ slot and no rows draws one placeholder row there and says so in the notes', async () => {
    const r = await c.call('render_page', { page: 610, bindings: { temp: ' 11C' } });
    const lines = textOf(r)[0].split('\n');
    assert.equal(lines[10].trim(), PLACEHOLDER);
    assert.ok(jsonOf(r, 1).notes.some(n => /__rows__/.test(n)));
  });

  test('"fetch": true on a page with no source is ignored with a note', async () => {
    const r = await c.call('render_page', { page: 100, fetch: true });
    assert.ok(!r.result.isError);
    assert.ok(jsonOf(r, 1).notes.some(n => /no source/.test(n)));
  });

  test('a "view": "lost" page is drawn from its skeleton with a note', async () => {
    const r = await c.call('render_page', { page: 777 });
    assert.equal(textOf(r)[0].split('\n').length, 24);
    assert.ok(jsonOf(r, 1).notes.some(n => /lost/.test(n)));
  });

  test('bad arguments give isError results with a clear sentence', async () => {
    for (const args of [{}, { page: 99 }, { page: 1000 }, { page: '200' }, { page: 1.5 }, { page: 200, reveal: 'yes' }, { page: 200, subpage: 0 }, { page: 200, bindings: [1] }, { page: 987 }]) {
      const r = await c.call('render_page', args);
      assert.equal(r.result.isError, true, JSON.stringify(args));
      assert.equal(r.result.content[0].type, 'text');
      assert.ok(r.result.content[0].text.length > 10);
    }
    assert.match(textOf(await c.call('render_page', { page: 987 }))[0], /not found/);
  });

  test('a path-like page value cannot escape pages/', async () => {
    const r = await c.call('render_page', { page: '../package' });
    assert.equal(r.result.isError, true);
  });
});

// ── validate_page ──────────────────────────────────────────────────────

describe('validate_page (REQ-110)', () => {
  test('every shipped page validates clean', async () => {
    const c = startClient(); await c.init();
    for (const f of readdirSync(join(ROOT, 'pages')).filter(x => x.endsWith('.json'))) {
      const d = jsonOf(await c.call('validate_page', { page: Number(f.slice(0, 3)) }));
      assert.deepEqual(d.findings, [], f);
      assert.equal(d.ok, true);
    }
    await c.close();
  });

  test('a missing page is isError', async () => {
    const c = startClient(); await c.init();
    assert.equal((await c.call('validate_page', { page: 987 })).result.isError, true);
    assert.equal((await c.call('validate_page', { page: 'abc' })).result.isError, true);
    await c.close();
  });

  test('findings match the CLI validator for a broken page in a scratch directory', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ttl-pages-'));
    try {
      for (const f of readdirSync(join(ROOT, 'pages'))) cpSync(join(ROOT, 'pages', f), join(dir, f));
      const rows = Array.from({ length: 23 }, () => ({ fg: 'white', bg: 'black', cells: ' '.repeat(40) }));
      rows[3] = { fg: 'pink', bg: 'black', cells: 'x'.repeat(47) };
      writeFileSync(join(dir, '650.json'), JSON.stringify({ page: 651, title: 'T'.repeat(25), rows }));
      const c = startClient({ TTL_PAGES_DIR: dir }); await c.init();
      const d = jsonOf(await c.call('validate_page', { page: 650 }));
      assert.equal(d.ok, false);
      const all = d.findings.join('\n');
      assert.match(all, /title.*≤20/);
      assert.match(all, /rows\.length must be 24, got 23/);
      assert.match(all, /row\[3\]\.fg "pink"/);
      assert.match(all, /47 chars/);
      assert.match(all, /file name says 650 but "page" is 651/);
      // a clean page in the same directory is not affected by it
      assert.equal(jsonOf(await c.call('validate_page', { page: 100 })).ok, true);
      await c.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('Lost Broadcast cross-checks are reported for the page they concern', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ttl-pages-'));
    try {
      for (const f of readdirSync(join(ROOT, 'pages'))) cpSync(join(ROOT, 'pages', f), join(dir, f));
      const p = JSON.parse(readFileSync(join(dir, '200.json'), 'utf8'));
      p.fragment.text = 'FRAGMENT 1/4: 0';
      writeFileSync(join(dir, '200.json'), JSON.stringify(p));
      const c = startClient({ TTL_PAGES_DIR: dir }); await c.init();
      const d = jsonOf(await c.call('validate_page', { page: 200 }));
      assert.equal(d.ok, false);
      assert.match(d.findings.join('\n'), /200\.json: fragment\.text/);
      assert.equal(jsonOf(await c.call('validate_page', { page: 300 })).ok, true, 'other pages are not blamed');
      await c.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

// ── probe_api ──────────────────────────────────────────────────────────

describe('probe_api (REQ-111, REQ-112)', () => {
  let c;
  before(async () => { c = startClient(); await c.init(); });
  after(async () => { await c.close(); });
  const probe = async (path) => jsonOf(await c.call('probe_api', { url: `${base}${path}` }));

  test('a CORS-open JSON API is usable and its shape lists keys, types and the first array element', async () => {
    const d = await probe('/ok');
    assert.equal(d.status, 200);
    assert.equal(d.accessControlAllowOrigin, '*');
    assert.match(d.contentType, /application\/json/);
    assert.equal(d.verdict.usableFromBrowser, true);
    assert.equal(d.verdict.looksLikeKeyRequired, false);
    assert.deepEqual(d.verdict.reasons, []);
    assert.equal(d.redirected, false);
    assert.equal(d.truncated, false);
    assert.ok(d.bytes > 20);
    assert.deepEqual(d.shape, {
      items: { $array: 2, $first: { id: 'number', name: 'string', tags: { $array: 1, $first: 'string' } } },
      total: 'number', ok: 'boolean', note: 'null',
    });
  });

  test('a response without Access-Control-Allow-Origin is not usable from a browser', async () => {
    const d = await probe('/nocors');
    assert.equal(d.verdict.usableFromBrowser, false);
    assert.equal(d.accessControlAllowOrigin, null);
    assert.match(d.verdict.reasons.join(' '), /CORS/);
    assert.ok(d.shape, 'the shape is still reported');
  });

  test('an origin that is not allowed is reported', async () => {
    const d = await probe('/other');
    assert.equal(d.verdict.usableFromBrowser, false);
    assert.match(d.verdict.reasons.join(' '), /not-you\.example/);
  });

  test('an Origin header is sent, so an origin-echoing server is recognised', async () => {
    const d = await probe('/echo');
    assert.equal(d.accessControlAllowOrigin, 'https://example.org');
    assert.equal(d.verdict.usableFromBrowser, true);
  });

  test('401 means a key is probably required', async () => {
    const d = await probe('/denied');
    assert.equal(d.status, 401);
    assert.equal(d.verdict.usableFromBrowser, false);
    assert.equal(d.verdict.looksLikeKeyRequired, true);
    assert.match(d.verdict.reasons.join(' '), /key or login/);
  });

  test('a key-like query parameter is flagged even when the call works', async () => {
    for (const q of ['apikey=abc', 'api_key=abc', 'appid=1', 'token=t', 'key=k']) {
      const d = await probe(`/keyed?${q}`);
      assert.equal(d.verdict.looksLikeKeyRequired, true, q);
      assert.match(d.verdict.reasons.join(' '), /API key/);
    }
    assert.equal((await probe('/keyed?lat=1&lon=2')).verdict.looksLikeKeyRequired, false);
  });

  test('a redirect is followed and warned about', async () => {
    const d = await probe('/redirect');
    assert.equal(d.redirected, true);
    assert.equal(d.status, 200);
    assert.equal(d.finalUrl, `${base}/ok`);
    assert.match(d.verdict.reasons.join(' '), /redirect can break CORS/i);
  });

  test('a non-JSON body is not usable and has no shape', async () => {
    const d = await probe('/text');
    assert.equal(d.verdict.usableFromBrowser, false);
    assert.equal(d.shape, null);
    assert.match(d.verdict.reasons.join(' '), /not valid JSON/);
  });

  test('a body over 200 kB is cut off at the cap and not usable', async () => {
    const d = await probe('/big');
    assert.equal(d.truncated, true);
    assert.equal(d.bytes, 200000);
    assert.equal(d.shape, null);
    assert.equal(d.verdict.usableFromBrowser, false);
    assert.match(d.verdict.reasons.join(' '), /200 kB/);
  });

  test('a 404 is not usable', async () => {
    const d = await probe('/missing');
    assert.equal(d.status, 404);
    assert.equal(d.verdict.usableFromBrowser, false);
  });

  test('a connection failure is a finding, not a tool error', async () => {
    const r = await c.call('probe_api', { url: 'http://127.0.0.1:1/x' });
    assert.ok(!r.result.isError);
    const d = jsonOf(r);
    assert.equal(d.status, null);
    assert.equal(d.verdict.usableFromBrowser, false);
    assert.match(d.verdict.reasons.join(' '), /Network error/);
  });

  test('a server that never answers times out after about 8 seconds', async () => {
    const t0 = Date.now();
    const d = await probe('/slow');
    const ms = Date.now() - t0;
    assert.equal(d.status, null);
    assert.match(d.verdict.reasons.join(' '), /No response within 8 s/);
    assert.ok(ms >= 7500 && ms < 12000, `took ${ms} ms`);
  });

  test('bad URLs are isError and make no request', async () => {
    for (const url of ['', 'not a url', 'ftp://example.org/x', 'file:///etc/passwd', 'javascript:alert(1)']) {
      const r = await c.call('probe_api', { url });
      assert.equal(r.result.isError, true, url);
    }
    assert.equal((await c.call('probe_api', {})).result.isError, true);
  });
});

// ── registration, agent wiring, prompt, static checks ──────────────────

describe('registration and agent wiring (REQ-113, REQ-114, REQ-124)', () => {
  const read = p => readFileSync(join(ROOT, p), 'utf8');
  const agent = JSON.parse(read('.kiro/agents/page-maker.json'));
  const dev = JSON.parse(read('.kiro/agents/teletext-dev.json'));

  test('workspace mcp.json registers the server with a relative path and no secrets', () => {
    const cfg = JSON.parse(read('.kiro/settings/mcp.json'));
    const s = cfg.mcpServers['teletext-screen'];
    assert.equal(s.command, 'node');
    assert.deepEqual(s.args, ['tools/mcp/teletext-screen.mjs']);
    assert.equal(s.env, undefined);
    assert.ok(!/[A-Za-z]:[\\/]/.test(JSON.stringify(cfg)), 'no absolute path');
    assert.deepEqual([...s.autoApprove].sort(), ['list_pages', 'probe_api', 'render_page', 'validate_page']);
    assert.equal(Object.keys(cfg.mcpServers).length, 1);
  });

  test('the registered command really starts a working server', async () => {
    const s = JSON.parse(read('.kiro/settings/mcp.json')).mcpServers['teletext-screen'];
    const child = spawn(s.command === 'node' ? process.execPath : s.command, s.args, { cwd: ROOT, stdio: ['pipe', 'pipe', 'inherit'] });
    const out = await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('no reply')), 10000);
      child.stdout.once('data', d => { clearTimeout(t); res(String(d)); });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n');
    });
    child.stdin.end();
    assert.equal(JSON.parse(out).result.tools.length, 4);
  });

  test('page-maker can see the MCP tools and has read, write and shell', () => {
    assert.equal(agent.name, 'page-maker');
    for (const t of ['read', 'write', 'shell', '@teletext-screen']) assert.ok(agent.tools.includes(t), t);
    assert.equal(agent.includeMcpJson, true);
    assert.ok(!agent.tools.includes('*'), 'tools are named, not wildcarded');
  });

  test('page-maker loads the three steering files', () => {
    assert.deepEqual(agent.resources, ['file://.kiro/steering/product.md', 'file://.kiro/steering/structure.md', 'file://.kiro/steering/tech.md']);
    for (const r of agent.resources) readFileSync(join(ROOT, r.slice('file://'.length)));
  });

  test('page-maker has the same three hooks as teletext-dev, using existing scripts', () => {
    assert.deepEqual(agent.hooks, dev.hooks);
    assert.deepEqual(agent.hooks.map(h => h.trigger), ['SessionStart', 'PostToolUse', 'Stop']);
    for (const h of agent.hooks) {
      const script = h.action.command.replace(/^node /, '');
      assert.ok(readFileSync(join(ROOT, script)).length > 0, script);
    }
  });

  test('the prompt encodes the ten steps, the refusal rule and the Lost Broadcast ban', () => {
    const p = agent.prompt;
    const steps = [...p.matchAll(/^(\d+)\. ([A-Z ]+)\./gm)].map(m => `${m[1]} ${m[2].trim()}`);
    assert.deepEqual(steps, ['1 PROBE', '2 SPEC', '3 SOURCE', '4 PAGE', '5 LOOK', '6 TESTS', '7 INDEX AND README', '8 LOST BROADCAST', '9 CHECK', '10 LOG']);
    for (const s of [
      'probe_api', 'verdict.usableFromBrowser', 'looksLikeKeyRequired', 'Refuse politely', 'Never ask for, store or write an API key',
      '.kiro/specs/page-from-api/', 'EARS', 'next free REQ ids', 'next free T ids',
      'sources/<name>.js', 'AbortSignal.timeout(8000)', 'never throws', 'pages/<NNN>.json', 'render_page',
      'test/pages-from-api.test.js', 'test/fixtures/<name>.json', 'API_PAGES', 'pages/100.json', 'README.md',
      'Never touch it', 'engine/lost.js', 'pages/777.json', 'lostLine', 'reveal: true',
      'node tools/validate-pages.mjs', 'node --test "test/*.test.js" test/grid-invariant.js',
      'docs/kiro-sessions/LOG.md', 'exactly five lines',
      // Rules round 2 (REQ-153 to REQ-160)
      'at most three endpoints', 'Promise.allSettled', 'ttl.ep.<source>.<endpoint>', 'LIVE, CACHED or NO DATA', 'sourceUrls',
      'from 600 to 799 except 777 and 778', 'steps of 10', 'never renumber', 'engine/mosaic.js', 'allowed list',
      'listRows', 'first empty slot', 'no empty slot', 'append its number to the end of the "kiosk" array', 'REFUSED:',
      'endpoints: [',
    ]) assert.ok(p.includes(s), `prompt must mention: ${s}`);
    assert.ok(!p.includes('No imports from engine/'), 'the old import ban was replaced by the allowed list');
    assert.ok(!p.includes('rows 16 to 20'), 'the old index row rule is gone');
    assert.ok(!p.includes('next free hundred above 500'), 'the old numbering rule is gone');
  });

  test('the docs and steering use the same single test command and no per-file list', () => {
    const cmd = 'node --test "test/*.test.js" test/grid-invariant.js';
    for (const f of ['README.md', 'docs/kiro-sessions/README.md', '.kiro/steering/tech.md', '.kiro/hooks/run-tests-on-engine-save.json', '.kiro/specs/page-from-api/tasks.md']) {
      const t = read(f).replace(/\\"/g, '"');
      assert.ok(t.includes(cmd), `${f} must contain the test command`);
      assert.ok(!/test\/renderer\.test\.js test\/grid-invariant\.js test\/sources/.test(t), `${f} must not list test files one by one`);
    }
  });

  test('structure and tech steering describe the new tooling', () => {
    const s = read('.kiro/steering/structure.md');
    for (const n of ['tools/mcp/', 'teletext-screen.mjs', '.kiro/settings/mcp.json', 'page-maker.json', 'docs/kiro-sessions/', 'mcp.test.js', 'pages-from-api.test.js', 'fixtures/', 'page-from-api/']) {
      assert.ok(s.includes(n), `structure.md: ${n}`);
    }
    assert.match(read('.kiro/steering/tech.md'), /dev-only tooling[^\n]*Node built-ins/i);
  });
});

describe('static checks on the server file (REQ-103, REQ-105)', () => {
  const src = readFileSync(SERVER, 'utf8');

  test('imports only node: built-ins and repo files', () => {
    const specs = [...src.matchAll(/^import .*? from '([^']+)'/gm)].map(m => m[1]);
    assert.ok(specs.length >= 5);
    for (const s of specs) assert.ok(s.startsWith('node:') || s.startsWith('../'), s);
    assert.ok(!/\brequire\(/.test(src));
  });

  test('stdout is written in exactly one place and nothing logs to it', () => {
    assert.equal((src.match(/process\.stdout\.write/g) ?? []).length, 1);
    assert.ok(!/console\.(log|info|debug)/.test(src));
  });

  test('the server never writes files or spawns processes', () => {
    assert.ok(!/writeFile|appendFile|mkdir|unlink|rmSync|child_process|spawn|exec\(/.test(src));
  });

  test('importing the validator has no side effects and the CLI still works', async () => {
    const { spawnSync } = await import('node:child_process');
    const r = spawnSync(process.execPath, ['tools/validate-pages.mjs'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /All \d+ page file\(s\) are valid\./);
  });
});
