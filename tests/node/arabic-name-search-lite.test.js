'use strict';
/**
 * The same search box, on the lite data layer.
 *
 * The full stack matches Arabic names through a generated column (database/sql/core/055) and the
 * folding module. Lite has no database: it filters the state file in JavaScript. If only one layer
 * folded the term, the same box would answer Arabic on one build and not on the other, which is a
 * bug nobody can explain to the person holding the phone.
 *
 * So this file proves the lite /people answers the three cases the full stack answers: a name in
 * either spelling is found, an Arabic query for somebody with no Arabic name returns an empty list
 * and 200, and the Latin name keeps working. The accounts are made through the real registration
 * route and the Arabic name is written into the same state the server reads, which is what the
 * seeder does on a lite stack.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
const STATE_FILE = path.join(os.tmpdir(), `hyt-arabic-lite-${process.pid}-${require('node:crypto').randomBytes(6).toString('hex')}.json`);
process.env.LITE_STATE_FILE = STATE_FILE;
fs.rmSync(STATE_FILE, { force: true });

const { createApp } = require('../../backend/app');
const liteState = require('../../backend/lite/state');

/* Every address is unique to this run: a leftover state file or a previous run must not be able to
   turn a registration into a duplicate and hide the behaviour under test. */
const RUN = require('node:crypto').randomBytes(4).toString('hex');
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

const search = (viewer, term) => call('GET', `/people?q=${encodeURIComponent(term)}`, { token: viewer.token });

test.before(async () => {
  /* createApp defaults to the full stack; the lite data layer is the mode this file is about, and
     asking for it explicitly is what makes the test exercise the layer it names. */
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  if (server.closeAllConnections) server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(STATE_FILE, { force: true });
});

test('a name written in Arabic is found by either spelling, on the lite layer too', async () => {
  const viewer = await register(address('lite-viewer'), 'Lite Viewer');
  const salmaEmail = address('lite-salma');
  await register(salmaEmail, 'Salma Ibrahim');
  const salma = patchAccount(salmaEmail, { full_name_ar: 'سلمى إبراهيم' });

  const exact = await search(viewer, 'سلمى');
  assert.equal(exact.status, 200);
  const found = exact.body.people.find((p) => p.name === 'Salma Ibrahim');
  assert.ok(found, `سلمى did not find Salma Ibrahim on lite: ${JSON.stringify(exact.body)}`);
  assert.equal(found.nameAr, 'سلمى إبراهيم', 'the row carries the Arabic name it was matched on');
  /* The row carries the identifier the other people routes key on: the uuid when the account has
     one, the internal number otherwise. This assertion used to require the internal number, which is
     what made the search row and the follow route disagree. */
  assert.equal(String(found.id), String(salma.uuid || salma.id));

  /* The same name typed the other way: alef maqsura against yaa. */
  const otherSpelling = await search(viewer, 'سلمي');
  assert.equal(otherSpelling.status, 200);
  assert.ok(otherSpelling.body.people.some((p) => p.name === 'Salma Ibrahim'), 'سلمي did not find the same person');

  const latin = await search(viewer, 'Salma');
  assert.equal(latin.status, 200);
  assert.ok(latin.body.people.some((p) => p.name === 'Salma Ibrahim'), 'the Latin name still finds them');
});

test('an Arabic query for somebody with no Arabic name returns nothing, not a Latin row', async () => {
  const viewer = await register(address('lite-viewer-two'), 'Lite Viewer Two');
  await register(address('lite-ali'), 'Ali Ahmed');

  const response = await search(viewer, 'علي');
  assert.equal(response.status, 200, 'an empty answer is not an error');
  assert.deepStrictEqual(response.body.people, [], 'nothing was substituted for the missing Arabic name');

  const latin = await search(viewer, 'Ali Ahmed');
  assert.ok(latin.body.people.some((p) => p.name === 'Ali Ahmed'), 'the person is still findable as recorded');
});

test('the lite search keeps the rules it had: no administrator, never the viewer', async () => {
  const viewer = await register(address('lite-viewer-three'), 'Lite Viewer Three');
  const hiddenEmail = address('lite-hidden-admin');
  await register(hiddenEmail, 'Hidden Admin');
  patchAccount(hiddenEmail, { full_name_ar: 'مسؤول مخفي', role: 'admin' });

  const admin = await search(viewer, 'مسؤول');
  assert.equal(admin.status, 200);
  assert.deepStrictEqual(admin.body.people, [], 'an administrator is not a search result');

  const self = await search(viewer, 'Lite Viewer Three');
  assert.ok(!self.body.people.some((p) => p.name === 'Lite Viewer Three'), 'the person asking is not a result');
});
