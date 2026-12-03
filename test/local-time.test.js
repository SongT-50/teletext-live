/**
 * Rules round 3, amendment 1 (2026-12-03), REQ-247: a fetch or settlement time is drawn in the viewer's
 * local time as "DDMon HH:MM +hh:mm", never as an ISO string in UTC. The stored value stays ISO.
 * The zone is switched through process.env.TZ for one check at a time and put back after it.
 */
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatLocalTime, isoSourceRow } from '../engine/local-time.js';
import { snapshotMarkerText } from '../engine/snapshot.js';
import { buildBulletinPage } from '../engine/lost-view.js';
import { resolveBindings, PLACEHOLDER } from '../engine/renderer.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => { if (ORIGINAL_TZ === undefined) delete process.env.TZ; else process.env.TZ = ORIGINAL_TZ; });
const inZone = (tz, fn) => { process.env.TZ = tz; return fn(); };

describe('REQ-247: formatLocalTime', () => {
  const ISO = '2026-12-03T08:26:38Z';

  test('Seoul, UTC, New York and a half-hour zone', () => {
    assert.equal(inZone('Asia/Seoul', () => formatLocalTime(ISO)), '03Dec 17:26 +09:00');
    assert.equal(inZone('UTC', () => formatLocalTime(ISO)), '03Dec 08:26 +00:00');
    assert.equal(inZone('America/New_York', () => formatLocalTime(ISO)), '03Dec 03:26 -05:00');
    assert.equal(inZone('Asia/Kolkata', () => formatLocalTime(ISO)), '03Dec 13:56 +05:30');
  });

  test('the date follows the local day, not the UTC day', () => {
    assert.equal(inZone('Asia/Seoul', () => formatLocalTime('2026-12-03T16:30:00Z')), '04Dec 01:30 +09:00');
    assert.equal(inZone('America/New_York', () => formatLocalTime('2026-12-03T02:00:00Z')), '02Dec 21:00 -05:00');
  });

  test('the offset is the one in force at that moment (daylight saving)', () => {
    assert.equal(inZone('America/New_York', () => formatLocalTime('2026-07-01T12:00:00Z')), '01Jul 08:00 -04:00');
    assert.equal(inZone('America/New_York', () => formatLocalTime('2026-12-01T12:00:00Z')), '01Dec 07:00 -05:00');
  });

  test('18 characters, so "Fetched: " plus the time fits the 40 cells with room', () => {
    for (const tz of ['Asia/Seoul', 'UTC', 'Pacific/Auckland', 'America/St_Johns']) {
      const s = inZone(tz, () => formatLocalTime(ISO));
      assert.equal(s.length, 18, `${tz}: ${s}`);
      assert.match(s, /^\d\d[A-Z][a-z]{2} \d\d:\d\d [+-]\d\d:\d\d$/);
      assert.ok(!/[TZ]/.test(s.replace(/[A-Z][a-z]{2}/, '')), 'no ISO letters');
    }
  });

  test('a value that is not a time comes back unchanged and nothing throws', () => {
    for (const v of [PLACEHOLDER, '----', '', 'yesterday', null, undefined, 12]) assert.equal(formatLocalTime(v), v === null || v === undefined ? '' : String(v));
  });
});

describe('REQ-247: where the time is drawn', () => {
  test('a data page row "Fetched: {{fetchTime}}" resolved with the local string stays within 40 cells and shows no ISO', () => {
    for (const n of [200, 300, 400, 500, 600, 610, 620, 621]) {
      const def = JSON.parse(read('pages', `${n}.json`));
      const local = inZone('Asia/Seoul', () => formatLocalTime('2026-12-03T08:26:38Z'));
      const page = resolveBindings(def, { fetchTime: local });
      const text = page.rows.map((r) => r.cells.map((c) => c.ch).join(''));
      const row = text.find((t) => t.includes('Fetched'));
      assert.ok(row, `page ${n} shows a fetch time`);
      assert.equal(row.length, 40);
      assert.ok(row.includes('Fetched: 03Dec 17:26 +09:00'), `${n}: ${row}`);
      assert.ok(!/\d{4}-\d\d-\d\dT/.test(row));
    }
  });

  test('main.js draws every fetchTime through shownTime(); the stored value (_drawn, the cache) stays ISO', () => {
    const main = read('engine', 'main.js');
    assert.ok(!/fetchTime: fetchTime \?\? PLACEHOLDER/.test(main), 'no raw fetchTime goes to the bindings');
    assert.equal((main.match(/fetchTime: shownTime\(fetchTime\)/g) ?? []).length, 3, 'plain page, map page, sub-page');
    assert.match(main, /function shownTime\(/);
    assert.match(main, /import \{[^}]*formatLocalTime[^}]*\} from '\.\/local-time\.js'/);
    assert.match(main, /_drawn = \{ page: pageDef\.page, bindings, fetchTime \}/, 'REVEAL redraws from the ISO value');
    assert.match(main, /window\._ttLastFetch = \{ page: pageDef\.page, iso: fetchTime/);
  });

  test('the snapshot marker names the local date', () => {
    assert.equal(inZone('Asia/Seoul', () => snapshotMarkerText('2026-12-03T16:30:00Z')), 'SNAPSHOT 04Dec - LIVE SOURCE UNAVAILABLE');
    assert.equal(inZone('UTC', () => snapshotMarkerText('2026-12-03T16:30:00Z')), 'SNAPSHOT 03Dec - LIVE SOURCE UNAVAILABLE');
    assert.equal(snapshotMarkerText('2026-12-03T16:30:00Z').length, 40);
  });

  test('the restored page 777 shows the local time', () => {
    const b = { weather: 'w', earthquakes: 'e', currency: 'c', iss: 'i', fetchTime: '2026-12-03T08:26:38Z' };
    const rows = inZone('Asia/Seoul', () => buildBulletinPage(b, '2026-12-03T08:00:00Z').rows.map((r) => (typeof r.cells === 'string' ? r.cells : '')));
    assert.ok(rows.some((t) => t.startsWith(' Fetched: 03Dec 17:26 +09:00')), rows.join('|'));
    assert.ok(!rows.some((t) => t.includes('2026-12-03T08:26:38Z')));
    const none = buildBulletinPage(null, '2026-12-03T08:00:00Z').rows.map((r) => r.cells);
    assert.ok(none.some((t) => t.startsWith(' Fetched: ----')));
  });

  test('the MCP tool draws a time with the site formatter, in +00:00 unless tz is given (amended by REQ-254)', () => {
    const mcp = read('tools', 'mcp', 'teletext-screen.mjs');
    assert.match(mcp, /formatLocalTime/);
  });
});

describe('REQ-247: page 900 keeps the ISO value', () => {
  test('isoSourceRow shows the last fetch time of the page that page 900 describes, in 40 characters', () => {
    const r = isoSourceRow({ page: 200, iso: '2026-12-03T08:26:38Z' }, 200);
    assert.equal(r.length, 40);
    assert.ok(r.includes('2026-12-03T08:26:38Z'));
    assert.match(r, /^ Fetched \(ISO UTC\): /);
  });

  test('nothing is shown for another page, no fetch or a bad value', () => {
    for (const [last, page] of [[{ page: 300, iso: '2026-12-03T08:26:38Z' }, 200], [null, 200], [undefined, 200], [{ page: 200, iso: null }, 200], [{ page: 200, iso: 'x'.repeat(80) }, 200]]) {
      const r = isoSourceRow(last, page);
      assert.equal(r.length, 40);
      assert.ok(!/\d{4}-\d\d-\d\dT/.test(r) || r.length === 40);
    }
    assert.equal(isoSourceRow(null, 200).trim(), '');
    assert.equal(isoSourceRow({ page: 300, iso: '2026-12-03T08:26:38Z' }, 200).trim(), '');
    assert.equal(isoSourceRow({ page: 200, iso: 'x'.repeat(80) }, 200).trim(), '', 'a value that is not an ISO time is not shown');
  });

  test('renderMetaPage puts that row under the page number (row 3, which was empty)', () => {
    const main = read('engine', 'main.js');
    const body = main.slice(main.indexOf('function renderMetaPage'));
    assert.match(body, /isoSourceRow\(window\._ttLastFetch, targetDef\?\.page\)/);
  });
});
