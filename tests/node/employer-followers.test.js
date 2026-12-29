'use strict';
/**
 * The follower count, in the demo layer: a number the employer cannot derive from the page, so it is
 * read from the server and the answer carries the rule it was counted by.
 *
 * What it must do: count people (not rows) who follow this organisation by the name the follow
 * button sends, ignore follows of other organisations, and answer the same way after an unfollow.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-followers-test-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../../backend/app');

let server;
let base;
let employerToken;
let employerName;
let postingId;
const students = [];

const call = async (method, pathname, { token, body } = {}) => {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;

  const login = await call('POST', '/api/v1/auth/login', { body: { email: 'employer@huntyourtrack.local', password: 'HuntYourTrack2026!' } });
  employerToken = login.body.token;
  employerName = login.body.user.name;
  const posting = await call('POST', '/api/v1/opportunities', {
    token: employerToken,
    /* A posting needs the organisation it is for - the route refuses one that names only a title
       since #1837, because the board drew the poster's own name as the company. This fixture was
       written before that rule and stopped reaching its own assertions at the posting step. */
    body: { title: 'Follower Test Internship', kind: 'internship', org: 'Follower Test Company' },
  });
  postingId = posting.body.posting.id;
  for (const n of ['A', 'B']) {
    const reg = await call('POST', '/api/v1/auth/register', {
      body: { email: `follower.${n}@example.com`, password: 'ProofPass2026!', name: `Follower ${n}` },
    });
    students.push(reg.body.token);
  }
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

test('a follower count of nobody is a real zero, and it carries the rule', async () => {
  const { status, body } = await call('GET', '/api/v1/employers/me/followers', { token: employerToken });
  assert.equal(status, 200);
  assert.equal(body.count, 0);
  assert.match(body.rule, /counted from company follows that name your organisation/);
  assert.ok(body.matchedOn.includes(employerName), 'the count should say which names it matched on');
});

test('people who follow the organisation by name are counted once each', async () => {
  for (const token of students) {
    const follow = await call('POST', '/api/v1/follows', { token, body: { targetType: 'company', targetId: employerName } });
    assert.ok([200, 201].includes(follow.status), `follow answered ${follow.status}`);
  }
  let { body } = await call('GET', '/api/v1/employers/me/followers', { token: employerToken });
  assert.equal(body.count, 2);

  // the same person following the same organisation again is not a second follower
  await call('POST', '/api/v1/follows', { token: students[0], body: { targetType: 'company', targetId: employerName } });
  ({ body } = await call('GET', '/api/v1/employers/me/followers', { token: employerToken }));
  assert.equal(body.count, 2, 'one person counts once');
});

test('a follow of a different organisation is not counted', async () => {
  await call('POST', '/api/v1/follows', { token: students[0], body: { targetType: 'company', targetId: 'Some Other Company' } });
  const { body } = await call('GET', '/api/v1/employers/me/followers', { token: employerToken });
  assert.equal(body.count, 2);
});

test('an unfollow takes the number down with it', async () => {
  await call('DELETE', `/api/v1/follows/company/${encodeURIComponent(employerName)}`, { token: students[0] });
  const { body } = await call('GET', '/api/v1/employers/me/followers', { token: employerToken });
  assert.equal(body.count, 1);
});

test('a student cannot read an employer\'s follower count', async () => {
  const { status } = await call('GET', '/api/v1/employers/me/followers', { token: students[1] });
  assert.equal(status, 403);
});

test('the page prints the count as a sentence, and prints nothing when there is none', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'pages', 'employer.html'), 'utf8');
  assert.match(page, /id="emp-followers-line"/);
  // it is a line under the header, not a fifth cell in the four-stage strip
  assert.strictEqual((page.match(/id="emp-kpi-followers"/g) || []).length, 0);
  const render = page.slice(page.indexOf('function renderFollowerKpi'), page.indexOf('async function loadFollowers'));
  /* The rule of 26 December, and it replaced the one this test used to assert: a number is printed as
     a sentence, and no number prints nothing at all. "No follower count right now" was a sentence
     standing where a figure belongs on a page that does not show followers, and the employer hub's
     own change (770809a29) took it out. So the absence is now asserted as an empty, hidden line
     rather than as a reason, and the two sentences that carry a number are still asserted. */
  assert.match(render, /followerState\.count === null/);
  assert.match(render, /line\.textContent = ''/);
  assert.match(render, /line\.hidden = true/);
  assert.doesNotMatch(render, /'No follower count right now\\.'/);
  assert.match(render, /'No one follows your organisation yet\.'/);
  assert.match(render, /person follows/);
  assert.match(render, /people follow/);
  assert.doesNotMatch(render, /followerState\.rule \?/);
});
