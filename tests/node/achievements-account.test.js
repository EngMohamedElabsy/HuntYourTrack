'use strict';
/**
 * Achievements on the account, not in one browser.
 *
 * The store exists so a certificate a student uploaded can be read by something other than the
 * tab that made it. Three things have to hold, and each of them is a way the store could lie:
 * a row belongs to one account and no other, the evidence is recorded as evidence (never as a
 * verdict), and a request with no session gets nothing.
 *
 *   node --test tests/achievements-account.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-ach-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../../backend/app');

let server;
let base;
let student;
let employer;

async function call(method, pathname, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let parsed = null;
  try { parsed = await res.json(); } catch (err) { /* a refusal need not be JSON */ }
  return { status: res.status, body: parsed };
}

async function tokenFor(email) {
  const out = await call('POST', '/api/v1/auth/login', null, { email, password: 'HuntYourTrack2026!' });
  return out.body && out.body.token;
}

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  student = await tokenFor('student@huntyourtrack.local');
  employer = await tokenFor('employer@huntyourtrack.local');
  assert.ok(student && employer, 'the suite needs two signed-in accounts');
});

test.after(async () => {
  await new Promise((resolve) => { server.close(resolve); });
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

test('a certificate is kept on the account with its evidence, and only its owner reads it', async () => {
  const data = 'data:text/plain;base64,' + Buffer.from('certificate body\n').toString('base64');
  const created = await call('POST', '/api/v1/achievements', student, {
    title: 'Python for Everybody', issuer: 'Coursera', finished: '2026-05',
    file: { name: 'cert.txt', type: 'text/plain', size: 17, data },
  });
  assert.strictEqual(created.status, 201);
  assert.strictEqual(created.body.achievement.evidence_type, 'file');
  assert.strictEqual(created.body.achievement.file.kept, true);
  assert.strictEqual(created.body.achievement.file.name, 'cert.txt');

  const mine = await call('GET', '/api/v1/achievements', student);
  assert.ok(mine.body.achievements.some((r) => r.id === created.body.achievement.id));

  const theirs = await call('GET', '/api/v1/achievements', employer);
  assert.strictEqual(theirs.body.achievements.length, 0, 'another account reads none of it');

  const stolen = await call('DELETE', `/api/v1/achievements/${created.body.achievement.id}`, employer);
  assert.strictEqual(stolen.status, 404, 'another account cannot delete it');
  const stillThere = await call('GET', '/api/v1/achievements', student);
  assert.ok(stillThere.body.achievements.some((r) => r.id === created.body.achievement.id));

  const removed = await call('DELETE', `/api/v1/achievements/${created.body.achievement.id}`, student);
  assert.strictEqual(removed.status, 200);
  const gone = await call('GET', '/api/v1/achievements', student);
  assert.strictEqual(gone.body.achievements.length, 0);
});

test('the store records evidence and refuses a claim it cannot hold', async () => {
  const linked = await call('POST', '/api/v1/achievements', student, {
    title: 'CS50', issuer: 'HarvardX', finished: '2026-03', link: 'https://cs50.harvard.edu/verify/abc',
  });
  assert.strictEqual(linked.status, 201);
  assert.strictEqual(linked.body.achievement.evidence_type, 'link');
  assert.strictEqual(linked.body.achievement.evidence_url, 'https://cs50.harvard.edu/verify/abc');

  const plain = await call('POST', '/api/v1/achievements', student, { title: 'A competition' });
  assert.strictEqual(plain.status, 201);
  assert.strictEqual(plain.body.achievement.evidence_type, 'none', 'a typed line is stored as a claim, not as proof');

  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: 'x', link: 'javascript:alert(1)' })).status, 400);
  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: '' })).status, 400);
  /* A certificate is now kept in the store, so the cap that matters is the store's 2 MB rather than
     the 315 KB a base64 data URL in the row allowed. Over it, the answer is still a refusal. */
  const huge = 'data:text/plain;base64,' + 'A'.repeat(3000000);
  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: 'big', file: { name: 'big.txt', data: huge } })).status, 413);
});

test('a record with some of its fields saves, and nothing is filled in for it', async () => {
  /* The form asks ten things and a student may know two of them. Each of these is a shape a
     person actually has: hours but no date, a start but no end because the course is still
     running, a repository but no post. None of them is an error, and none of them invents the
     field that was left out. */
  const hoursOnly = await call('POST', '/api/v1/achievements', student, { title: 'A half-remembered course', hours: 6 });
  assert.strictEqual(hoursOnly.status, 201, 'hours without a date is a record, not a mistake');
  assert.strictEqual(hoursOnly.body.achievement.hours, 6);
  assert.strictEqual(hoursOnly.body.achievement.completed_on, '');
  assert.strictEqual(hoursOnly.body.achievement.started_on, '');
  assert.strictEqual(hoursOnly.body.achievement.ended_on, '');

  const startOnly = await call('POST', '/api/v1/achievements', student, { title: 'A course still running', started_on: '2026-11-02' });
  assert.strictEqual(startOnly.status, 201, 'a start with no end is a course that has not finished');
  assert.strictEqual(startOnly.body.achievement.started_on, '2026-11-02');
  assert.strictEqual(startOnly.body.achievement.ended_on, '');

  const repoOnly = await call('POST', '/api/v1/achievements', student, { title: 'A project', repo_url: 'https://github.com/anisa/hyt' });
  assert.strictEqual(repoOnly.status, 201, 'a repository with no post about it is the common case');
  assert.strictEqual(repoOnly.body.achievement.repo_url, 'https://github.com/anisa/hyt');
  assert.strictEqual(repoOnly.body.achievement.linkedin_url, '');

  const titleOnly = await call('POST', '/api/v1/achievements', student, { title: 'Just a name' });
  assert.strictEqual(titleOnly.status, 201, 'a title alone is a claim, and a claim is a record');

  for (const made of [hoursOnly, startOnly, repoOnly, titleOnly]) {
    await call('DELETE', `/api/v1/achievements/${made.body.achievement.id}`, student);
  }
});

test('with no session there is nothing to read and nothing to write', async () => {
  assert.strictEqual((await call('GET', '/api/v1/achievements', null)).status, 401);
  assert.strictEqual((await call('POST', '/api/v1/achievements', null, { title: 'x' })).status, 401);
  assert.strictEqual((await call('DELETE', '/api/v1/achievements/ach-1', null)).status, 401);
});

test('a saved row can be corrected in place, by its owner only', async () => {
  const data = 'data:text/plain;base64,' + Buffer.from('certificate body\n').toString('base64');
  const created = await call('POST', '/api/v1/achievements', student, {
    title: 'Pyhton for Everybody', issuer: 'Coursera', finished: '2026-05', profile_kind: 'certificate',
    file: { name: 'cert.txt', type: 'text/plain', size: 17, data },
  });
  assert.strictEqual(created.status, 201);
  const id = created.body.achievement.id;

  const fixed = await call('PATCH', `/api/v1/achievements/${id}`, student, { title: 'Python for Everybody' });
  assert.strictEqual(fixed.status, 200);
  assert.strictEqual(fixed.body.achievement.title, 'Python for Everybody');
  assert.strictEqual(fixed.body.achievement.evidence_type, 'file', 'a correction does not throw away the uploaded evidence');

  const relinked = await call('PATCH', `/api/v1/achievements/${id}`, student, { link: 'https://coursera.org/verify/abc' });
  assert.strictEqual(relinked.status, 200);
  assert.strictEqual(relinked.body.achievement.evidence_url, 'https://coursera.org/verify/abc');
  assert.strictEqual(relinked.body.achievement.evidence_type, 'file', 'adding a link to a filed row keeps the file as its evidence');

  const stored = await call('GET', '/api/v1/achievements', student);
  assert.strictEqual(stored.body.achievements.find((r) => r.id === id).title, 'Python for Everybody', 'the correction is stored, not just echoed');

  const theirs = await call('PATCH', `/api/v1/achievements/${id}`, employer, { title: 'taken' });
  assert.strictEqual(theirs.status, 404, 'another account cannot correct it');
  assert.strictEqual((await call('GET', '/api/v1/achievements', student)).body.achievements.find((r) => r.id === id).title, 'Python for Everybody');

  assert.strictEqual((await call('PATCH', `/api/v1/achievements/${id}`, student, { title: '' })).status, 400);
  assert.strictEqual((await call('PATCH', `/api/v1/achievements/${id}`, student, { link: 'javascript:alert(1)' })).status, 400);
  assert.strictEqual((await call('PATCH', `/api/v1/achievements/${id}`, student, {})).status, 400, 'a request that changes nothing is a mistake, not a save');
  assert.strictEqual((await call('PATCH', `/api/v1/achievements/${id}`, null, { title: 'x' })).status, 401);

  await call('DELETE', `/api/v1/achievements/${id}`, student);
});

test('the dates and the hours a student chose are kept, and nothing is invented', async () => {
  const made = await call('POST', '/api/v1/achievements', student, {
    title: 'Data Structures', issuer: 'Coursera', finished: '2026-05',
    completed_on: '2026-05-14', started_on: '2026-03-02', ended_on: '2026-05-14', hours: 42.5,
  });
  assert.strictEqual(made.status, 201);
  assert.strictEqual(made.body.achievement.completed_on, '2026-05-14');
  assert.strictEqual(made.body.achievement.started_on, '2026-03-02');
  assert.strictEqual(made.body.achievement.ended_on, '2026-05-14');
  assert.strictEqual(made.body.achievement.hours, 42.5);

  const plain = await call('POST', '/api/v1/achievements', student, { title: 'No dates' });
  assert.strictEqual(plain.status, 201);
  assert.strictEqual(plain.body.achievement.completed_on, '');
  assert.strictEqual(plain.body.achievement.hours, null);

  const changed = await call('PATCH', `/api/v1/achievements/${made.body.achievement.id}`, student, {
    completed_on: '2026-05-20', hours: 40,
  });
  assert.strictEqual(changed.status, 200);
  assert.strictEqual(changed.body.achievement.completed_on, '2026-05-20');
  assert.strictEqual(changed.body.achievement.hours, 40);
  assert.strictEqual(changed.body.achievement.started_on, '2026-03-02', 'a field that was not sent is left alone');

  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: 'x', completed_on: '14/05/2026' })).status, 400);
  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: 'x', hours: 'many' })).status, 400);
  assert.strictEqual((await call('PATCH', `/api/v1/achievements/${made.body.achievement.id}`, student, { started_on: '2026-13-40' })).status, 400);

  const stored = await call('GET', '/api/v1/achievements', student);
  const row = stored.body.achievements.find((r) => r.id === made.body.achievement.id);
  assert.strictEqual(row.completed_on, '2026-05-20', 'the change is stored, not just echoed');

  await call('DELETE', `/api/v1/achievements/${made.body.achievement.id}`, student);
  await call('DELETE', `/api/v1/achievements/${plain.body.achievement.id}`, student);
});

test('a picture of a certificate is kept once, at an address the page can draw', async () => {
  /* The case the row used to lose: a photograph of a certificate. It is not a data URL in the
     row (that cap was 315 KB and a phone writes megabytes), it is one image in the media store
     with a URL on the row - and the page can put that URL in an <img>. */
  const bytes = Buffer.alloc(900 * 1024, 7);
  const data = 'data:image/png;base64,' + bytes.toString('base64');
  const created = await call('POST', '/api/v1/achievements', student, {
    title: 'Certificate photograph', issuer: 'Coursera', profile_kind: 'achievement',
    link: 'https://coursera.org/verify/photo1',
    file: { name: 'certificate.png', type: 'image/png', size: bytes.length, data },
  });
  assert.strictEqual(created.status, 201, 'a 900 KB image is under the store\'s 2 MB');
  const row = created.body.achievement;
  assert.strictEqual(row.evidence_type, 'file');
  assert.strictEqual(row.file.kept, true);
  assert.strictEqual(row.file.type, 'image/png');
  assert.strictEqual(row.file.data, '', 'the bytes are not carried in the row');
  assert.match(row.file.url, /^\/api\/v1\/media\/[A-Za-z0-9_-]{22}$/);

  const read = await call('GET', '/api/v1/achievements', student);
  const stored = read.body.achievements.find((r) => r.id === row.id);
  assert.strictEqual(stored.file.url, row.file.url, 'the same address comes back after a reload');

  const image = await fetch(base + row.file.url);
  assert.strictEqual(image.status, 200, 'the address serves the picture');
  assert.strictEqual(image.headers.get('content-type'), 'image/png');
  const served = Buffer.from(await image.arrayBuffer());
  assert.strictEqual(served.length, bytes.length);
  assert.ok(served.equals(bytes), 'the bytes that come back are the bytes that went in');

  /* Over the store's own cap the answer says so, and the record is not half-written. */
  const tooBig = 'data:image/png;base64,' + Buffer.alloc(3 * 1024 * 1024, 9).toString('base64');
  assert.strictEqual((await call('POST', '/api/v1/achievements', student, {
    title: 'Huge photograph', file: { name: 'huge.png', type: 'image/png', data: tooBig },
  })).status, 413);

  /* Deleting the row takes the picture with it: an image nothing lists must not stay served. */
  assert.strictEqual((await call('DELETE', `/api/v1/achievements/${row.id}`, student)).status, 200);
  assert.strictEqual((await fetch(base + row.file.url)).status, 404, 'the picture went with the row');
});

test('a certificate picture answers a stranger only while its row is on the public profile', async () => {
  /* A shared profile link carries the address of the picture, so the address has to stop answering
     the moment the student takes the row off their profile - otherwise a link sent last week keeps
     showing a certificate that was withdrawn. The owner still reads their own file, through the
     account's own route and the session it has. */
  const bytes = Buffer.alloc(4096, 3);
  const created = await call('POST', '/api/v1/achievements', student, {
    title: 'Withdrawable certificate', profile_kind: 'achievement',
    file: { name: 'cert.png', type: 'image/png', size: bytes.length, data: 'data:image/png;base64,' + bytes.toString('base64') },
  });
  assert.strictEqual(created.status, 201);
  const row = created.body.achievement;
  const url = row.file.url;

  const stranger = await fetch(base + url);
  assert.strictEqual(stranger.status, 200, 'a published row\'s picture is public');

  const ownerFile = await fetch(base + '/api/v1/achievements/' + row.id + '/file', { headers: { Authorization: 'Bearer ' + student } });
  assert.strictEqual(ownerFile.status, 200, 'the owner reads the bytes through their own session');
  assert.strictEqual(ownerFile.headers.get('content-type'), 'image/png');
  assert.ok(Buffer.from(await ownerFile.arrayBuffer()).equals(bytes));

  const noSession = await fetch(base + '/api/v1/achievements/' + row.id + '/file');
  assert.strictEqual(noSession.status, 401, 'that route is the account\'s own, not the public one');

  const off = await call('PATCH', `/api/v1/achievements/${row.id}`, student, { profile_kind: null });
  assert.strictEqual(off.status, 200);
  assert.strictEqual((await fetch(base + url)).status, 404, 'off the public profile, the address answers nothing');
  assert.strictEqual((await fetch(base + '/api/v1/achievements/' + row.id + '/file', { headers: { Authorization: 'Bearer ' + student } })).status, 200,
    'and the owner still has their own file');

  const back = await call('PATCH', `/api/v1/achievements/${row.id}`, student, { profile_kind: 'certificate' });
  assert.strictEqual(back.status, 200);
  assert.strictEqual((await fetch(base + url)).status, 200, 'published again, and the same address answers again');

  await call('DELETE', `/api/v1/achievements/${row.id}`, student);
  assert.strictEqual((await fetch(base + url)).status, 404, 'deleted, and the picture is gone with it');
});

test('a certificate that is a document travels the same way a photograph does', async () => {
  /* A certificate is a PDF more often than it is a photo. It is kept in the same store, carried by
     the same address, and it answers a stranger only while its row is on the public profile - and
     it is served as a document, inline, sandboxed, never as a page of this origin. */
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'utf8');
  const created = await call('POST', '/api/v1/achievements', student, {
    title: 'Data Structures certificate', profile_kind: 'certificate',
    file: { name: 'certificate.pdf', type: 'application/pdf', size: pdf.length, data: 'data:application/pdf;base64,' + pdf.toString('base64') },
  });
  assert.strictEqual(created.status, 201);
  const row = created.body.achievement;
  assert.strictEqual(row.file.type, 'application/pdf');
  assert.strictEqual(row.file.data, '', 'the document is not carried in the row');
  assert.match(row.file.url, /^\/api\/v1\/media\/[A-Za-z0-9_-]{22}$/);

  const served = await fetch(base + row.file.url);
  assert.strictEqual(served.status, 200, 'a published row\'s document is readable by a stranger');
  assert.strictEqual(served.headers.get('content-type'), 'application/pdf');
  assert.match(served.headers.get('content-disposition') || '', /^inline;/, 'it opens rather than downloads');
  assert.match(served.headers.get('content-security-policy') || '', /sandbox/, 'and it cannot run as a page of this origin');
  assert.strictEqual(served.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(Buffer.from(await served.arrayBuffer()).equals(pdf), 'the bytes that come back are the bytes that went in');

  const ownerFile = await fetch(base + '/api/v1/achievements/' + row.id + '/file', { headers: { Authorization: 'Bearer ' + student } });
  assert.strictEqual(ownerFile.status, 200);
  assert.strictEqual(ownerFile.headers.get('content-type'), 'application/pdf');

  const off = await call('PATCH', `/api/v1/achievements/${row.id}`, student, { profile_kind: null });
  assert.strictEqual(off.status, 200);
  assert.strictEqual((await fetch(base + row.file.url)).status, 404, 'off the public profile, the document stops answering');
  assert.strictEqual((await fetch(base + '/api/v1/achievements/' + row.id + '/file', { headers: { Authorization: 'Bearer ' + student } })).status, 200,
    'and the owner still has it');

  await call('DELETE', `/api/v1/achievements/${row.id}`, student);
  assert.strictEqual((await fetch(base + row.file.url)).status, 404, 'deleted, and the document is gone with it');

  /* A type the store does not keep is still refused rather than served as whatever it says it is. */
  const html = Buffer.from('<script>alert(1)</script>', 'utf8');
  const refused = await call('POST', '/api/v1/achievements', student, {
    title: 'A page', file: { name: 'page.html', type: 'text/html', data: 'data:text/html;base64,' + html.toString('base64') },
  });
  assert.strictEqual(refused.status, 201, 'the row is saved');
  assert.strictEqual(refused.body.achievement.file.kept, true, 'with the file kept as it always was');
  assert.strictEqual(refused.body.achievement.file.url, '', 'but never given a public address');
  await call('DELETE', `/api/v1/achievements/${refused.body.achievement.id}`, student);
});

test('a repository and a post are kept when they are real addresses, and refused when they are not', async () => {
  const made = await call('POST', '/api/v1/achievements', student, {
    title: 'A project', profile_kind: 'achievement',
    repo_url: 'https://github.com/EngMohamedElabsy/HuntYourTrack',
    linkedin_url: 'https://www.linkedin.com/posts/someone_something-activity-1234',
  });
  assert.strictEqual(made.status, 201);
  assert.strictEqual(made.body.achievement.repo_url, 'https://github.com/EngMohamedElabsy/HuntYourTrack');
  assert.ok(made.body.achievement.linkedin_url.startsWith('https://www.linkedin.com/posts/'));

  const git = await call('POST', '/api/v1/achievements', student, { title: 'git suffix', repo_url: 'https://github.com/owner/repo.git/' });
  assert.strictEqual(git.status, 201);
  assert.strictEqual(git.body.achievement.repo_url, 'https://github.com/owner/repo');

  const plain = await call('POST', '/api/v1/achievements', student, { title: 'nothing attached' });
  assert.strictEqual(plain.body.achievement.repo_url, '');
  assert.strictEqual(plain.body.achievement.linkedin_url, '');

  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: 'x', repo_url: 'https://github.com/EngMohamedElabsy' })).status, 400);
  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: 'x', repo_url: 'https://gitlab.com/owner/repo' })).status, 400);
  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: 'x', linkedin_url: 'https://www.linkedin.com/in/someone' })).status, 400);
  assert.strictEqual((await call('POST', '/api/v1/achievements', student, { title: 'x', linkedin_url: 'javascript:alert(1)' })).status, 400);

  const changed = await call('PATCH', `/api/v1/achievements/${made.body.achievement.id}`, student, { repo_url: 'https://github.com/owner/other' });
  assert.strictEqual(changed.status, 200);
  assert.strictEqual(changed.body.achievement.repo_url, 'https://github.com/owner/other');
  assert.strictEqual(changed.body.achievement.linkedin_url, made.body.achievement.linkedin_url, 'the post is left alone');

  await call('DELETE', `/api/v1/achievements/${made.body.achievement.id}`, student);
  await call('DELETE', `/api/v1/achievements/${git.body.achievement.id}`, student);
  await call('DELETE', `/api/v1/achievements/${plain.body.achievement.id}`, student);
});
