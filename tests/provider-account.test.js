'use strict';
/**
 * The provider seat: an account bound to one provider, which reads that provider's page and that
 * provider's courses and is refused every other provider's rows.
 *
 *   npx node --test tests/provider-account.test.js
 *
 * Three things are pinned here, and the third is the one that matters most:
 *
 *   1. the seat exists and carries its binding on the account row, so the page it lands on and the
 *      courses it reads come from the session and not from the address;
 *   2. it is provisioned, never self-registered - the registration refusal is asserted here and in
 *      tests/register-refusals.test.js, which is the table all three implementations answer;
 *   3. a provider asking for another provider's rows is refused, by the server, with a sentence
 *      that names the provider the account is actually signed in as. Two seats are created in this
 *      suite (Coursera and MIT) so the refusal is measured between two real accounts rather than
 *      between one account and a slug typed into a URL.
 *
 * Lite mode, because that is the mode a test can start with no database. The MySQL stack answers
 * the same registration request with the same sentence (backend/routes/auth.api.routes.js) and
 * refuses a provider sign-in by naming database/sql/core/030_provider_accounts.sql, which is
 * written and has not been run.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-provider-account-${process.pid}.json`);
// the administrator who provisions the second seat, and the password this run gives it
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../backend/app');
const providerScope = require('../backend/lib/provider-scope');

const ROOT = path.join(__dirname, '..');
const DEMO_PASSWORD = 'HuntYourTrack2026!';
const MIT_SLUG = 'massachusetts-institute-of-technology';
const COURSERA_SLUG = 'coursera';
const COURSERA_COURSES = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'provider-courses.json'), 'utf8'))[COURSERA_SLUG].length;
const MIT_COURSES = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'provider-courses.json'), 'utf8'))[MIT_SLUG].length;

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
  const raw = await res.text();
  let body = null;
  try { body = raw ? JSON.parse(raw) : null; } catch (err) { body = { raw }; }
  return { status: res.status, body };
}

async function login(email, password) {
  const { status, body } = await json('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(status, 200, `sign-in for ${email} failed: ${JSON.stringify(body)}`);
  return body;
}

const auth = (token) => ({ headers: { Authorization: `Bearer ${token}` } });

/* ---------------------------------------------------------------- the rule itself */

test('the scope rule answers four ways and refuses the fifth', () => {
  const asProvider = (slug) => ({ role: 'provider', provider_slug: slug });

  assert.throws(() => providerScope.scopeFor(null, COURSERA_SLUG), (err) => err.status === 401);
  assert.throws(() => providerScope.scopeFor({ role: 'student' }, COURSERA_SLUG), (err) => err.status === 403 && /Only a provider account/.test(err.message));
  assert.throws(() => providerScope.scopeFor({ role: 'employer' }, null), (err) => err.status === 403);
  // a provider row with no binding is not quietly treated as "any provider"
  assert.throws(() => providerScope.scopeFor(asProvider(''), COURSERA_SLUG), (err) => err.status === 403 && /not bound to a provider/.test(err.message));

  // no slug in the request means the account's own page
  assert.equal(providerScope.scopeFor(asProvider(COURSERA_SLUG), undefined), COURSERA_SLUG);
  assert.equal(providerScope.scopeFor(asProvider(COURSERA_SLUG), ''), COURSERA_SLUG);
  assert.equal(providerScope.scopeFor(asProvider(COURSERA_SLUG), COURSERA_SLUG.toUpperCase()), COURSERA_SLUG);

  // and another provider's slug is the refusal, naming the seat it actually is
  assert.throws(() => providerScope.scopeFor(asProvider(COURSERA_SLUG), MIT_SLUG), (err) => {
    assert.equal(err.status, 403);
    assert.match(err.message, /belongs to another provider/);
    assert.match(err.message, new RegExp(COURSERA_SLUG));
    assert.ok(!err.message.includes(MIT_SLUG), 'the refusal names the account\'s own provider, not the one it asked for');
    return true;
  });
});

/* ---------------------------------------------------------------- the seat exists */

test('the provider seat signs in carrying the provider it is bound to', async () => {
  const session = await login('provider@huntyourtrack.local', DEMO_PASSWORD);
  assert.equal(session.user.role, 'provider');
  assert.equal(session.user.providerSlug, COURSERA_SLUG);

  const me = await json('/api/v1/auth/me', auth(session.token));
  assert.equal(me.status, 200);
  assert.equal(me.body.user.role, 'provider');
  assert.equal(me.body.user.providerSlug, COURSERA_SLUG);
});

test('its own page and its own numbers come back for the account, from the account', async () => {
  const seat = await login('provider@huntyourtrack.local', DEMO_PASSWORD);
  const me = await json('/api/v1/provider/me', auth(seat.token));
  assert.equal(me.status, 200);
  assert.equal(me.body.provider.slug, COURSERA_SLUG);
  assert.equal(me.body.provider.name, 'Coursera');
  assert.equal(me.body.stats.courses, COURSERA_COURSES, 'the count is the catalog\'s count for this provider');
  assert.equal(me.body.account.name, 'Laila Mansour');

  /* The address cannot change whose page this is: ?provider= is not read by this route at all. */
  const withSlug = await json(`/api/v1/provider/me?provider=${MIT_SLUG}`, auth(seat.token));
  assert.equal(withSlug.status, 200);
  assert.equal(withSlug.body.provider.slug, COURSERA_SLUG);
});

test('its own courses are its own, row by row', async () => {
  const seat = await login('provider@huntyourtrack.local', DEMO_PASSWORD);
  const page = await json('/api/v1/provider/courses?limit=200', auth(seat.token));
  assert.equal(page.status, 200);
  assert.equal(page.body.total, COURSERA_COURSES);
  assert.ok(page.body.courses.length > 0);
  assert.ok(page.body.courses.every((c) => c.provider === 'Coursera'),
    'every row on a provider\'s own page names that provider');
  assert.equal(page.body.scope.providerSlug, COURSERA_SLUG);
  assert.equal(page.body.scope.readOnly, true);
});

/* ---------------------------------------------------------------- the refusal */

test('another provider\'s rows are refused, in words that name the seat', async () => {
  const seat = await login('provider@huntyourtrack.local', DEMO_PASSWORD);
  const refused = await json(`/api/v1/provider/courses?provider=${MIT_SLUG}`, auth(seat.token));
  assert.equal(refused.status, 403);
  assert.match(refused.body.error, /belongs to another provider/);
  assert.match(refused.body.error, new RegExp(COURSERA_SLUG));
  assert.ok(!('courses' in refused.body), 'a refusal carries no rows at all, not an empty page');

  // and the same request with no slug at all still answers with the account's own rows
  const own = await json('/api/v1/provider/courses?limit=1', auth(seat.token));
  assert.equal(own.status, 200);
  assert.equal(own.body.courses[0].provider, 'Coursera');
});

test('a student, an employer and a visitor hold no provider rows', async () => {
  const student = await login('student@huntyourtrack.local', DEMO_PASSWORD);
  const asStudent = await json('/api/v1/provider/me', auth(student.token));
  assert.equal(asStudent.status, 403);
  assert.match(asStudent.body.error, /Only a provider account/);

  const employer = await login('employer@huntyourtrack.local', DEMO_PASSWORD);
  const asEmployer = await json('/api/v1/provider/courses', auth(employer.token));
  assert.equal(asEmployer.status, 403);

  const anonymous = await json('/api/v1/provider/me');
  assert.equal(anonymous.status, 401);
});

/* ---------------------------------------------------------------- provisioned, never registered */

test('the seat cannot be self-registered', async () => {
  const { status, body } = await json('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Coursera Partnerships', email: 'claim@example.com', password: 'Password123!', role: 'provider' }),
  });
  assert.equal(status, 403);
  assert.equal(body.error, 'Provider accounts can only be provisioned by an existing admin.');
});

test('an administrator provisions a second seat, and that seat reads only its own provider', async () => {
  const admin = await login('admin@huntyourtrack.local', DEMO_PASSWORD);

  const created = await json('/api/v1/auth/admin/provision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
    body: JSON.stringify({
      name: 'Dana Whitfield',
      email: 'provider-mit@huntyourtrack.local',
      password: 'ProviderSeat2026!',
      role: 'provider',
      providerSlug: MIT_SLUG,
    }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.user.role, 'provider');
  assert.equal(created.body.user.providerSlug, MIT_SLUG);

  const seat = await login('provider-mit@huntyourtrack.local', 'ProviderSeat2026!');
  const me = await json('/api/v1/provider/me', auth(seat.token));
  assert.equal(me.status, 200);
  assert.equal(me.body.provider.slug, MIT_SLUG);
  assert.equal(me.body.stats.courses, MIT_COURSES);

  const ownRows = await json('/api/v1/provider/courses?limit=50', auth(seat.token));
  assert.equal(ownRows.status, 200);
  assert.ok(ownRows.body.courses.every((c) => c.provider === 'Massachusetts Institute of Technology'));

  // the two seats refuse each other, in both directions
  const mitAskingCoursera = await json(`/api/v1/provider/courses?provider=${COURSERA_SLUG}`, auth(seat.token));
  assert.equal(mitAskingCoursera.status, 403);
  assert.match(mitAskingCoursera.body.error, new RegExp(MIT_SLUG));

  const courseraAskingMit = await json(`/api/v1/provider/courses?provider=${MIT_SLUG}`, auth(await login('provider@huntyourtrack.local', DEMO_PASSWORD).then((s) => s.token)));
  assert.equal(courseraAskingMit.status, 403);
});

test('a provisioned seat must name a provider the directory has, and only an admin may make one', async () => {
  const admin = await login('admin@huntyourtrack.local', DEMO_PASSWORD);
  const unknown = await json('/api/v1/auth/admin/provision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
    body: JSON.stringify({ name: 'Ghost', email: 'ghost@huntyourtrack.local', password: 'ProviderSeat2026!', role: 'provider', providerSlug: 'no-such-provider' }),
  });
  assert.equal(unknown.status, 404);
  assert.match(unknown.body.error, /no-such-provider/);

  const noSlug = await json('/api/v1/auth/admin/provision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
    body: JSON.stringify({ name: 'No Slug', email: 'noslug@huntyourtrack.local', password: 'ProviderSeat2026!', role: 'provider' }),
  });
  assert.equal(noSlug.status, 400);
  assert.match(noSlug.body.error, /providerSlug/);

  const student = await login('student@huntyourtrack.local', DEMO_PASSWORD);
  const asStudent = await json('/api/v1/auth/admin/provision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
    body: JSON.stringify({ name: 'Sneaky', email: 'sneaky@huntyourtrack.local', password: 'ProviderSeat2026!', role: 'provider', providerSlug: COURSERA_SLUG }),
  });
  assert.equal(asStudent.status, 403);

  const wrongRole = await json('/api/v1/auth/admin/provision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
    body: JSON.stringify({ name: 'Student Seat', email: 'student-seat@huntyourtrack.local', password: 'ProviderSeat2026!', role: 'student' }),
  });
  assert.equal(wrongRole.status, 400);
});

/* ---------------------------------------------------------------- the page has to agree */

test('the page, the role map and the menu know the fourth role', () => {
  const authJs = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'auth.js'), 'utf8');
  assert.match(authJs, /provider:\s*'provider\.html'/, 'ROLE_REDIRECTS carries the provider landing page');
  assert.match(authJs, /provider:\s*new Set\(PUBLIC_PAGES\.concat\(\['provider\.html'\]\)\)/, 'a provider may open the public pages and its own');

  const html = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'provider.html'), 'utf8');
  assert.ok(html.includes('id="hyt-provider-account"'), 'the page carries the identity band');
  const accountAt = html.indexOf('../js/provider-account.js');
  const providerAt = html.indexOf('../js/provider.js');
  assert.ok(accountAt > 0, 'the page loads the account resolver');
  assert.ok(accountAt < providerAt, 'the resolver runs before the page decides which view to draw');

  /* The account menu is drawn by the one bar now. The role-to-page mapping is an inline branch in
     that module rather than a PORTALS table, so the assertion names the page the provider seat
     lands on rather than the shape of the table it used to sit in; what it checks is unchanged. */
  const topbar = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'shell.js'), 'utf8');
  assert.match(topbar, /effectiveRole === 'provider'\s*\?\s*'provider\.html'/, 'the account menu has somewhere to send a provider');
  assert.match(topbar, /providerSlug/, 'and it addresses the page by the provider the account owns');

  /* The role the page acts on comes from the server, never from a value the browser stores. */
  const account = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'provider-account.js'), 'utf8');
  assert.ok(account.includes("call('/auth/me')"), 'the resolver asks the server who this is');
  assert.ok(!/localStorage\.getItem\('hyt_session_user'\)/.test(account), 'and does not read a stored role');

  /* The registration form does not offer the seat, and the client-side refusal names it. */
  const form = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'auth.html'), 'utf8');
  assert.ok(!/value="provider"/.test(form), 'no sign-up option creates a provider');
  assert.match(authJs, /Admin and provider accounts are provisioned/);
});
