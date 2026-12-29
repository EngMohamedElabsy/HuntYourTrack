'use strict';
/**
 * A person's page answers their own words only while they are published.
 *
 * The page a search result opens used to be a name and a Message button, which read as "there is no
 * profile here". It now carries the photo, the role, the faculty and the department, and - for an
 * account that switched a profile on - the bio and the country that profile already prints to
 * strangers. For an account that never did, those two stay on the server: the person chose a smaller
 * audience for that text than "any signed-in student who opens my page", and a page that draws them
 * anyway is a page that published on their behalf.
 *
 * Needs MySQL and MongoDB; tests/run-api-if-databases.js runs it when both answer.
 *
 *   node --test tests/person-page-fields-db.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { uniqueUsername } = require('../../backend/lib/accounts');
const SHARE = require('../../frontend/js/profile-share');

const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');

let server;
let base;
const created = [];

async function api(path, options = {}) {
  const response = await fetch(base + path, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

/* One student, with the two fields that are the whole question filled in. */
async function makeStudent(label) {
  const email = `person-${label}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const password = 'TestPass123!';
  const hash = await bcrypt.hash(password, 4);
  const result = await queryAll(
    `INSERT INTO accounts (uuid, username, email, password_hash, full_name, role, faculty, department, bio, country)
     VALUES (?, ?, ?, ?, ?, 'student', ?, ?, ?, ?)`,
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, `Person ${label}`, 'computers-ai', 'Computer Science',
      `Bio that ${label} typed about themselves.`, 'Egypt']
  );
  created.push(result.insertId);
  const login = await api('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, `login failed: ${JSON.stringify(login.body)}`);
  return { id: result.insertId, token: login.body.token, uuid: login.body.user.id };
}

const auth = (user) => ({ Authorization: `Bearer ${user.token}` });

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  if (created.length) {
    await queryAll(`DELETE FROM accounts WHERE id IN (${created.map(() => '?').join(',')})`, created);
  }
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  /* The pool holds the event loop open, and a suite that never exits is a suite that hangs CI. */
  try { await pool.end(); } catch (err) { /* nothing was open */ }
});

test('a published account answers its bio and country, an unpublished one answers neither', async () => {
  const published = await makeStudent('published');
  const quiet = await makeStudent('quiet');
  const viewer = await makeStudent('viewer');

  /* The link the published student made on their own profile page. */
  const payload = SHARE.encode({
    name: 'Person published', department: 'Computer Science', faculty: 'computers-ai', country: 'Egypt',
    bio: 'Bio that published typed about themselves.', track: 'ai-deeplearning', steps: 6, done: 2,
  });
  const put = await api('/profile/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(published) },
    body: JSON.stringify({ payload }),
  });
  assert.equal(put.status, 201, `publish failed: ${JSON.stringify(put.body)}`);

  const seen = await api(`/people/${published.uuid}`, { headers: auth(viewer) });
  assert.equal(seen.status, 200);
  assert.equal(seen.body.person.bio, 'Bio that published typed about themselves.');
  assert.equal(seen.body.person.country, 'Egypt');
  assert.ok(seen.body.published && seen.body.published.id, 'and the profile they published travels beside it');
  assert.strictEqual(seen.body.person.email, undefined, 'no address on a person, published or not');

  const quietSeen = await api(`/people/${quiet.uuid}`, { headers: auth(viewer) });
  assert.equal(quietSeen.status, 200);
  assert.equal(quietSeen.body.person.name, 'Person quiet', 'the directory row is still there');
  assert.equal(quietSeen.body.person.faculty, 'computers-ai');
  assert.equal(quietSeen.body.person.department, 'Computer Science');
  assert.equal(quietSeen.body.person.bio, '', 'free text nobody published stays on the server');
  assert.equal(quietSeen.body.person.country, '', 'and so does the country');
  assert.strictEqual(quietSeen.body.published, null);
  assert.strictEqual(quietSeen.body.person.email, undefined);

  /* The follower count a person's page answers.
   *
   * It is counted from the follows table (entity_type 'person', track_slug carrying the followed
   * account's uuid), not from the follows the reader makes - GET /follows answers that other number
   * and it is the only one the site had. Followed twice by the same account, the answer is still 1:
   * the count is DISTINCT user_id, so a store that lost the unique key cannot inflate it. */
  const follow = (account) => api('/follows', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth(account) },
    body: JSON.stringify({ entityType: 'person', targetId: quiet.uuid }),
  });
  const followed = await follow(viewer);
  assert.ok(followed.status === 201 || followed.status === 200, `follow failed: ${JSON.stringify(followed.body)}`);
  await follow(viewer);
  const withFollower = await api(`/people/${quiet.uuid}`, { headers: auth(viewer) });
  assert.equal(withFollower.status, 200);
  assert.equal(withFollower.body.person.followers, 1, 'one account following twice is one follower');
});
