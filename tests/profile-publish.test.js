'use strict';
/**
 * A published profile, and the link a company opens with no account.
 *
 *   node --test tests/profile-publish.test.js
 *
 * This is the half the directory needs: a published profile has to be fetchable by id with no
 * session, or "shareable" is only true inside the browser that made it. It runs against the real
 * lite app, so it exercises the route, the store and the state file, not a stub of them.
 *
 * The row is the snapshot the share link carries, normalised by the same codec the page uses, so
 * the assertions below are also the privacy claim: a published profile cannot contain a link the
 * codec would refuse, and unpublishing removes it rather than flagging it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-profile-publish-${process.pid}.json`);

const { createApp } = require('../backend/app');

let server;
let base;
let token = '';
let userId = '';

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDs0NDT/wAALCAABAAEBAREA/8QAFAABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwA//Z';

async function call(pathname, options) {
  const res = await fetch(base + pathname, options);
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const auth = (extra) => Object.assign({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, extra || {});

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  const reg = await call('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `publisher-${process.pid}@example.com`, password: 'HuntYourTrack2026!', name: 'Mohamed Elabsy', role: 'student' })
  });
  assert.ok(reg.status === 201 || reg.status === 200, `register answered ${reg.status}`);
  token = reg.body.token;
  userId = String(reg.body.user.id);
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

test('nothing is published until the student publishes it', async () => {
  const res = await call('/api/v1/profiles/' + userId);
  assert.strictEqual(res.status, 404, 'an account that never published has no public profile');
});

test('publishing needs a session, and a name', async () => {
  const anon = await call('/api/v1/profile/publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Nobody' }) });
  assert.strictEqual(anon.status, 401);
  const nameless = await call('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify({ name: '   ' }) });
  assert.strictEqual(nameless.status, 400, 'a profile with no name is not a row');
});

test('a published profile is fetchable by id with no session, photo and counts included', async () => {
  const snapshot = {
    name: 'Mohamed Elabsy', department: 'Computer Science', faculty: 'computers-ai', country: 'Egypt',
    track: 'Frontend Development', steps: 12, done: 4, photo: PHOTO,
    achievements: [{ title: 'First place, Cairo University front-end challenge', from: 'Cairo University', year: '2025', url: 'https://example.com/challenge' }],
    certificates: [{ title: 'Meta Front-End Developer', from: 'Coursera', year: '2025' }],
    courses: [{ title: 'CS50x', from: 'HarvardX', year: '2024' }],
    links: [{ title: 'GitHub', url: 'https://github.com/mohamed-elabsy' }]
  };
  const published = await call('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify(snapshot) });
  assert.strictEqual(published.status, 201);
  assert.strictEqual(published.body.id, userId);

  /* No Authorization header: this is the company. */
  const stranger = await fetch(`${base}/api/v1/profiles/${userId}`);
  assert.strictEqual(stranger.status, 200);
  const body = await stranger.json();
  assert.strictEqual(body.profile.name, 'Mohamed Elabsy');
  assert.strictEqual(body.profile.photo, PHOTO, 'the photo comes back with the profile');
  assert.strictEqual(body.profile.done, 4);
  assert.strictEqual(body.profile.steps, 12);
  assert.strictEqual(body.profile.certificates[0].from, 'Coursera');
  assert.strictEqual(body.profile.id, userId, 'the row is addressed by the account it belongs to');
});

test('a link the codec refuses is not stored, so a published row cannot carry one', async () => {
  const hostile = {
    name: 'Mohamed Elabsy',
    achievements: [{ title: 'Hostile', url: 'javascript:alert(1)' }, { title: 'Fine', url: 'https://example.com/ok' }],
    photo: 'data:text/html;base64,PHNjcmlwdD4='
  };
  await call('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify(hostile) });
  const body = await (await fetch(`${base}/api/v1/profiles/${userId}`)).json();
  assert.deepStrictEqual(body.profile.achievements.map((r) => r.url), [undefined, 'https://example.com/ok']);
  assert.strictEqual(body.profile.photo, '', 'a photo that is not an image is not published');
});

test('the directory list counts publishers, so an empty list can say which empty it is', async () => {
  /* Start from nobody published, whatever the tests above left behind. */
  await call('/api/v1/profile/publish', { method: 'DELETE', headers: auth() });
  const none = await call('/api/v1/students');
  assert.strictEqual(none.status, 200);
  assert.strictEqual(none.body.published, 0, 'nobody has published yet');
  assert.strictEqual(none.body.people.length, 0);

  await call('/api/v1/profile/publish', {
    method: 'POST', headers: auth(),
    body: JSON.stringify({ name: 'Mohamed Elabsy', track: 'Frontend Development', steps: 12, done: 4, achievements: [{ title: 'One' }, { title: 'Two' }], certificates: [{ title: 'A certificate' }], courses: [{ title: 'A course' }] })
  });

  const listed = await call('/api/v1/students');
  assert.strictEqual(listed.body.published, 1);
  assert.strictEqual(listed.body.people[0].name, 'Mohamed Elabsy');
  assert.strictEqual(listed.body.people[0].done, 4);
  assert.strictEqual(listed.body.people[0].achievements, 2);

  /* A search that finds nothing, while somebody has published: a different fact from the one
     above, and the page has a different sentence for it. */
  const miss = await call('/api/v1/students?q=zzzznobody');
  assert.strictEqual(miss.body.published, 1, 'publishers still exist');
  assert.strictEqual(miss.body.people.length, 0, 'but nothing matched');
});

test('unpublishing takes the row away instead of flagging it', async () => {
  const gone = await call('/api/v1/profile/publish', { method: 'DELETE', headers: auth() });
  assert.strictEqual(gone.status, 200);
  assert.strictEqual(gone.body.unpublished, true);
  const res = await call('/api/v1/profiles/' + userId);
  assert.strictEqual(res.status, 404, 'an unpublished profile stops resolving for everybody');
});
