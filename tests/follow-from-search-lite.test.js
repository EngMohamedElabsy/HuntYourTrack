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
 * The accounts are made through the real registration route and the uuid is written into the same
 * state the server reads, which is what a seeded store looks like - the fault only appears once an
 * account has a uuid.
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

const { createApp } = require('../backend/app');
const liteState = require('../backend/lite/state');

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
  return { token: response.body.token, id: response.body.user.id, email };
}

/** Write a field onto a lite account the way the seeder writes it: into the state the server reads. */
function patchAccount(email, fields) {
  const state = liteState.loadState();
  const user = state.users.find((u) => String(u.email || '').toLowerCase() === email.toLowerCase());
  assert.ok(user, `no lite account for ${email}`);
  Object.assign(user, fields);
  liteState.saveState();
  return user;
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
  const personEmail = address('search-person');
  const registered = await register(personEmail, 'Mariam Adel');
  const uuid = crypto.randomUUID();
  const person = patchAccount(personEmail, { uuid });

  const found = await call('GET', '/people?q=Mariam', { token: viewer.token });
  assert.equal(found.status, 200);
  const row = found.body.people.find((p) => p.name === 'Mariam Adel');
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
    body: { entityType: 'person', targetId: String(person.id) },
  });
  assert.equal(byNumber.status, 201, `the internal number was refused: ${JSON.stringify(byNumber.body)}`);
  assert.ok(registered.id, 'the person registered normally before the uuid was written');
});
