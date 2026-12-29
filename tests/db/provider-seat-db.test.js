'use strict';
/**
 * A provider seat, against real MySQL: it signs in, it reads its own provider's page and its own
 * courses, and it cannot read anyone else's.
 *
 * The isolation case is the reason this file exists. Two provisioned seats, bound to two different
 * providers, are asked for their courses, and each answer is checked twice: every row's provider
 * is the seat's own, and the total is that provider's count from the database rather than the
 * catalogue's. A seat that could read another provider's rows would be worse than no seat at all,
 * and no single screenshot would show it.
 *
 * `npm test` has to stay runnable with nothing running, so this file lives behind
 * tests/run-api-if-databases.js, which skips it when the ports are closed.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { createApp } = require('../../backend/app');
const { queryAll, one } = require('../../backend/db/mysql');
const mongo = require('../../backend/db/mongo');

let server;
let base;
const created = [];

async function api(path, options = {}) {
  const response = await fetch(base + path, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (err) { body = text; }
  return { status: response.status, body };
}

async function login(email, password) {
  const r = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return { status: r.status, body: r.body, token: r.body && r.body.token ? r.body.token : '' };
}

function authed(token) {
  return { headers: { Authorization: 'Bearer ' + token } };
}

/* Two providers that really hold courses, so the isolation check compares two non-empty sets. */
async function twoProvidersWithCourses() {
  const rows = await queryAll(
    `SELECT p.slug, COUNT(c.id) AS courses
       FROM providers p JOIN courses c ON c.provider_id = p.id AND c.visibility = 'visible'
      GROUP BY p.slug HAVING courses > 0 ORDER BY courses DESC LIMIT 2`
  );
  assert.equal(rows.length, 2, 'the seeded database has at least two providers with courses');
  return rows.map((r) => ({ slug: r.slug, courses: Number(r.courses) }));
}

/* The ids a provider owns, read from the database rather than from the API under test: the
   isolation assertion compares two independent sources, so an API that leaked another provider's
   rows could not also be the thing that defines what "its own rows" means. */
async function ownedIds(slug) {
  const rows = await queryAll(
    `SELECT c.external_id FROM courses c JOIN providers p ON p.id = c.provider_id
      WHERE p.slug = ? AND c.visibility = 'visible'`,
    [slug]
  );
  return new Set(rows.map((r) => r.external_id));
}

async function provisionSeat(role, providerSlug, password) {
  const email = `seat-${crypto.randomUUID().slice(0, 8)}@example.invalid`;
  const hash = await bcrypt.hash(password, 4);
  const result = await queryAll(
    `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, provider_slug, email_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [crypto.randomUUID(), 'seat' + crypto.randomUUID().slice(0, 6), email, hash, 'Seat Test', role, 'computers-ai', 'Partnerships', providerSlug]
  );
  created.push(result.insertId);
  return email;
}

test.before(async () => {
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
});

test.after(async () => {
  for (const id of created) {
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]);
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]);
  }
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongo.close().catch(() => {});
});

test('a provisioned provider seat signs in and reads its own page and its own courses', async () => {
  const [own] = await twoProvidersWithCourses();
  const email = await provisionSeat('provider', own.slug, 'SeatTest2026!');
  const session = await login(email, 'SeatTest2026!');
  assert.equal(session.status, 200, 'the seat signs in through the same route a student uses');
  assert.equal(session.body.user.role, 'provider');
  assert.equal(session.body.user.providerSlug, own.slug);

  const me = await api('/provider/me', authed(session.token));
  assert.equal(me.status, 200);
  assert.equal(me.body.provider.slug, own.slug);
  assert.equal(me.body.account.providerSlug, own.slug);
  assert.equal(me.body.stats.courses, own.courses, 'the number on the page is the database count for this provider');

  const courses = await api('/provider/courses?limit=100', authed(session.token));
  assert.equal(courses.status, 200);
  assert.equal(courses.body.scope.providerSlug, own.slug);
  assert.equal(courses.body.scope.readOnly, true);
  assert.ok(courses.body.courses.length > 0, 'the seat sees its own courses, not an empty page');
  const ownIds = await ownedIds(own.slug);
  for (const course of courses.body.courses) {
    assert.ok(ownIds.has(course.id), 'every row is a course this provider owns, by id');
  }
  assert.equal(courses.body.total, own.courses);
});

test('two seats read two different providers and neither can reach the other\'s rows', async () => {
  const [first, second] = await twoProvidersWithCourses();
  assert.notEqual(first.slug, second.slug);
  const seatA = await login(await provisionSeat('provider', first.slug, 'SeatTest2026!'), 'SeatTest2026!');
  const seatB = await login(await provisionSeat('provider', second.slug, 'SeatTest2026!'), 'SeatTest2026!');
  assert.equal(seatA.status, 200);
  assert.equal(seatB.status, 200);

  const a = await api('/provider/courses?limit=100', authed(seatA.token));
  const b = await api('/provider/courses?limit=100', authed(seatB.token));
  assert.equal(a.body.total, first.courses);
  assert.equal(b.body.total, second.courses);
  const idsA = await ownedIds(first.slug);
  const idsB = await ownedIds(second.slug);
  assert.ok(a.body.courses.length > 0 && b.body.courses.length > 0);
  assert.ok(a.body.courses.every((c) => idsA.has(c.id) && !idsB.has(c.id)),
    'every row seat A reads belongs to its own provider and to none of seat B\'s');
  assert.ok(b.body.courses.every((c) => idsB.has(c.id) && !idsA.has(c.id)),
    'every row seat B reads belongs to its own provider and to none of seat A\'s');
  assert.equal(new Set(a.body.courses.map((c) => c.id)).size, a.body.courses.length, 'no duplicate rows in one page');

  // the catalogue total is neither seat's number, which is what proves the filter is the seat's own
  const catalogue = await one("SELECT COUNT(*) AS total FROM courses WHERE visibility = 'visible'");
  assert.notEqual(Number(catalogue.total), a.body.total);
  assert.notEqual(Number(catalogue.total), b.body.total);

  // asking for the other provider by name is refused, and the refusal names the seat's own provider
  const crossed = await api('/provider/courses?provider=' + encodeURIComponent(second.slug), authed(seatA.token));
  assert.equal(crossed.status, 403);
  assert.match(String(crossed.body.error || ''), new RegExp(first.slug));
});

test('a student session cannot read a provider page', async () => {
  const email = await provisionSeat('student', null, 'SeatTest2026!');
  const session = await login(email, 'SeatTest2026!');
  assert.equal(session.status, 200);
  const me = await api('/provider/me', authed(session.token));
  assert.equal(me.status, 403);
});

test('an unbound provider seat is refused at sign-in rather than given a session that reads nothing', async () => {
  const email = await provisionSeat('provider', null, 'SeatTest2026!');
  const session = await login(email, 'SeatTest2026!');
  assert.equal(session.status, 403);
  assert.match(String(session.body.error || ''), /not bound to a provider/);
});

test('a provider seat bound to a slug no provider answers is refused at sign-in', async () => {
  const email = await provisionSeat('provider', 'no-such-provider-slug', 'SeatTest2026!');
  const session = await login(email, 'SeatTest2026!');
  assert.equal(session.status, 403);
  assert.match(String(session.body.error || ''), /no provider in the directory has that slug/);
});
