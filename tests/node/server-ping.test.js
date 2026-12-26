'use strict';
/**
 * "Is this a server?" is a different question from "is this server healthy?".
 *
 * WHY. Every page asks the origin, synchronously, whether the API is there - and it asked
 * /api/v1/health, which answers for the DATABASES. Measured on a live stack with MongoDB stopped:
 * /health answered 503, so frontend/js/api-config.js set useServer=false and the whole site dropped
 * into the shipped-data preview. A signed-in admin was shown "Preview: shipped data", a demo
 * account called "Omar Haddad DEMO", numbers read from data/counts.json, and no health block at
 * all - the one surface that would have said "MongoDB is down" never rendered, because the page had
 * already decided there was no server to ask. The synchronous request also blocked the page for the
 * five seconds the dead driver took to time out.
 *
 * /api/v1/ping answers the process question and nothing else: no database, no disk, no auth. This
 * file pins the route, its shape in both modes, and that the browser asks it rather than /health.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-ping-test-${process.pid}.json`);

const { createApp } = require('../../backend/app');
const ROOT = require('../paths').ROOT;

let server;
let base;

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch { /* never written */ }
});

test('ping answers 200 with the mode, and no database is involved', async () => {
  const started = Date.now();
  const res = await fetch(`${base}/api/v1/ping`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.mode, 'lite');
  assert.equal(body.service, 'HuntYourTrack API');
  assert.ok(Date.now() - started < 500, 'ping must not wait on anything');
  assert.equal(res.headers.get('cache-control'), 'no-store, max-age=0');
});

test('ping does not report on the databases - that is what /health is for', async () => {
  const body = await (await fetch(`${base}/api/v1/ping`)).json();
  assert.strictEqual(body.db, undefined, 'a page asking this question must not be given a database verdict');
  assert.strictEqual(body.schema, undefined);
});

test('the browser asks ping, not health, to decide whether there is a server', () => {
  const config = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'api-config.js'), 'utf8');
  assert.match(config, /probe\.open\('GET', baseUrl \+ '\/ping', false\)/, 'the same-origin probe asks /ping');
  assert.ok(!/probe\.open\('GET', baseUrl \+ '\/health'/.test(config), 'asking /health made one dead dependency look like no server');

  const report = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'admin-health-report.js'), 'utf8');
  assert.match(report, /fetch\(base\(\) \+ '\/ping'/, 'the health block reads the mode from a route that answers while a database is down');
});
