'use strict';
/**
 * The short profile link, end to end in lite mode: publish, read it with no session, revoke, and
 * the 404 that a revoked link and a link that never existed must share.
 *
 *   npm test
 *
 * No MySQL, no browser: the real Express app in lite mode, the real codec the page uses.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-publish-test-${process.pid}.json`);

const { createApp } = require('../../backend/app');
const SHARE = require('../../frontend/js/profile-share');

let server;
let base;
let token;
let userId;

const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function payloadFor(overrides) {
  const built = SHARE.build(Object.assign({
    id: 'student-1',
    at: Date.now(),
    name: 'Nour Abdelrahman',
    department: 'Computer Science',
    faculty: 'computers-ai',
    country: 'Egypt',
    bio: 'Backend and data. Looking for a summer internship.',
    track: 'Backend Engineering',
    steps: 12,
    done: 7,
    achievements: [{ title: 'Regional robotics finalist', from: 'Ministry of Education', year: '2025' }],
    certificates: [{ title: 'AWS Cloud Practitioner', from: 'Amazon', year: '2026' }],
    courses: [{ title: 'CS50', from: 'Harvard', year: '2025' }],
    links: [{ title: 'GitHub', url: 'https://github.com/nour' }],
    photo: PHOTO
  }, overrides || {}));
  assert.ok(built.payload, 'the test payload has to fit in a link');
  return built.payload;
}

async function json(pathname, options) {
  const res = await fetch(base + pathname, options);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (err) { body = { raw: text }; }
  return { status: res.status, body };
}

const auth = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  const reg = await json('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `publisher-${process.pid}@example.com`, password: 'HuntYourTrack2026!', name: 'Nour Abdelrahman', role: 'student' })
  });
  assert.equal(reg.status, 201, 'the test needs an account to publish from');
  token = reg.body.token;
  userId = String(reg.body.user.id);
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

test('publishing needs a session', async () => {
  const res = await json('/api/v1/profile/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: payloadFor() })
  });
  assert.equal(res.status, 401);
});

test('a payload the server cannot read is refused, and nothing is stored', async () => {
  const res = await json('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify({ payload: 'not-a-payload' }) });
  assert.equal(res.status, 400);
  const mine = await json('/api/v1/profile/publish', { headers: auth() });
  assert.strictEqual(mine.body.id, null, 'a refused publish must not leave a link behind');
});

test('publish from a student, then read the profile by id with no session', async () => {
  const published = await json('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify({ payload: payloadFor() }) });
  assert.equal(published.status, 201);
  assert.match(String(published.body.id), /^[A-Za-z0-9_-]{22}$/, 'the link id is 22 url-safe characters');
  assert.notEqual(String(published.body.id), userId, 'the link must not be the account id');

  /* No Authorization header at all: this is the browser of somebody who was sent the link. */
  const read = await json(`/api/v1/profiles/${published.body.id}`);
  assert.equal(read.status, 200);
  const decoded = SHARE.decode(read.body.payload);
  assert.ok(decoded.ok, 'what the server serves has to decode with the page codec');
  assert.equal(decoded.profile.name, 'Nour Abdelrahman');
  assert.equal(decoded.profile.photo, PHOTO, 'the photo comes back with the profile');
  assert.equal(decoded.profile.achievements.length, 1);
  assert.equal(decoded.profile.links[0].url, 'https://github.com/nour');

  /* and nothing private rides along */
  const served = JSON.stringify(read.body);
  assert.ok(served.indexOf('@example.com') === -1, 'no email address in what the link serves');
  assert.ok(served.indexOf(userId) === -1, 'no account id in what the link serves');
});

test('the owner can find their live link again', async () => {
  const mine = await json('/api/v1/profile/publish', { headers: auth() });
  assert.equal(mine.status, 200);
  assert.match(String(mine.body.id), /^[A-Za-z0-9_-]{22}$/);
});

test('switching the link off stops it opening, and it answers exactly like a link that never existed', async () => {
  const published = await json('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify({ payload: payloadFor() }) });
  const id = published.body.id;
  assert.equal((await json(`/api/v1/profiles/${id}`)).status, 200);

  const off = await json('/api/v1/profile/publish', { method: 'DELETE', headers: auth() });
  assert.equal(off.status, 200);
  assert.equal(off.body.unpublished, true);

  const revoked = await json(`/api/v1/profiles/${id}`);
  const never = await json('/api/v1/profiles/aaaaaaaaaaaaaaaaaaaaaa');
  assert.equal(revoked.status, 404);
  assert.equal(never.status, 404);
  /* Everything but `path` must match. `path` is the request the caller just made, so it tells them
     nothing they did not already know; every word of the refusal is identical. */
  const withoutPath = (body) => { const copy = { ...body }; delete copy.path; return copy; };
  assert.deepEqual(withoutPath(revoked.body), withoutPath(never.body), 'a revoked link and a link that never existed must be indistinguishable');
  assert.ok(!/revok/i.test(JSON.stringify(revoked.body)), 'the refusal must not say the link was switched off');
});

test('publishing again keeps the link, and only a link switched off and on again is a new one', async () => {
  const first = await json('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify({ payload: payloadFor() }) });
  const second = await json('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify({ payload: payloadFor({ name: 'Nour A.' }) }) });
  assert.equal(first.body.id, second.body.id, 'a republish keeps the id a company is already holding');
  const read = await json(`/api/v1/profiles/${first.body.id}`);
  assert.equal(read.status, 200, 'the link a student already sent still opens after they edit their profile');
  assert.equal(SHARE.decode(read.body.payload).profile.name, 'Nour A.', 'and it serves what the profile says now');

  /* The deliberate rotation: switch the link off, then publish again. */
  await json('/api/v1/profile/publish', { method: 'DELETE', headers: auth() });
  const third = await json('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify({ payload: payloadFor() }) });
  assert.notEqual(third.body.id, first.body.id, 'a link switched off and published again is a new link');
  assert.equal((await json(`/api/v1/profiles/${first.body.id}`)).status, 404, 'and the old one stops resolving');
  await json('/api/v1/profile/publish', { method: 'DELETE', headers: auth() });
});

test('the directory lists published profiles and its count matches its rows', async () => {
  await json('/api/v1/profile/publish', { method: 'DELETE', headers: auth() });
  const before = await json('/api/v1/profiles');
  assert.equal(before.status, 200);
  const baseline = before.body.published;
  await json('/api/v1/profile/publish', { method: 'POST', headers: auth(), body: JSON.stringify({ payload: payloadFor() }) });
  const after = await json('/api/v1/profiles');
  assert.equal(after.body.published, baseline + 1, 'the count is the number of published profiles');
  assert.equal(after.body.profiles.length, after.body.published, 'the sentence and the list cannot disagree');
  const mine = after.body.profiles.find((p) => p.name === 'Nour Abdelrahman');
  assert.ok(mine, 'a published profile appears in the directory');
  assert.match(String(mine.id), /^[A-Za-z0-9_-]{22}$/);
  assert.equal(mine.achievements, 1);
  const served = JSON.stringify(after.body);
  assert.ok(served.indexOf('@example.com') === -1, 'no email in the directory');
  assert.ok(served.indexOf(userId) === -1, 'no account id in the directory');
});

test('unpublishing takes the student out of the directory and the count down with them', async () => {
  const listed = await json('/api/v1/profiles');
  const had = listed.body.published;
  await json('/api/v1/profile/publish', { method: 'DELETE', headers: auth() });
  const after = await json('/api/v1/profiles');
  assert.equal(after.body.published, had - 1);
  assert.ok(!after.body.profiles.some((p) => p.name === 'Nour Abdelrahman'), 'an unpublished student is not listed, not even as a name');
});

test('an administrator account cannot publish, so it can never appear in the directory', async () => {
  const reg = await json('/api/v1/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `admin-${process.pid}@example.com`, password: 'HuntYourTrack2026!', name: 'An Admin', role: 'admin' })
  });
  if (reg.status !== 201) return; // an install that refuses public admin registration has no admin to test here
  const res = await json('/api/v1/profile/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.body.token}` },
    body: JSON.stringify({ payload: payloadFor({ name: 'An Admin' }) })
  });
  assert.equal(res.status, 403);
  const listed = await json('/api/v1/profiles');
  assert.ok(!listed.body.profiles.some((p) => p.name === 'An Admin'));
});

test('an id that is not the shape of a link is refused without reaching the store', async () => {
  const res = await json('/api/v1/profiles/' + encodeURIComponent('../../etc/passwd'));
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
});
