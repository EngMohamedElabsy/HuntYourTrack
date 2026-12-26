'use strict';
/**
 * ?all=1 is an answer two lists give, and a refusal everywhere else.
 *
 *   node --test --test-force-exit tests/all-param.test.js
 *
 * It used to be neither: /courses and /providers returned the whole set, every other list ignored
 * the parameter and answered a normal twenty-row page. A client that asked for everything got a
 * page and no way to tell, which is the shape that cost the admin console fifty-six requests before
 * the provider route learned to answer it. So the unsupported lists refuse, and the sentence names
 * where the parameter works and what to do instead.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-all-${process.pid}.json`);

const { createApp } = require('../../backend/app');

let server;
let base;

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

async function get(pathname) {
  const res = await fetch(base + pathname);
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (err) { json = null; }
  return { status: res.status, json };
}

test('the two lists that support it still answer every row in one page', async () => {
  const courses = await get('/courses?all=1');
  assert.equal(courses.status, 200);
  assert.equal(courses.json.page, 1);
  assert.equal(courses.json.limit, courses.json.courses.length);
  assert.ok(courses.json.courses.length > 20, 'more than one default page, so the parameter did something');

  const providers = await get('/providers?all=1');
  assert.equal(providers.status, 200);
  assert.equal(providers.json.limit, providers.json.providers.length);
});

test('a list without it refuses and names where it works', async () => {
  for (const route of ['/internships?all=1', '/jobs?all=1']) {
    const r = await get(route);
    assert.equal(r.status, 400, `${route} must refuse, got ${r.status}`);
    const sentence = String(r.json && r.json.message);
    assert.match(sentence, /not supported on GET \/api\/v1\/(internships|jobs)/);
    assert.match(sentence, /\/api\/v1\/courses/);
    assert.match(sentence, /\/api\/v1\/providers/);
    assert.match(sentence, /\?page=/, 'it says what to do instead');
    assert.match(sentence, /totalPages/, 'and where the page count comes from');
  }
});

test('the same lists answer normally without the parameter', async () => {
  const plain = await get('/jobs?limit=5');
  assert.equal(plain.status, 200);
  assert.equal(plain.json.limit, 5);
  assert.ok(plain.json.total > 5, 'a normal page, and the total says how many there are');
  const zero = await get('/jobs?all=0&limit=5');
  assert.equal(zero.status, 200, 'all=0 is not a request for everything');
});
