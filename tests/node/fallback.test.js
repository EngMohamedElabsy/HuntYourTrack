'use strict';
/**
 * The fallback path, with no database anywhere.
 *
 * A full-mode server with no MongoDB handle serves database/registry/opportunities.json.
 * That file is a mirror of the 309 opportunities the site ships in frontend/data, so
 * the API and the page cannot answer two different numbers, and a drift between the
 * two files fails here instead of being noticed by a user.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..', '..', 'frontend', 'data', 'opportunities.json');
const MIRROR = path.join(__dirname, '..', '..', 'database', 'registry', 'opportunities.json');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// The controller drops opportunities whose deadline has passed; the page does the
// same before it renders. This is that rule, so the counts can be compared.
function live(rows, now = Date.now()) {
  return rows.filter((row) => !row.deadline || new Date(`${row.deadline}T23:59:59`).getTime() >= now);
}

test('the fallback file is the same list the site ships', () => {
  const site = read(SITE);
  const mirror = read(MIRROR);
  assert.equal(mirror.length, site.length, `database/registry/opportunities.json holds ${mirror.length} rows, frontend/data holds ${site.length}`);
  const shipped = new Set(site.map((row) => row.id));
  assert.deepEqual(mirror.filter((row) => !shipped.has(row.id)).map((row) => row.id), [], 'the mirror holds ids the site does not ship');
  assert.deepEqual(mirror.map((row) => row.id), site.map((row) => row.id), 'the mirror is the same list in the same order');
});

test('with no MongoDB the API answers the same list the site shows', async () => {
  const previous = process.env.MONGO_URI;
  delete process.env.MONGO_URI;
  let server = null;
  try {
    const { createApp } = require('../../backend/app');
    const app = createApp({ mode: 'full' });
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const res = await fetch(`${base}/api/v1/opportunities?limit=1`);
    assert.equal(res.status, 200);
    const body = await res.json();
    /* The list is the catalogue plus the employer postings an admin approved, and the answer says
       which is which. Asserting the catalogue figure alone made this test fail the moment a posting
       was seeded - the product was right and the expectation was wrong. */
    const posted = Number(body.totalPostings) || 0;
    assert.equal(body.total, live(read(SITE)).length + posted, 'the fallback answers the count the site shows, plus the postings it merges');
    assert.equal(Number(body.totalCatalogue), live(read(SITE)).length, 'and it names the catalogue part of its own total');
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (previous !== undefined) process.env.MONGO_URI = previous;
  }
});

/* Carried over from tests/api.test.js when that suite was retired: the router answers an
 * unknown path with a JSON 404 rather than the SPA fallback, with or without databases. */
test('unknown API route answers JSON 404', async () => {
  const { createApp } = require('../../backend/app');
  const app = createApp({ mode: 'full' });
  let server = null;
  try {
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/definitely-not-a-route`);
    assert.equal(response.status, 404);
    const body = await response.json();
    assert.ok(body && typeof body === 'object', 'the 404 body is JSON, not the HTML fallback');
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
  }
});
