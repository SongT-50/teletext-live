/**
 * tools/refresh-snapshots.mjs
 * Dev tool (REQ-178): re-record data/snapshots/<source>.json with the real adapters.
 *
 *   node tools/refresh-snapshots.mjs [--fixtures] [source ...]
 *
 * Without --fixtures each adapter runs against its live API. A snapshot is written
 * only when the adapter returns no `error`; a failing adapter leaves its old file in
 * place and the tool exits with 1.
 *
 * With --fixtures each adapter runs on test/fixtures/<source>.json through a stubbed
 * fetch (no network). recordedAt is the observation time stored inside the sample
 * (current.time and utc_offset_seconds), never today's date; a sample without one is
 * refused.
 *
 * Node built-ins and sources/*.js only. The site never loads this file.
 */

import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'data', 'snapshots');
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

const isoSeconds = ms => new Date(ms).toISOString().slice(0, 19) + 'Z';

/** Every response body inside a fixture (plain body, or { __responses: [{ body }] }). */
export function fixtureBodies(fixture) {
  const list = Array.isArray(fixture?.__responses) ? fixture.__responses.map(r => r.body) : [fixture];
  return list.flatMap(b => (Array.isArray(b) ? b : [b])).filter(b => b && typeof b === 'object');
}

/**
 * The time a recorded sample describes: the earliest current.time in it, as UTC.
 * Open-Meteo gives local time plus utc_offset_seconds. Returns null when there is none.
 * @returns {string|null} ISO UTC with seconds and Z
 */
export function observedAt(fixture) {
  const times = [];
  for (const body of fixtureBodies(fixture)) {
    const t = body.current?.time;
    if (typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t)) continue;
    const offset = Number.isFinite(body.utc_offset_seconds) ? body.utc_offset_seconds : 0;
    const ms = Date.parse(`${t.slice(0, 16)}:00Z`) - offset * 1000;
    if (!Number.isNaN(ms)) times.push(ms);
  }
  return times.length ? isoSeconds(Math.min(...times)) : null;
}

/** The file content for one snapshot. Throws when the result has an error. */
export function buildSnapshot({ source, result, basis, recordedAt }) {
  if (!result || result.error) throw new Error(`${source}: adapter returned an error: ${result?.error ?? 'no result'}`);
  if (!ISO_Z.test(recordedAt)) throw new Error(`${source}: recordedAt "${recordedAt}" is not an ISO UTC time`);
  // bodyBytes is a measurement of one live response, not part of the recorded result (REQ-203).
  const { error, bodyBytes, ...rest } = result;
  return { source, recordedAt, basis, result: { ...rest, fetchTime: recordedAt } };
}

function stubFetch(fixture) {
  const list = Array.isArray(fixture?.__responses) ? fixture.__responses : null;
  return async url => {
    const hit = list ? list.find(r => String(url).includes(r.match)) : { body: fixture };
    if (!hit) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(hit.body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

async function record(source, { fromFixtures }) {
  const mod = await import(pathToFileURL(join(ROOT, 'sources', `${source}.js`)).href);
  if (!fromFixtures) {
    const result = await mod.fetch();
    const at = typeof result?.fetchTime === 'string' && ISO_Z.test(result.fetchTime) ? result.fetchTime : isoSeconds(Date.now());
    return buildSnapshot({ source, result, basis: 'live', recordedAt: at });
  }
  const fixture = JSON.parse(await readFile(join(ROOT, 'test', 'fixtures', `${source}.json`), 'utf8'));
  const at = observedAt(fixture);
  if (!at) throw new Error(`${source}: the fixture has no current.time, so its date is unknown; refusing to record it`);
  const original = globalThis.fetch;
  globalThis.fetch = stubFetch(fixture);
  try {
    return buildSnapshot({ source, result: await mod.fetch(), basis: 'fixture', recordedAt: at });
  } finally {
    globalThis.fetch = original;
  }
}

export async function main(argv) {
  const fromFixtures = argv.includes('--fixtures');
  const named = argv.filter(a => !a.startsWith('--'));
  // 'auction' reads data/auction/latest.json, a committed file written by CI; a snapshot of it would be invented data (REQ-235).
  const all = (await readdir(join(ROOT, 'sources'))).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).filter(n => n !== 'auction').sort();
  for (const n of named) if (!all.includes(n)) { console.error(`unknown source "${n}" (have: ${all.join(', ')})`); return 1; }
  const targets = named.length ? named : all;

  await mkdir(OUT_DIR, { recursive: true });
  let failed = 0;
  for (const source of targets) {
    try {
      const snap = await record(source, { fromFixtures });
      await writeFile(join(OUT_DIR, `${source}.json`), JSON.stringify(snap, null, 2) + '\n', 'utf8');
      console.log(`${source}: recorded ${snap.recordedAt} (${snap.basis})`);
    } catch (err) {
      failed += 1;
      console.error(`${source}: NOT recorded, old file kept: ${err.message}`);
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
