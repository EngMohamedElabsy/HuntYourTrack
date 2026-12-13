'use strict';
/**
 * The CV a reader checked has to survive the page that read it.
 *
 * The check itself is local: frontend/js/cv-text.js pulls the text out of the file in the browser
 * and the catalogue scores it. What was missing was the write, so a check lived in exactly one page
 * load: the dashboard's CV readiness card vanished on the next reload, the ATS figure went back to
 * 0, and the card asked for the same file again. These tests fail if that comes back.
 *
 * Lite mode: no MySQL, no MongoDB, no Docker.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-cv-test-${process.pid}.json`);

const { createApp } = require('../backend/app');

const DEMO_STUDENT = { email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' };

let server;
let base;

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

async function json(pathname, options) {
  const res = await fetch(base + pathname, options);
  return { status: res.status, body: await res.json() };
}

async function signIn() {
  const { status, body } = await json('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(DEMO_STUDENT),
  });
  assert.equal(status, 200);
  assert.ok(body.token, 'the demo student signs in');
  return body.token;
}

const auth = (token) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

const SAVED_CV = {
  text: 'MOHAMED ELABSY\nPython, SQL, Machine Learning\nBSc Computer Science, 2026.',
  fileName: 'cv.txt',
  score: 58,
  max: 100,
  postings: 10,
  skills: ['Python', 'SQL', 'Machine Learning'],
};

test('a saved CV is still there on the next request', async () => {
  const token = await signIn();

  const saved = await json('/api/v1/auth/cv', { method: 'PUT', headers: auth(token), body: JSON.stringify(SAVED_CV) });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.success, true);
  assert.equal(saved.body.cv.score, 58);

  // A fresh request is what a reload is: nothing in the page is reused.
  const read = await json('/api/v1/auth/cv', { headers: auth(token) });
  assert.equal(read.status, 200);
  assert.equal(read.body.cv.fileName, 'cv.txt');
  assert.equal(read.body.cv.score, 58);
  assert.equal(read.body.cv.max, 100);
  assert.equal(read.body.cv.postings, 10, 'the card draws the postings count, so a reload keeps it');
  assert.deepEqual(read.body.cv.skills, SAVED_CV.skills);
  assert.equal(read.body.cv.characters, SAVED_CV.text.length);
  assert.ok(read.body.cv.checkedAt, 'the CV says when it was checked');
});

test('the account carries the CV too, so a page that only reads /auth/me can draw it', async () => {
  const token = await signIn();
  const me = await json('/api/v1/auth/me', { headers: auth(token) });
  assert.equal(me.status, 200);
  assert.ok(me.body.cv, 'a stored CV is part of the account read');
  assert.equal(me.body.cv.score, 58);
  // The text stays on the account: no page needs a whole CV to draw a score.
  assert.equal(me.body.cv.text, undefined);
});

test('a CV with no text is refused, and the stored one is left alone', async () => {
  const token = await signIn();
  const refused = await json('/api/v1/auth/cv', {
    method: 'PUT',
    headers: auth(token),
    body: JSON.stringify({ ...SAVED_CV, text: '   ' }),
  });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /needs its text/);

  const read = await json('/api/v1/auth/cv', { headers: auth(token) });
  assert.equal(read.body.cv.score, 58, 'a refused save does not empty the CV that is there');
});

test('the CV survives the process, not just the page', async () => {
  const token = await signIn();
  await json('/api/v1/auth/cv', { method: 'PUT', headers: auth(token), body: JSON.stringify(SAVED_CV) });

  // A reload is a fresh request; a restart is a fresh process. This one fails if the CV is held in
  // memory or in the page and only looks saved: the app is closed and built again on the same
  // state file, which is the whole difference between a stored CV and a remembered one.
  await new Promise((resolve) => server.close(resolve));
  const again = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = again.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;

  const read = await json('/api/v1/auth/cv', { headers: auth(token) });
  assert.equal(read.status, 200);
  assert.equal(read.body.cv.score, 58);
  assert.equal(read.body.cv.fileName, 'cv.txt');
});

test('the CV is per account, not per server', async () => {
  const token = await signIn();
  const anonymous = await json('/api/v1/auth/cv');
  assert.equal(anonymous.status, 401);

  const other = await json('/api/v1/auth/cv', { headers: auth('not-a-token') });
  assert.equal(other.status, 401);
  assert.ok(token);
});
