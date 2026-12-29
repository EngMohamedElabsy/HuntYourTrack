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

const { createApp } = require('../../backend/app');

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
  assert.strictEqual(me.body.cv.text, undefined);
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

/* ---- the file, and the track it points at -------------------------------- */

/* A CV record that keeps only the name is not the CV: there was nothing to open on the next visit,
   and the track the check pointed at was written nowhere, so the roadmap opened the account's
   default while the CV page said nothing about a track at all. These hold the three parts. */

const SECOND_CV = {
  text: 'Backend engineer: Kubernetes, Rust, Go, Kafka, Terraform, GraphQL, Prometheus.',
  fileName: 'second-cv.txt',
  score: 33,
  max: 100,
  postings: 412,
  gaps: 5,
  skills: ['Kubernetes', 'Rust', 'Go', 'Kafka', 'Terraform', 'GraphQL', 'Prometheus'],
};

const FIRST_CV = {
  text: 'MOHAMED ELABSY\nPython, SQL, Machine Learning\nBSc Computer Science, 2026.',
  fileName: 'cv.txt',
  score: 58,
  max: 100,
  postings: 10,
  gaps: 8,
  skills: ['Python', 'SQL', 'Machine Learning'],
};

test('the file the reader uploaded is stored and comes back byte for byte', async () => {
  const token = await signIn();
  const bytes = Buffer.from('MOHAMED ELABSY\nPython, SQL, Machine Learning\nBSc Computer Science, 2026.\n', 'utf8');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'text/plain' }), 'mohamed-cv.txt');
  form.append('score', '61');
  form.append('max', '100');
  form.append('skills', JSON.stringify(['Python', 'SQL']));

  const saved = await fetch(base + '/api/v1/auth/cv', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.cv.fileName, 'mohamed-cv.txt');
  assert.ok(saved.body.cv.file && saved.body.cv.file.url, 'the record says where the file is');
  assert.equal(saved.body.cv.file.size, bytes.length);

  /* A reload is a fresh request; the bytes come back from the account, not from the page. */
  const file = await fetch(base + '/api/v1/auth/cv/file', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(file.status, 200);
  assert.match(String(file.headers.get('content-type')), /text\/plain/);
  const back = Buffer.from(await file.arrayBuffer());
  assert.deepEqual(back, bytes, 'the stored file is the file that was uploaded');

  const anonymous = await fetch(base + '/api/v1/auth/cv/file');
  assert.equal(anonymous.status, 401, 'a CV is not a public URL');
});

test('the track the skills point at is stored, and follows the CV on the account', async () => {
  const token = await signIn();
  const first = await json('/api/v1/auth/cv', { method: 'PUT', headers: auth(token), body: JSON.stringify(FIRST_CV) });
  assert.equal(first.status, 200);
  assert.ok(first.body.cv.track && first.body.cv.track.id, 'a CV that names skills names a track');

  const second = await json('/api/v1/auth/cv', { method: 'PUT', headers: auth(token), body: JSON.stringify(SECOND_CV) });
  assert.equal(second.status, 200);
  assert.notEqual(second.body.cv.track.id, first.body.cv.track.id,
    'the second CV points somewhere else, and the record says so');

  const read = await json('/api/v1/auth/cv', { headers: auth(token) });
  assert.equal(read.body.cv.track.id, second.body.cv.track.id, 'the account holds the track of the CV on it');

  /* The account's own track follows the document: the roadmap opens career_track, so a CV that
     changed the skills and left the track behind is a roadmap about a CV nobody has. */
  const me = await json('/api/v1/auth/me', { headers: auth(token) });
  assert.equal(me.body.user.careerTrack, second.body.cv.track.id);
  assert.equal(me.body.user.cv.track.id, second.body.cv.track.id);
  assert.deepEqual(me.body.user.cv.skills, SECOND_CV.skills, 'the account answers the CV record too');
});

test('a CV that names no track leaves the account\'s track alone', async () => {
  const token = await signIn();
  await json('/api/v1/auth/cv', { method: 'PUT', headers: auth(token), body: JSON.stringify(FIRST_CV) });
  const before = await json('/api/v1/auth/me', { headers: auth(token) });

  const vague = await json('/api/v1/auth/cv', {
    method: 'PUT',
    headers: auth(token),
    body: JSON.stringify({ text: 'Underwater basket weaving.', fileName: 'vague.txt', score: 4, max: 100, postings: 1, skills: ['Underwater Basket Weaving'] }),
  });
  assert.equal(vague.status, 200);
  assert.strictEqual(vague.body.cv.track, null, 'one shared word is not a track');

  const after = await json('/api/v1/auth/me', { headers: auth(token) });
  assert.equal(after.body.user.careerTrack, before.body.user.careerTrack);
});
