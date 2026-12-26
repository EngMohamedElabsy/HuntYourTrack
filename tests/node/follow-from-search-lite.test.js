'use strict';
/**
 * A follow that starts where people actually start: a search row.
 *
 * The defect this holds. The lite GET /people answered the account's internal number as the row's
 * id, while POST /follows resolved the person it was given with `u.uuid || u.id` - which picks the
 * uuid whenever the account has one, so the number the search had just handed back matched nothing
 * and the route answered 404 "No person to follow with that id". GET /people/:id accepted both, so
 * the person page worked and the one action the directory exists for did not. A student finds
 * somebody, presses Follow, and is told there is nobody there.
 *
 * The rule now: the search row carries the identifier the other people routes key on (the uuid when
 * the account has one), and both layers accept either identifier when a follow names a person, so a
 * page holding the old number still works.
 *
 * The accounts are made through the real registration route and both identifiers are read back from
 * its own answer: `user.id` is the uuid and `user.numericId` the internal number. Nothing is written
 * into the state file - a running server answers from the state it holds, not from the file.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

process.env.DATABASE_MODE = 'lite';
const STATE_FILE = path.join(os.tmpdir(), `hyt-follow-from-search-${process.pid}-${crypto.randomBytes(6).toString('hex')}.json`);
process.env.LITE_STATE_FILE = STATE_FILE;
fs.rmSync(STATE_FILE, { force: true });

const { createApp } = require('../../backend/app');

const RUN = crypto.randomBytes(4).toString('hex');
const address = (who) => `${who}-${RUN}@huntyourtrack.test`;

let server;
let base;

async function call(method, url, { token, body } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

async function register(email, name) {
  const response = await call('POST', '/auth/register', { body: { email, password: 'TestPass123!', name } });
  assert.equal(response.status, 201, `register failed for ${email}: ${JSON.stringify(response.body)}`);
  /* userOut answers `id` as the account's uuid and `numericId` as the internal number, so both
     identifiers come from the server's own answer - nothing is written into the state file behind a
     running server, which never re-reads it. */
  return {
    token: response.body.token,
    id: response.body.user.id,
    numericId: response.body.user.numericId,
    email,
  };
}

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(STATE_FILE, { force: true });
});

test('a person found in search can be followed with the id the row carries', async () => {
  const viewer = await register(address('search-viewer'), 'Search Viewer');
  /* The name carries the run's own suffix on purpose: a lite boot seeds a demo seat called
     "Mariam Adel" (backend/lite/routes.js, DEMO_ACCOUNTS), so a search for that name answers two
     people and a `.find` on the name picks whichever sorted first - a different account with a
     different uuid, which is exactly the confusion this test is meant to rule out rather than
     reproduce. */
  const personName = 'Mariam Adel ' + RUN;
  const person = await register(address('search-person'), personName);
  const uuid = person.id;
  assert.ok(uuid && String(uuid) !== String(person.numericId), 'a registered account carries a uuid of its own');

  const found = await call('GET', `/people?q=${encodeURIComponent(personName)}`, { token: viewer.token });
  assert.equal(found.status, 200);
  const row = found.body.people.find((p) => p.name === personName);
  assert.ok(row, `the search did not answer the person: ${JSON.stringify(found.body)}`);
  assert.equal(String(row.id), String(uuid), 'the row carries the account uuid, which is what the follow route keys on');

  const followed = await call('POST', '/follows', {
    token: viewer.token,
    body: { entityType: 'person', targetId: row.id },
  });
  assert.equal(followed.status, 201, `following the row the search handed back failed: ${JSON.stringify(followed.body)}`);

  /* The same press twice is the same follow, not a second follower. */
  const again = await call('POST', '/follows', {
    token: viewer.token,
    body: { entityType: 'person', targetId: row.id },
  });
  assert.equal(again.status, 200);
  assert.equal(again.body.alreadyFollowing, true);

  const personPage = await call('GET', `/people/${row.id}`, { token: viewer.token });
  assert.equal(personPage.status, 200);
  assert.equal(personPage.body.person.followers, 1, 'the page the row opens counts the follow that started there');

  /* A page that still holds the internal number - what this layer used to hand out - can still
     follow: the route accepts either identifier, in the order the other people routes do. */
  const byNumber = await call('POST', '/follows', {
    token: (await register(address('search-viewer-two'), 'Search Viewer Two')).token,
    body: { entityType: 'person', targetId: String(person.numericId) },
  });
  assert.equal(byNumber.status, 201, `the internal number was refused: ${JSON.stringify(byNumber.body)}`);
});
