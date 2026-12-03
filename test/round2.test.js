/**
 * test/round2.test.js
 * Authentic Display, Round 2 (REQ-166 to REQ-181): keys, kiosk run log,
 * page 910, snapshots, skill. No network, no browser.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

// ── REQ-166 / REQ-167: keys ─────────────────────────────────────────────

describe('REQ-166: F5, F6 and Ctrl+R belong to the browser', () => {
  let keydown;
  const events = [];
  async function setup() {
    if (keydown) return;
    globalThis.window = {
      addEventListener(type, fn) { if (type === 'keydown') keydown = fn; },
      dispatchEvent(e) { events.push(e); return true; },
    };
    globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
    globalThis.document = { querySelectorAll: () => [], getElementById: () => null };
    const nav = await import('../engine/navigator.js');
    nav.initNavigator({ children: [] });
  }
  function press(key, mods = {}) {
    let prevented = false;
    keydown({ key, ctrlKey: false, altKey: false, metaKey: false, ...mods, preventDefault() { prevented = true; } });
    return prevented;
  }

  test('F5 and F6 are not handled and not prevented', async () => {
    await setup();
    events.length = 0;
    assert.equal(press('F5'), false);
    assert.equal(press('F6'), false);
    assert.equal(events.length, 0, 'no hold-change or reveal-change event');
  });

  test('Ctrl+R, Ctrl+Shift+R and Cmd+R are not prevented and do not toggle REVEAL', async () => {
    await setup();
    events.length = 0;
    assert.equal(press('r', { ctrlKey: true }), false);
    assert.equal(press('R', { ctrlKey: true }), false);
    assert.equal(press('r', { metaKey: true }), false);
    assert.equal(press('F5', { ctrlKey: true }), false);
    assert.equal(events.length, 0);
  });

  test('h toggles HOLD and r toggles REVEAL', async () => {
    await setup();
    events.length = 0;
    assert.equal(press('h'), true);
    assert.equal(press('H'), true);
    assert.equal(press('r'), true);
    assert.deepEqual(events.map(e => e.type), ['hold-change', 'hold-change', 'reveal-change']);
    assert.deepEqual(events.map(e => e.detail.active), [true, false, true]);
    press('r'); // leave REVEAL off for other tests
  });

  test('F1 to F4 and digits are still handled', async () => {
    await setup();
    assert.equal(press('F1'), true);
    assert.equal(press('F4'), true);
    assert.equal(press('7'), true);
  });
});

describe('REQ-167: help text names only the keys that work', () => {
  const pageText = n => JSON.parse(read('pages', `${n}.json`)).rows.map(r => r.cells).join('\n');

  test('page 101 says h and r, and names no F5 or F6', () => {
    const t = pageText(101);
    assert.match(t, /HOLD\s+\(key: h\)/);
    assert.match(t, /REVEAL\s+\(key: r\)/);
    assert.doesNotMatch(t, /F5|F6/);
  });

  test('page 100 keeps its key line', () => {
    assert.match(pageText(100), /h=HOLD\s+r=REVEAL\s+F1-F4=Fastext/);
  });

  test('no page, engine file or README key table names F5 or F6 as a product key', () => {
    const files = [
      ...readdirSync(join(ROOT, 'pages')).map(f => ['pages', f]),
      ...readdirSync(join(ROOT, 'engine')).map(f => ['engine', f]),
    ];
    for (const f of files) assert.doesNotMatch(read(...f), /\bF[56]\b/, f.join('/'));
    const readme = read('README.md');
    const keyTable = readme.split(/^## /m).find(s => s.startsWith('Navigating')) ?? '';
    assert.match(keyTable, /\| Hold sub-pages \| `h` \|/);
    assert.match(keyTable, /\| Reveal concealed text \| `r` \|/);
    assert.doesNotMatch(keyTable.replace(/\| Reload[^\n]*/, ''), /\bF[56]\b/);
  });

  test('the page 777 hint says (r)', () => {
    assert.match(read('engine', 'lost-view.js'), /press REVEAL \(r\) on the/);
  });
});

// ── REQ-168 to REQ-171: kiosk log core ──────────────────────────────────

import { createKioskLog, classifyResource, formatDuration, formatBytes, KIOSK_LOG_KEY } from '../engine/kiosk-log.js';

function memStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    m,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
  };
}
function clock(start = Date.parse('2026-12-03T00:00:00Z')) {
  const c = { t: start, now: () => c.t, tick(ms) { c.t += ms; return c; } };
  return c;
}
const OWN = 'https://example.test';

describe('REQ-168: log core, one key, injected clock and storage', () => {
  test('engine/kiosk-log.js has no imports and no DOM or global timers', () => {
    const src = read('engine', 'kiosk-log.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /^\s*import\s/m);
    assert.doesNotMatch(src, /\b(document|window|localStorage|setTimeout|setInterval|performance)\b(?!\.)/);
    assert.doesNotMatch(src, /document\.|window\.|globalThis/);
  });

  test('start creates the log under the one namespaced key; a second start is a reload', () => {
    const st = memStorage(); const c = clock();
    const log = createKioskLog({ storage: st, now: c.now });
    const s = log.start();
    assert.equal(s.startedAt, '2026-12-03T00:00:00Z');
    assert.deepEqual([...st.m.keys()], [KIOSK_LOG_KEY]);
    assert.equal(KIOSK_LOG_KEY, 'ttl.kiosklog.v1');
    c.tick(60000);
    const again = createKioskLog({ storage: st, now: c.now }).start();
    assert.equal(again.startedAt, '2026-12-03T00:00:00Z', 'first start time is kept');
    assert.equal(again.reloads, 1);
    assert.equal(createKioskLog({ storage: st, now: c.now }).start().reloads, 2);
  });

  test('missing, throwing, invalid or foreign-shaped storage starts empty and never throws', () => {
    const c = clock();
    const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('x'); } };
    for (const storage of [undefined, null, throwing, memStorage({ [KIOSK_LOG_KEY]: '{oops' }),
      memStorage({ [KIOSK_LOG_KEY]: '[1,2]' }), memStorage({ [KIOSK_LOG_KEY]: '{"startedAt":5}' })]) {
      const log = createKioskLog({ storage, now: c.now });
      assert.equal(log.read(), null);
      assert.equal(log.start().turns, 0);
      log.turn(100); log.turn(200); log.fetchResult('weather', false, 'x'); log.paused(); log.beat(true); log.beat(true);
      log.addResource({ name: 'a.js', transferSize: 5 }, OWN);
      log.reset();
    }
  });

  test('negative, NaN and fractional stored counters are coerced', () => {
    const st = memStorage({ [KIOSK_LOG_KEY]: JSON.stringify({ startedAt: '2026-12-03T00:00:00Z', turns: -4, visibleMs: 'x', pauses: 2.9, fetches: { w: { attempts: 3, failures: -1 } } }) });
    const s = createKioskLog({ storage: st, now: clock().now }).read();
    assert.equal(s.turns, 0); assert.equal(s.visibleMs, 0); assert.equal(s.pauses, 2);
    assert.deepEqual(s.fetches.w, { attempts: 3, failures: 0 });
  });

  test('reset removes the log and starts a new run now; nothing else in storage is touched', () => {
    const st = memStorage({ 'ttl.lost.v1': 'keep', 'ttl.crt.v1': '0', tt_cache_weather: '{}' });
    const c = clock(); const log = createKioskLog({ storage: st, now: c.now });
    log.start(); log.paused(); c.tick(5000);
    const s = log.reset();
    assert.equal(s.pauses, 0);
    assert.equal(s.startedAt, '2026-12-03T00:00:05Z');
    assert.equal(st.getItem('ttl.lost.v1'), 'keep');
    assert.equal(st.getItem('ttl.crt.v1'), '0');
    assert.equal(st.getItem('tt_cache_weather'), '{}');
  });

  test('two logs on one storage add up instead of overwriting', () => {
    const st = memStorage(); const c = clock();
    const a = createKioskLog({ storage: st, now: c.now }); const b = createKioskLog({ storage: st, now: c.now });
    a.start(); a.paused(); b.paused(); a.fetchResult('iss', true); b.fetchResult('iss', true);
    const s = a.read();
    assert.equal(s.pauses, 2); assert.equal(s.fetches.iss.attempts, 2);
  });
});

describe('REQ-169: visible running time', () => {
  function run(beats) {
    const st = memStorage(); const c = clock(); const log = createKioskLog({ storage: st, now: c.now });
    log.start();
    for (const [dt, vis] of beats) { c.tick(dt); log.beat(vis); }
    return log.read();
  }
  test('the first beat adds nothing; visible gaps of one beat add up', () => {
    assert.equal(run([[0, true]]).visibleMs, 0);
    assert.equal(run([[0, true], [5000, true], [5000, true]]).visibleMs, 10000);
  });
  test('a gap of exactly three beats counts, longer is sleep and is ignored', () => {
    const ok = run([[0, true], [15000, true]]);
    assert.equal(ok.visibleMs, 15000); assert.equal(ok.gapsIgnored, 0);
    const slept = run([[0, true], [5000, true], [8 * 3600 * 1000, true], [5000, true]]);
    assert.equal(slept.visibleMs, 10000, 'the 8 h sleep is not counted');
    assert.equal(slept.gapsIgnored, 1);
  });
  test('time while hidden is not counted; time up to the hide event is', () => {
    const s = run([[0, true], [4000, false], [5000, false], [5000, true], [5000, true]]);
    assert.equal(s.visibleMs, 4000 + 5000, 'visible 0-4 s, then hidden, then the 5 s after becoming visible again');
  });
  test('a clock that jumps back is not counted', () => {
    const s = run([[0, true], [-60000, true]]);
    assert.equal(s.visibleMs, 0); assert.equal(s.gapsIgnored, 1);
  });
  test('visible time never exceeds elapsed time', () => {
    const st = memStorage(); const c = clock(); const log = createKioskLog({ storage: st, now: c.now });
    log.start(); const t0 = c.t;
    for (let i = 0; i < 200; i++) { c.tick(i % 7 === 0 ? 40000 : 5000); log.beat(i % 3 !== 0); }
    assert.ok(log.read().visibleMs <= c.t - t0);
  });
});

describe('REQ-170: counters', () => {
  test('a turn is a change of page within the document; the first page is not a turn', () => {
    const log = createKioskLog({ storage: memStorage(), now: clock().now }); log.start();
    log.turn(100); log.turn(100); log.turn(200); log.turn(200); log.turn(100);
    assert.equal(log.read().turns, 2);
  });
  test('fetch attempts and failures per source; last failure keeps time, source and a cut reason', () => {
    const c = clock(); const log = createKioskLog({ storage: memStorage(), now: c.now }); log.start();
    log.fetchResult('weather', true);
    c.tick(90000);
    log.fetchResult('weather', false, 'x'.repeat(200));
    log.fetchResult('iss', false, 'HTTP 503');
    const s = log.read();
    assert.deepEqual(s.fetches.weather, { attempts: 2, failures: 1 });
    assert.deepEqual(s.fetches.iss, { attempts: 1, failures: 1 });
    assert.deepEqual(s.lastFailure, { at: '2026-12-03T00:01:30Z', source: 'iss', reason: 'HTTP 503' });
    log.fetchResult('weather', false, 'y'.repeat(200));
    assert.equal(log.read().lastFailure.reason.length, 60);
  });
  test('paused() counts every call; reloads count restarts', () => {
    const log = createKioskLog({ storage: memStorage(), now: clock().now }); log.start();
    log.paused(); log.paused();
    assert.equal(log.read().pauses, 2);
  });
});

describe('REQ-171: bytes and unmeasured requests', () => {
  const add = (log, e) => log.addResource(e, OWN);
  test('classes: navigation and json are page, js is script, fonts, cross-origin is api', () => {
    const log = createKioskLog({ storage: memStorage(), now: clock().now }); log.start();
    add(log, { entryType: 'navigation', name: `${OWN}/`, transferSize: 3000 });
    add(log, { name: `${OWN}/pages/200.json`, transferSize: 900, encodedBodySize: 600, decodedBodySize: 2000 });
    add(log, { name: `${OWN}/style.css`, transferSize: 100 });
    add(log, { name: `${OWN}/engine/main.js`, transferSize: 7000 });
    add(log, { name: `${OWN}/engine/x.mjs`, transferSize: 1 });
    add(log, { name: `${OWN}/fonts/bedstead.woff2`, transferSize: 52000 });
    add(log, { name: 'https://api.open-meteo.com/v1/forecast?x=1', transferSize: 1500, encodedBodySize: 1200, decodedBodySize: 4000 });
    const b = log.read().bytes;
    assert.deepEqual(b, { page: 3000 + 900 + 100, script: 7001, font: 52000, api: 1500 });
    assert.equal(log.read().unmeasured, 0);
  });
  test('a cross-origin entry with all sizes 0 is unmeasured, not 0 bytes', () => {
    const log = createKioskLog({ storage: memStorage(), now: clock().now }); log.start();
    add(log, { name: 'https://api.wheretheiss.at/v1/satellites/25544', transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 });
    add(log, { name: 'https://api.wheretheiss.at/v1/satellites/25544', transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 });
    const s = log.read();
    assert.equal(s.unmeasured, 2);
    assert.deepEqual(s.bytes, { page: 0, script: 0, font: 0, api: 0 });
  });
  test('a same-origin cache hit is 0 bytes and not unmeasured; a cross-origin hit with body sizes is 0 bytes, measured', () => {
    assert.deepEqual(classifyResource({ name: `${OWN}/a.js`, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 }, OWN), { kind: 'bytes', cls: 'script', bytes: 0 });
    assert.deepEqual(classifyResource({ name: 'https://x.test/a', transferSize: 0, encodedBodySize: 300, decodedBodySize: 900 }, OWN), { kind: 'bytes', cls: 'api', bytes: 0 });
  });
  test('malformed entries do not throw', () => {
    const log = createKioskLog({ storage: memStorage(), now: clock().now }); log.start();
    for (const e of [{}, null, { name: 5, transferSize: 'x' }, { name: '::::', transferSize: -3 }]) add(log, e);
  });
  test('formatters', () => {
    assert.equal(formatDuration(45000), '45s');
    assert.equal(formatDuration(12 * 60000 + 5000), '12m 05s');
    assert.equal(formatDuration((47 * 60 + 12) * 60000), '47h 12m');
    assert.equal(formatDuration((2 * 24 + 3) * 3600000), '2d 03h');
    assert.equal(formatDuration(-5), '0s');
    assert.equal(formatBytes(812), '812 B');
    assert.equal(formatBytes(18400), '18.4 kB');
    assert.equal(formatBytes(2310000), '2.31 MB');
  });
});

// ── REQ-172: runtime glue ───────────────────────────────────────────────

import { createKioskLogRuntime, createResetGate, kioskLogBindings, shortStamp, localStamp, zoneOffset, SOURCE_ORDER } from '../engine/kiosk-log-view.js';
import { registerTimer, releaseTimer, cancelAll, timerCount } from '../engine/timers.js';
import { createKiosk, normaliseKioskPages } from '../engine/kiosk.js';
import { resolveBindings, enforceRowCells, PLACEHOLDER } from '../engine/renderer.js';

function fakeTimers(c) {
  const t = { list: new Map(), next: 1 };
  t.set = (fn, ms) => { const id = t.next++; t.list.set(id, { fn, at: c.t + ms }); return id; };
  t.clear = id => { t.list.delete(id); };
  t.advance = ms => {
    const end = c.t + ms;
    for (;;) {
      const due = [...t.list.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      t.list.delete(due[0]); c.t = Math.max(c.t, due[1].at); due[1].fn();
    }
    c.t = end;
  };
  return t;
}
function fakeDoc(state = 'visible') {
  const d = { visibilityState: state, listeners: [], addEventListener(t, f) { if (t === 'visibilitychange') d.listeners.push(f); }, removeEventListener(t, f) { d.listeners = d.listeners.filter(x => x !== f); } };
  d.set = s => { d.visibilityState = s; d.listeners.forEach(f => f()); };
  return d;
}

describe('REQ-172: kiosk log runtime', () => {
  function build(over = {}) {
    cancelAll();
    const c = clock(); const t = fakeTimers(c); const doc = fakeDoc();
    const log = createKioskLog({ storage: memStorage(), now: c.now });
    let feed = null;
    const rt = createKioskLogRuntime({
      log, doc, registerTimer, releaseTimer, setTimer: t.set, clearTimer: t.clear,
      observe: cb => { feed = cb; }, ownOrigin: OWN,
      perf: { getEntriesByType: () => [{ name: `${OWN}/`, transferSize: 4000 }] }, ...over,
    });
    return { c, t, doc, log, rt, feed: e => feed(e) };
  }

  test('heartbeat adds visible time every 5 s and the timer is registered in timers.js', () => {
    const { t, log, rt } = build();
    rt.start();
    assert.equal(timerCount(), 1);
    t.advance(30000);
    assert.equal(log.read().visibleMs, 30000);
    assert.equal(timerCount(), 1, 'one pending heartbeat');
    rt.stop();
    assert.equal(timerCount(), 0);
  });

  test('cancelAll() (a navigation) kills the heartbeat and arm() restores it', () => {
    const { t, log, rt } = build();
    rt.start();
    // navigateTo(): cancelAll() clears the id; the fake timer table is cleared with it
    cancelAll(); t.list.clear();
    rt.arm();
    t.advance(10000);
    assert.equal(log.read().visibleMs, 10000);
    rt.stop();
  });

  test('a hidden tab counts nothing; visibilitychange beats at once', () => {
    const { c, t, doc, log, rt } = build();
    rt.start();
    t.advance(10000);
    doc.set('hidden');
    t.advance(60000);
    assert.equal(log.read().visibleMs, 10000);
    doc.set('visible');
    c.t += 5000; t.advance(0); doc.set('visible');
    assert.ok(log.read().visibleMs >= 10000);
    rt.stop();
  });

  test('sleep: a heartbeat that fires hours late adds nothing for the gap', () => {
    const { c, t, log, rt } = build();
    rt.start();
    t.advance(10000);
    c.t += 6 * 3600 * 1000; // the machine slept; the pending timer fires on wake
    t.advance(5000);
    const s = log.read();
    assert.ok(s.visibleMs <= 15000, `visibleMs ${s.visibleMs}`);
    assert.ok(s.gapsIgnored >= 1);
    rt.stop();
  });

  test('navigation entry and observed resource entries reach the log', () => {
    const { log, rt, feed } = build();
    rt.start();
    assert.equal(log.read().bytes.page, 4000);
    feed([{ name: `${OWN}/engine/main.js`, transferSize: 7000 }, { name: 'https://api.open-meteo.com/v1/forecast', transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 }]);
    const s = log.read();
    assert.equal(s.bytes.script, 7000); assert.equal(s.unmeasured, 1);
    rt.stop();
  });

  test('a missing observer or navigation timing does not stop the log', () => {
    const { t, log, rt } = build({ observe: () => { throw new Error('no PerformanceObserver'); }, perf: null });
    rt.start(); t.advance(5000);
    assert.equal(log.read().visibleMs, 5000);
    rt.stop();
  });

  test('main.js uses one fetchSource() for the page loader, the ISS refresh and the bulletin loader', () => {
    const main = read('engine', 'main.js');
    assert.match(main, /async function fetchSource\(name\)/);
    assert.doesNotMatch(main, /mod\.fetch\(\)/);
    assert.equal((main.match(/fetchSource\(/g) ?? []).length >= 4, true);
    assert.match(main, /_log\.fetchResult\(name, /);
    assert.match(main, /_logRuntime\.arm\(\);\s*_log\.turn\(pageNum\)/);
    assert.match(main, /onPause: \(\) => _log\.paused\(\)/);
    assert.match(main, /if \(opts\.kiosk\) initKiosk\(\)/, 'the log runs in kiosk mode only');
  });
});

describe('REQ-170: onPause fires when a pause starts, not when it is extended', () => {
  test('rotation pauses counted once per pause', () => {
    const c = clock(); const t = fakeTimers(c); let pauses = 0;
    const k = createKiosk({ now: c.now, navigate() {}, current: () => 100, registerTimer, releaseTimer, setTimer: t.set, clearTimer: t.clear, onPause: () => { pauses += 1; } });
    k.arm();
    k.interact(); k.interact(); k.interact();
    assert.equal(pauses, 1);
    c.t += 61000;
    k.interact();
    assert.equal(pauses, 2);
    k.stop(); cancelAll();
  });
});

// ── REQ-173 / REQ-174: page 910 ─────────────────────────────────────────

describe('REQ-173: page 910', () => {
  const def = JSON.parse(read('pages', '910.json'));
  const state = {
    startedAt: '2026-12-01T00:30:00Z', visibleMs: (49 * 60 + 5) * 60000, gapsIgnored: 2, turns: 8412,
    fetches: { weather: { attempts: 120, failures: 3 }, iss: { attempts: 99999, failures: 12345 } },
    lastFailure: { at: '2026-12-03T11:02:00Z', source: 'weather', reason: 'Weather fetch failed: HTTP 503 from upstream gateway timeout' },
    bytes: { page: 5000, script: 70000, font: 52000, api: 1900000 }, apiBodies: 2500, unmeasured: 37, reloads: 3, pauses: 12,
  };

  test('static layout: view kiosklog, no source, red key to 100, 24 rows, double-height rows followed by blank rows', () => {
    assert.equal(def.page, 910); assert.equal(def.title, 'KIOSK LOG'); assert.equal(def.view, 'kiosklog');
    assert.equal(def.source, undefined);
    assert.equal(def.fastext.red, 100);
    assert.equal(def.rows.length, 24);
    def.rows.forEach((r, i) => {
      if (r.doubleHeight) assert.equal(def.rows[i + 1].cells.trim(), '', `row ${i + 1} below a double-height row is blank`);
    });
    assert.ok(def.rows.filter(r => r.doubleHeight).length >= 4);
  });

  test('states plainly what is measured and what is not', () => {
    const text = def.rows.map(r => r.cells).join('\n');
    assert.match(text, /Time: tab visible and awake, 5 s beat/);
    assert.match(text, /SITE FILES: own page, js, font, JSON/);
    assert.match(text, /API BODIES: JSON text, uncompressed,\s+measured in script\. API sizes hidden\./);
    assert.match(text, /RESET LOG|\{\{resetLine\}\}/);
  });

  test('with a log: every rendered row is exactly 40 cells, in palette colours, even with huge numbers', () => {
    const page = resolveBindings(def, kioskLogBindings(state, Date.parse('2026-12-03T12:00:00Z'), { tzOffsetMin: 0 }));
    assert.equal(page.rows.length, 24);
    for (const r of page.rows) assert.equal(r.cells.length, 40);
    const text = page.rows.map(r => r.cells.map(c => c.ch).join(''));
    assert.match(text[1], /KIOSK LOG\s+since 01Dec 00:30 \+00:00/);
    assert.match(text[4], /SHOWN\s+2d 01h/);
    assert.match(text[6], /TURNS\s+8412/);
    assert.match(text[8], /FETCH 100119\s+FAIL 12348/);
    assert.match(text[10], /SITE FILES 127\.0 kB/, 'own files only: the api class is not in it');
    assert.match(text[12], /API BODIES 2\.5 kB/);
    assert.match(text[13], /Reload 3\s+Pause 12\s+API hidden 37/);
    assert.match(text[14], /Last fail 03Dec 11:02 weather: Wea/);
    assert.match(text[16], /weather 120\/3/);
    assert.match(text[17], /iss 99999\/12345|currency -/);
  });

  test('byte breakdown is split over two rows that fit; since time is local with its zone offset (REQ-185, REQ-186)', () => {
    const run = tz => resolveBindings(def, kioskLogBindings({ ...state, bytes: { page: 5000, script: 70000, font: 52200, api: 1900000 } }, Date.parse('2026-12-03T12:00:00Z'), { tzOffsetMin: tz }));
    const text = run(0).rows.map(r => r.cells.map(c => c.ch).join(''));
    assert.match(text[11], /^ page 5\.0 kB js 70\.0 kB font 52\.2 kB\s*$/);
    assert.ok(!/1\.90 MB/.test(text.join('\n')), 'the api class is not shown');
    // largest values still fit in 40 cells without a cut
    const big = kioskLogBindings({ ...state, bytes: { page: 9.99e11, script: 9.99e11, font: 9.99e11, api: 9.99e11 } }, 0, { tzOffsetMin: 0 });
    assert.ok(big.dataSplitA.length <= 40 && big.dataTotal.length <= 40 && big.apiBodies.length <= 40 && big.counts.length <= 40);
    // 2026-12-01T00:30Z is 09:30 in +09:00 and 21:00 the day before in -03:30
    assert.match(run(540).rows[1].cells.map(c => c.ch).join(''), /since 01Dec 09:30 \+09:00/);
    assert.match(run(-210).rows[1].cells.map(c => c.ch).join(''), /since 30Nov 21:00 -03:30/);
    assert.equal(localStamp('2026-12-03T09:14:55Z', 330), '03Dec 14:44');
    assert.equal(zoneOffset('2026-12-03T09:14:55Z', 330), '+05:30');
    assert.equal(localStamp('nope', 0), '??');
    // default zone: the browser's own offset for that date
    const d = '2026-07-01T12:00:00Z';
    assert.equal(zoneOffset(d), zoneOffset(d, -new Date(d).getTimezoneOffset()));
  });

  test('without a log: says so in words and shows no zeros as data', () => {
    const b = kioskLogBindings(null, Date.now());
    const page = resolveBindings(def, b);
    const text = page.rows.map(r => r.cells.map(c => c.ch).join('')).join('\n');
    assert.match(text, /NO LOG YET/);
    assert.match(text, /\?kiosk=1/);
    assert.doesNotMatch(text.split('\n').slice(1, 22).join('\n'), /\b0\b/);
  });

  test('every source of the site has a slot; extra sources follow', () => {
    assert.deepEqual(SOURCE_ORDER, ['weather', 'earthquakes', 'currency', 'iss', 'airquality', 'daejeon', 'auction']);
    const sources = readdirSync(join(ROOT, 'sources')).map(f => f.replace(/\.js$/, '')).sort();
    assert.deepEqual([...SOURCE_ORDER].sort(), sources, 'a new adapter needs a slot in SOURCE_ORDER');
    const b = kioskLogBindings({ ...state, fetches: { zeta: { attempts: 1, failures: 0 } } }, 0);
    assert.match(b.s2, /\+3 more sources/, 'a seventh, eighth and ninth source are announced, not dropped');
    const one = kioskLogBindings({ ...state, fetches: { zeta: { attempts: 1, failures: 0 } } }, 0);
    assert.match(one.s2, /\+3 more/);
  });

  test('shortStamp', () => {
    assert.equal(shortStamp('2026-12-03T09:14:55Z'), '03Dec 09:14');
    assert.equal(shortStamp('nope'), '??');
  });

  test('listed on page 100, not in the kiosk list, and the rotation drops it', () => {
    const idx = JSON.parse(read('pages', '100.json'));
    assert.ok(idx.rows.slice(idx.listRows[0], idx.listRows[1] + 1).some(r => /\b910 Kiosk log/.test(r.cells)));
    assert.ok(!idx.kiosk.includes(910));
    assert.deepEqual(normaliseKioskPages([100, 910, 777, 200]), [100, 200]);
  });

  test('the validator rejects 910 in the kiosk array', async () => {
    const { validateKiosk } = await import('../tools/validate-pages.mjs');
    const pages = new Map([[100, { kiosk: [100, 910] }], [910, {}]]);
    assert.match(validateKiosk(pages).join('\n'), /must not include page 910/);
  });

  test('main.js draws it through the timer registry, not setInterval', () => {
    const main = read('engine', 'main.js');
    assert.match(main, /pageDef\.view === 'kiosklog'/);
    assert.match(main, /registerTimer\(setTimeout\(\(\) => \{\s*if \(navToken === _navToken\) renderKioskLogPage/);
    assert.doesNotMatch(main, /setInterval/);
    assert.doesNotMatch(read('engine', 'kiosk-log-view.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), /\b(document|window|localStorage)\b\./);
  });
});

describe('REQ-174: reset', () => {
  test('two presses within 5 s reset; one press, or two far apart, do not', () => {
    const c = clock(); const g = createResetGate({ now: c.now });
    assert.equal(g.armed(), false);
    assert.equal(g.press(), 'confirm'); assert.equal(g.armed(), true);
    c.t += 2000;
    assert.equal(g.press(), 'reset'); assert.equal(g.armed(), false);
    assert.equal(g.press(), 'confirm');
    c.t += 5001;
    assert.equal(g.armed(), false);
    assert.equal(g.press(), 'confirm', 'a late second press starts again');
    g.disarm(); assert.equal(g.armed(), false);
  });

  test('the prompt shows after the first press, and the reset key is documented', () => {
    assert.match(kioskLogBindings(null, 0, { confirm: true }).resetLine, /PRESS x AGAIN TO RESET THE LOG/);
    assert.match(kioskLogBindings(null, 0).resetLine, /RESET LOG: press x twice within 5 s/);
    assert.match(read('pages', '101.json'), /910 = log \(x x resets\)/);
    const main = read('engine', 'main.js');
    assert.match(main, /_currentPageNum !== 910/);
  });

  test('main.js resets only the kiosk log', () => {
    const main = read('engine', 'main.js');
    assert.match(main, /_log\.reset\(\)/);
    assert.doesNotMatch(main.split('_log.reset()')[0].split('\n').slice(-6).join('\n'), /clearCache|removeItem/);
  });
});

// ── REQ-175 to REQ-178: snapshots ───────────────────────────────────────

import { resolveSource, parseSnapshot, snapshotMarkerText, snapshotMarkerCells, snapshotUrl } from '../engine/snapshot.js';
import { observedAt, buildSnapshot, fixtureBodies } from '../tools/refresh-snapshots.mjs';

const SNAP_SOURCES = ['weather', 'earthquakes', 'currency', 'iss', 'airquality', 'daejeon'];
const snapFile = name => JSON.parse(read('data', 'snapshots', `${name}.json`));

function deps({ live, cache = null, snap = undefined }) {
  const writes = [];
  return {
    writes,
    source: 'weather',
    fetchLive: typeof live === 'function' ? live : async () => live,
    readCache: () => cache,
    writeCache: (s, p) => writes.push([s, p]),
    loadSnapshot: async () => snap,
  };
}
const goodSnap = { source: 'weather', recordedAt: '2026-12-03T03:36:05Z', basis: 'live', result: { bindings: { Seoul_temp: ' 11°C' }, fetchTime: '2026-12-03T03:36:05Z', sourceUrl: 'u' } };
const liveOk = { bindings: { Seoul_temp: ' 99°C' }, fetchTime: '2026-12-05T00:00:00Z', sourceUrl: 'u' };
const cacheHit = { payload: { bindings: { Seoul_temp: ' 55°C' }, sourceUrl: 'u' }, timestamp: '2026-12-04T00:00:00Z' };

describe('REQ-176: live beats cache beats snapshot', () => {
  test('live wins over both, is written to the cache, and no marker is implied', async () => {
    const d = deps({ live: liveOk, cache: cacheHit, snap: goodSnap });
    const r = await resolveSource(d);
    assert.equal(r.origin, 'live'); assert.equal(r.result.bindings.Seoul_temp, ' 99°C');
    assert.equal(d.writes.length, 1);
    assert.equal(r.recordedAt, undefined);
  });

  test('cache wins over the snapshot when the live fetch fails (error result or exception)', async () => {
    for (const live of [{ bindings: {}, error: 'HTTP 503' }, async () => { throw new Error('offline'); }]) {
      const d = deps({ live, cache: cacheHit, snap: goodSnap });
      const r = await resolveSource(d);
      assert.equal(r.origin, 'cache');
      assert.equal(r.result.bindings.Seoul_temp, ' 55°C');
      assert.equal(r.result.fetchTime, '2026-12-04T00:00:00Z');
      assert.equal(r.result._cached, true); assert.equal(r.result._snapshot, undefined);
      assert.equal(d.writes.length, 0);
    }
  });

  test('a failing fetch with no cache yields the snapshot, dated, and never writes it to the cache', async () => {
    for (const live of [{ bindings: {}, error: 'Weather fetch failed: x' }, null, async () => { throw new Error('offline'); }]) {
      const d = deps({ live, snap: goodSnap });
      const r = await resolveSource(d);
      assert.equal(r.origin, 'snapshot');
      assert.equal(r.result._snapshot, true);
      assert.equal(r.result.fetchTime, '2026-12-03T03:36:05Z', 'the Fetched line shows the snapshot date');
      assert.equal(r.recordedAt, '2026-12-03T03:36:05Z');
      assert.equal(d.writes.length, 0, 'a snapshot must not become a cached live copy');
      assert.match(r.error, /\S/);
    }
  });

  test('no cache and no usable snapshot yields none (the DATA ERROR page)', async () => {
    const bad = [undefined, null, {}, { source: 'weather' }, { ...goodSnap, source: 'iss' }, { ...goodSnap, recordedAt: 'yesterday' },
      { ...goodSnap, result: { bindings: {}, error: 'x' } }, { ...goodSnap, result: { bindings: [] } }, { ...goodSnap, result: null }];
    for (const snap of bad) {
      const r = await resolveSource(deps({ live: { error: 'down' }, snap }));
      assert.equal(r.origin, 'none'); assert.equal(r.result, null); assert.equal(r.error, 'down');
    }
    const throwing = deps({ live: { error: 'down' } }); throwing.loadSnapshot = async () => { throw new Error('404'); };
    assert.equal((await resolveSource(throwing)).origin, 'none');
  });

  test('with the real adapter and a dead network: snapshot; with a stored copy: cache', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
    try {
      const adapter = await import('../sources/weather.js');
      const snap = snapFile('weather');
      const none = await resolveSource({ ...deps({ live: () => adapter.fetch(), snap }) });
      assert.equal(none.origin, 'snapshot');
      assert.equal(none.result.fetchTime, snap.recordedAt);
      const cached = await resolveSource({ ...deps({ live: () => adapter.fetch(), snap, cache: cacheHit }) });
      assert.equal(cached.origin, 'cache');
    } finally { globalThis.fetch = original; }
  });

  test('snapshotUrl only accepts plain adapter names', () => {
    assert.equal(snapshotUrl('weather'), 'data/snapshots/weather.json');
    for (const bad of ['', '../x', 'a/b', 'Weather', 'a.b', undefined, 5]) assert.equal(snapUrlSafe(bad), null);
  });
});
function snapUrlSafe(v) { return snapshotUrl(v); }

describe('REQ-177: the marker row', () => {
  test('text is SNAPSHOT <DDMon> - LIVE SOURCE UNAVAILABLE, exactly 40 characters', () => {
    const tz = process.env.TZ; process.env.TZ = 'UTC'; // the marker names the local date (REQ-247); pin the zone here
    try {
      const t = snapshotMarkerText('2026-12-03T03:36:05Z');
      assert.equal(t, 'SNAPSHOT 03Dec - LIVE SOURCE UNAVAILABLE');
      assert.equal([...t].length, 40);
      assert.equal(snapshotMarkerText('2026-01-09T23:59:59Z'), 'SNAPSHOT 09Jan - LIVE SOURCE UNAVAILABLE');
    } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
    assert.equal([...snapshotMarkerText('garbage')].length, 40);
  });
  test('cells: 40, black on yellow, palette colours only', () => {
    const cells = snapshotMarkerCells('2026-12-03T03:36:05Z');
    assert.equal(cells.length, 40);
    assert.ok(cells.every(c => c.fg === 'black' && c.bg === 'yellow'));
    assert.equal(cells.map(c => c.ch).join(''), 'SNAPSHOT 03Dec - LIVE SOURCE UNAVAILABLE');
  });
  test('main.js: marker on row 23 only while a snapshot is shown, cleared on navigation and on a live ISS result', () => {
    const main = read('engine', 'main.js');
    assert.match(main, /rows\[ROWS - 1\] = \{ fg: 'black', bg: 'yellow'/);
    assert.match(main, /_snapshotMark = outcome\.origin === 'snapshot' \? outcome\.recordedAt : null;/);
    assert.match(main, /_subPageIndex = 0;\s*_snapshotMark = null;/);
    assert.match(main, /_snapshotMark = null; \/\/ a live result replaces any snapshot on screen/);
    assert.match(main, /renderPage\(_snapshotMark && !pageObj\._loading \? withSnapshotMarker/);
    assert.match(main, /resolveSource\(\{/);
  });
  test('every snapshot page renders 24 x 40 with the marker on row 23, the snapshot date in Fetched, and no ???? left', async () => {
    const pages = readdirSync(join(ROOT, 'pages')).filter(f => f.endsWith('.json')).map(f => JSON.parse(read('pages', f))).filter(p => SNAP_SOURCES.includes(p.source));
    assert.deepEqual(pages.map(p => p.source).sort(), [...SNAP_SOURCES].sort());
    for (const def of pages) {
      const snap = parseSnapshot(snapFile(def.source), def.source);
      const page = resolveBindings(def, { ...snap.result.bindings, fetchTime: snap.recordedAt, __rows__: undefined });
      const rows = page.rows.map(r => r.cells.map(c => c.ch).join(''));
      assert.equal(rows.length, 24);
      for (const r of page.rows) assert.equal(r.cells.length, 40);
      const fetched = rows.find(r => /Fetched:/.test(r));
      assert.ok(fetched.includes(snap.recordedAt), `${def.source}: Fetched shows ${snap.recordedAt}: "${fetched}"`);
      for (const r of rows) assert.ok(!r.includes(PLACEHOLDER) && !/\?\?\?\?/.test(r), `${def.source}: unresolved binding in "${r}"`);
    }
  });
});

describe('REQ-175: the bundled snapshot files', () => {
  test('one file per adapter, and no file without an adapter', () => {
    const files = readdirSync(join(ROOT, 'data', 'snapshots')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();
    // 'auction' reads a committed file written by CI (data/auction/latest.json); it has no snapshot on purpose (REQ-235)
    const adapters = readdirSync(join(ROOT, 'sources')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).filter(n => n !== 'auction').sort();
    assert.deepEqual(files, adapters);
    assert.deepEqual(files, [...SNAP_SOURCES].sort());
  });
  for (const name of SNAP_SOURCES) {
    test(`${name}: valid shape, no error, fetchTime equals recordedAt, small, no secrets`, () => {
      const raw = read('data', 'snapshots', `${name}.json`);
      const snap = JSON.parse(raw);
      const ok = parseSnapshot(snap, name);
      assert.ok(ok, 'parseSnapshot accepts it');
      assert.equal(snap.result.fetchTime, snap.recordedAt);
      assert.ok(['live', 'fixture'].includes(snap.basis));
      assert.equal(snap.result.error, undefined);
      assert.ok(raw.length < 30000, `${raw.length} bytes`);
      assert.doesNotMatch(raw, /api[_-]?key|token|secret|password/i);
      assert.ok(raw.endsWith('\n'));
      assert.equal(raw, JSON.stringify(snap, null, 2) + '\n', 'two-space indent');
    });
  }
  test('fixture snapshots carry the observation time of their sample, not the day they were made', () => {
    for (const name of ['airquality', 'daejeon']) {
      const snap = snapFile(name);
      assert.equal(snap.basis, 'fixture');
      assert.equal(snap.recordedAt, observedAt(JSON.parse(read('test', 'fixtures', `${name}.json`))));
    }
    assert.equal(snapFile('airquality').recordedAt, '2026-12-03T00:00:00Z');
    assert.equal(snapFile('daejeon').recordedAt, '2026-12-03T03:00:00Z');
    for (const name of ['weather', 'earthquakes', 'currency', 'iss']) assert.equal(snapFile(name).basis, 'live');
  });
});

describe('REQ-178: tools/refresh-snapshots.mjs', () => {
  test('observedAt: earliest current.time in UTC, null when absent', () => {
    assert.equal(observedAt({ current: { time: '2026-12-03T12:00' }, utc_offset_seconds: 32400 }), '2026-12-03T03:00:00Z');
    assert.equal(observedAt([{ current: { time: '2026-12-03T00:00' } }, { current: { time: '2026-12-02T23:00' } }]), '2026-12-02T23:00:00Z');
    assert.equal(observedAt({ __responses: [{ body: { current: { time: '2026-12-03T12:00' }, utc_offset_seconds: 32400 } }, { body: [{ current: { time: '2026-12-03T00:00' } }] }] }), '2026-12-03T00:00:00Z');
    assert.equal(observedAt({ rates: {} }), null);
    assert.equal(observedAt(null), null);
    assert.equal(fixtureBodies({ __responses: [{ body: [{ a: 1 }, 5] }] }).length, 1);
  });
  test('buildSnapshot refuses an error result and a bad time, and never keeps an error field', () => {
    assert.throws(() => buildSnapshot({ source: 'x', result: { error: 'down', bindings: {} }, basis: 'live', recordedAt: '2026-12-03T00:00:00Z' }), /returned an error/);
    assert.throws(() => buildSnapshot({ source: 'x', result: null, basis: 'live', recordedAt: '2026-12-03T00:00:00Z' }), /no result/);
    assert.throws(() => buildSnapshot({ source: 'x', result: { bindings: {} }, basis: 'live', recordedAt: 'now' }), /not an ISO UTC time/);
    const s = buildSnapshot({ source: 'x', result: { bindings: { a: '1' }, fetchTime: '2020-01-01T00:00:00Z' }, basis: 'fixture', recordedAt: '2026-12-03T00:00:00Z' });
    assert.equal(s.result.fetchTime, '2026-12-03T00:00:00Z');
  });
  test('imports only Node built-ins; --fixtures needs no network; the file is a dev tool outside the site', () => {
    const src = read('tools', 'refresh-snapshots.mjs');
    const imports = [...src.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]);
    assert.ok(imports.every(i => i.startsWith('node:')), imports.join(','));
    for (const f of ['index.html', 'engine/main.js']) assert.doesNotMatch(read(...f.split('/')), /refresh-snapshots/);
  });
  test('running --fixtures into a copy of the repo reproduces the committed fixture snapshots', async () => {
    const { mkdtempSync, cpSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { execFileSync } = await import('node:child_process');
    const dir = mkdtempSync(join(tmpdir(), 'ttl-snap-'));
    try {
      for (const d of ['sources', 'engine', 'tools', 'test/fixtures']) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
      const out = execFileSync(process.execPath, [join(dir, 'tools', 'refresh-snapshots.mjs'), '--fixtures', 'airquality', 'daejeon'], { encoding: 'utf8' });
      assert.match(out, /airquality: recorded 2026-12-03T00:00:00Z \(fixture\)/);
      for (const n of ['airquality', 'daejeon']) {
        assert.equal(readFileSync(join(dir, 'data', 'snapshots', `${n}.json`), 'utf8'), read('data', 'snapshots', `${n}.json`));
      }
      assert.throws(() => execFileSync(process.execPath, [join(dir, 'tools', 'refresh-snapshots.mjs'), '--fixtures', 'weather'], { encoding: 'utf8', stdio: 'pipe' }), /./, 'weather has no fixture: exit 1');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

// ── REQ-180: the skill ──────────────────────────────────────────────────

describe('REQ-180: Agent Skill add-teletext-page', () => {
  const dir = join(ROOT, '.kiro', 'skills', 'add-teletext-page');
  const text = readFileSync(join(dir, 'SKILL.md'), 'utf8');
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);

  test('frontmatter has name equal to the folder name, and a description', () => {
    assert.ok(m, 'file starts with a --- frontmatter block');
    const fm = Object.fromEntries(m[1].split(/\r?\n/).map(l => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
    assert.deepEqual(Object.keys(fm).sort(), ['description', 'name']);
    assert.equal(fm.name, 'add-teletext-page');
    assert.match(fm.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(fm.name.length <= 64);
    assert.ok(fm.description.length > 40 && fm.description.length <= 1024, `${fm.description.length} chars`);
    assert.match(fm.description, /Use when/);
  });

  test('body encodes the 40 x 24 rule, the JSON skeleton, the adapter contract and the validation commands', () => {
    const body = m[2];
    assert.match(body, /24 rows of exactly 40 columns/);
    assert.match(body, /"page": 620/);
    assert.match(body, /"fastext"/);
    assert.match(body, /AbortSignal\.timeout\(8000\)/);
    assert.match(body, /exactly one `async function fetch\(\)`/);
    assert.match(body, /\.\.\/engine\/mosaic\.js/);
    assert.match(body, /ttl\.ep\.<source>\.<endpoint>/);
    assert.match(body, /error: "<one line>"/);
    assert.match(body, /Never touch the Lost Broadcast/);
    assert.match(body, /SNAPSHOT <DDMon> - LIVE SOURCE UNAVAILABLE/);
    assert.match(body, /SOURCE_ORDER/);
  });

  test('the validation commands are the ones in tech.md and the JSON skeleton parses as a page start', () => {
    const tech = read('.kiro', 'steering', 'tech.md');
    const cmd = 'node --test "test/*.test.js" test/grid-invariant.js';
    assert.ok(tech.includes(cmd)); assert.ok(m[2].includes(cmd));
    assert.ok(m[2].includes('node tools/validate-pages.mjs'));
    const json = /```json\n([\s\S]*?)\n```/.exec(m[2])[1];
    const page = JSON.parse(json);
    assert.equal(page.page, 620);
    assert.ok(page.rows.length < 24, 'the skeleton is marked as incomplete in the text');
    for (const r of page.rows) if (!/\{\{/.test(r.cells)) assert.equal([...r.cells].length, 40);
  });

  test('every file the skill names exists', () => {
    const named = [...new Set([...m[2].matchAll(/`((?:engine|sources|pages|tools|test|data|docs)\/[A-Za-z0-9_.\-/<>]+)`/g)].map(x => x[1]))]
      .filter(f => !/[<>]|NNN/.test(f) && !f.endsWith('/'));
    assert.ok(named.length >= 6);
    for (const f of named) assert.ok(existsSync(join(ROOT, f)), `${f} exists`);
  });
});

// ── REQ-181: records ────────────────────────────────────────────────────

describe('REQ-181: steering, README and counts', () => {
  const ids = t => [...t.matchAll(/^\*\*REQ-(\d+)\*\*/gm)].map(x => Number(x[1]));

  test('structure.md lists the new files and records data/snapshots as a recorded-data exception', () => {
    const s = read('.kiro', 'steering', 'structure.md');
    for (const f of ['kiosk-log.js', 'kiosk-log-view.js', 'snapshot.js', '910.json', 'data/', 'snapshots/', 'refresh-snapshots.mjs', 'properties.test.js', 'round2.test.js', 'skills/', 'SKILL.md']) {
      assert.ok(s.includes(f), f);
    }
    assert.match(s, /`data\/snapshots\/\*\.json`, recorded adapter results/);
  });

  test('tech.md states the fallback order and the marker', () => {
    const t = read('.kiro', 'steering', 'tech.md');
    assert.match(t, /live result, then the page cache, then the bundled snapshot, then the DATA ERROR page/);
    assert.match(t, /SNAPSHOT <DDMon> - LIVE SOURCE UNAVAILABLE/);
    assert.match(t, /ttl\.kiosklog\.v1/);
  });

  test('README: page 910 row, snapshot section, x reset, key table without F5 and F6, counts', () => {
    const r = read('README.md');
    assert.match(r, /^\| 910 \| KIOSK LOG/m);
    assert.match(r, /## When an API is down: bundled snapshots/);
    assert.match(r, /`x`, twice within 5 s, on page 910 only/);
    assert.match(r, /refresh-snapshots\.mjs/);
    assert.match(r, /233 in total/);
    assert.match(r, /REQ-166 to REQ-228/);
  });

  test('Round 2 defines REQ-166 to REQ-181 without gaps; every one is cited by a task; counts agree', () => {
    const req = read('.kiro', 'specs', 'authentic-display', 'requirements.md');
    const all = ids(req);
    assert.deepEqual(all.filter(n => n >= 166 && n <= 181), Array.from({ length: 16 }, (_, i) => 166 + i));
    assert.equal(new Set(all).size, all.length);
    const tasksText = read('.kiro', 'specs', 'authentic-display', 'tasks.md');
    const tasks = tasksText.replace(/```[\s\S]*?```/g, '');
    const tIds = [...tasks.matchAll(/^- \[[ x]\] \*\*T-(\d+)\*\*/gm)].map(x => Number(x[1]));
    assert.equal(new Set(tIds).size, tIds.length);
    assert.deepEqual(tIds.filter(n => n >= 126 && n <= 137), Array.from({ length: 12 }, (_, i) => 126 + i));
    assert.match(tasks.split('\n').slice(0, 8).join('\n'), new RegExp(`defines ${tIds.length} tasks`));
    const cited = new Set();
    for (const x of tasksText.split('## Round 2')[1].split('\n## Consistency round')[0].matchAll(/REQ-(\d+)(?: to REQ-(\d+))?/g)) {
      for (let n = Number(x[1]); n <= Number(x[2] ?? x[1]); n++) cited.add(n);
    }
    for (let n = 166; n <= 181; n++) assert.ok(cited.has(n), `REQ-${n} is cited by a task`);
    // new ids come after the highest id in all specs at the time (REQ-165 / T-125)
    // (page-from-api later gained REQ-229 and up in Rules round 3, so only ids up to 165 are compared)
    const other = ['teletext-live', 'lost-broadcast', 'page-from-api'].flatMap(d => ids(read('.kiro', 'specs', d, 'requirements.md'))).filter(n => n <= 165);
    assert.equal(Math.max(...other), 165);
    const otherT = ['teletext-live', 'lost-broadcast', 'page-from-api'].flatMap(d => [...read('.kiro', 'specs', d, 'tasks.md').matchAll(/^- \[[ x]\] \*\*T-(\d+)\*\*/gm)].map(x => Number(x[1]))).filter(n => n <= 125);
    assert.equal(Math.max(...otherT), 125);
  });

  test('every task of Round 2 is ticked and states a result', () => {
    const round2 = read('.kiro', 'specs', 'authentic-display', 'tasks.md').split('## Round 2')[1].split('\n## Consistency round')[0];
    const lines = round2.split('\n').filter(l => /^- \[[ x]\] \*\*T-/.test(l));
    assert.equal(lines.length, 12);
    assert.ok(lines.every(l => l.startsWith('- [x]')), 'all ticked');
    assert.equal((round2.match(/^\s+Result 2026-12-03:/gm) ?? []).length, 12, 'one result line per task');
  });
});
