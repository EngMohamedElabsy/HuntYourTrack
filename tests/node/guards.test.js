'use strict';
/**
 * The route and page guards, as a test rather than as a habit.
 *
 *   node --test tests/guards.test.js      (and `npm test` runs it)
 *
 * Three questions, asked the way an attacker would ask them:
 *   1. does a route that needs a session answer a stranger?
 *   2. does a route that belongs to a role answer the wrong role?
 *   3. can one account reach another account's row?
 *
 * It also reads the pages: any page that calls an account endpoint must load the guard, and the
 * pages that are deliberately public are listed here with the reason they are public, so making
 * one of them private is a decision someone has to write down rather than a line someone deletes.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-guards-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../../backend/app');
const { requireScope } = require('../../backend/middleware/auth');

let server;
let base;

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  studentToken = await tokenFor('student@huntyourtrack.local', 'HuntYourTrack2026!', 'student');
  employerToken = await tokenFor('employer@huntyourtrack.local', 'HuntYourTrack2026!', 'employer');
  adminToken = await tokenFor('youssef.kamal@example.com', 'HuntYourTrack2026!', 'admin');
  secondStudent = await tokenFor(`guard.b.${stamp}@huntyourtrack.local`, 'GuardPass2026!', 'student');
  secondEmployer = await tokenFor(`guard.e2.${stamp}@huntyourtrack.local`, 'GuardPass2026!', 'employer');
  assert.ok(studentToken && employerToken && adminToken && secondStudent && secondEmployer, 'the guard suite needs one session per role');
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

async function call(method, pathname, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let parsed = null;
  try { parsed = await res.json(); } catch (err) { /* some refusals are not JSON */ }
  return { status: res.status, body: parsed };
}

async function tokenFor(email, password, role) {
  const login = await call('POST', '/api/v1/auth/login', null, { email, password });
  if (login.body && login.body.token) return login.body.token;
  const made = await call('POST', '/api/v1/auth/register', null, { name: `Guard ${role}`, email, password, role });
  return made.body && made.body.token;
}

let studentToken, employerToken, adminToken, secondStudent, secondEmployer;

/* Every route below must refuse a stranger with 401 and a wrong role with 403.
 * `roles` is who may reach it; 'session' means any signed-in account. */
const SESSION = ['student', 'employer', 'admin'];
const ROUTES = [
  ['GET', '/api/v1/auth/me', SESSION],
  ['GET', '/api/v1/auth/sessions', SESSION],
  ['POST', '/api/v1/auth/password', SESSION],
  ['PATCH', '/api/v1/auth/profile', SESSION],
  ['GET', '/api/v1/auth/dev-mailbox', ['admin']],
  ['POST', '/api/v1/auth/admin/provision', ['admin']],
  ['GET', '/api/v1/admin/stats', ['admin']],
  ['GET', '/api/v1/admin/users', ['admin']],
  ['GET', '/api/v1/admin/reports', ['admin']],
  ['GET', '/api/v1/admin/sources', ['admin']],
  ['POST', '/api/v1/admin/sync', ['admin']],
  ['GET', '/api/v1/approvals', ['admin']],
  ['GET', '/api/v1/moderation/queue', ['admin']],
  ['GET', '/api/v1/reports', ['admin']],
  ['POST', '/api/v1/reports', SESSION],
  ['GET', '/api/v1/employer/approvals', ['employer', 'admin']],
  ['POST', '/api/v1/opportunities', ['employer', 'admin']],
  ['GET', '/api/v1/applications', SESSION],
  ['GET', '/api/v1/saves', SESSION],
  ['GET', '/api/v1/follows', SESSION],
  ['GET', '/api/v1/notifications', SESSION],
  ['GET', '/api/v1/threads', SESSION],
  ['GET', '/api/v1/roadmap', SESSION],
];

const tokenByRole = () => ({ student: studentToken, employer: employerToken, admin: adminToken });

/* A route this mode does not implement answers 404 to everyone, including its own role. Those
 * are dropped from the matrix, but the count is asserted, so a change that 404s the whole API
 * cannot turn this suite into a pass. */
const implemented = [];

test('the matrix covers the routes this mode actually serves', async () => {
  for (const entry of ROUTES) {
    const [method, route, roles] = entry;
    const { status } = await call(method, route, tokenByRole()[roles[0]], method === 'GET' ? undefined : {});
    if (status !== 404) implemented.push(entry);
  }
  /* Lite implements a subset of the full API (no /admin/sources, /admin/sync and friends), so the
   * matrix cannot demand every entry. It does demand the core ones, so a change that 404s the
   * surface this suite is meant to protect fails here instead of passing quietly. */
  const core = [
    'GET /api/v1/auth/me', 'GET /api/v1/admin/stats', 'GET /api/v1/employer/approvals',
    'POST /api/v1/opportunities', 'GET /api/v1/applications', 'GET /api/v1/roadmap',
  ];
  const present = new Set(implemented.map(([method, route]) => `${method} ${route}`));
  for (const route of core) assert.ok(present.has(route), `${route} is not served in this mode, so the matrix would skip it`);
  assert.ok(implemented.length >= 18, `only ${implemented.length} guarded routes exist in this mode`);
});

test('a route that needs a session refuses a stranger', async () => {
  for (const [method, route] of implemented) {
    const { status } = await call(method, route, null, method === 'GET' ? undefined : {});
    assert.equal(status, 401, `${method} ${route} answered a signed-out caller with ${status}`);
  }
});

test('a route that belongs to a role refuses the other roles', async () => {
  for (const [method, route, roles] of implemented) {
    if (roles.length === SESSION.length) continue;
    for (const role of SESSION.filter((r) => !roles.includes(r))) {
      const { status } = await call(method, route, tokenByRole()[role], method === 'GET' ? undefined : {});
      assert.equal(status, 403, `${method} ${route} answered a ${role} with ${status}, expected 403`);
    }
  }
});

test('the role that is allowed is not refused', async () => {
  for (const [method, route, roles] of implemented) {
    const role = roles[0];
    const { status } = await call(method, route, tokenByRole()[role], method === 'GET' ? undefined : {});
    assert.notEqual(status, 401, `${method} ${route} refused its own role (${role}) with 401`);
    assert.notEqual(status, 403, `${method} ${route} refused its own role (${role}) with 403`);
  }
});

test('one account cannot reach another account\'s row', async () => {
  const stamp = Date.now();
  const a = await tokenFor(`guard.owner.a.${stamp}@huntyourtrack.local`, 'GuardPass2026!', 'student');
  const b = await tokenFor(`guard.owner.b.${stamp}@huntyourtrack.local`, 'GuardPass2026!', 'student');

  const providers = await call('GET', '/api/v1/providers?limit=1', null);
  const providerId = providers.body && providers.body.providers && providers.body.providers[0]
    && (providers.body.providers[0].id || providers.body.providers[0].slug);

  const save = await call('POST', '/api/v1/saves', b, { providerId, kind: 'provider' });
  const saveId = save.body && (save.body.save && save.body.save.id || save.body.id);
  if (saveId) {
    const stolen = await call('DELETE', `/api/v1/saves/${saveId}`, a);
    assert.ok([403, 404].includes(stolen.status), `student A deleted B's save with ${stolen.status}`);
  }

  const follow = await call('POST', '/api/v1/follows', b, { providerId });
  const followId = follow.body && (follow.body.follow && follow.body.follow.id || follow.body.id);
  if (followId) {
    const stolen = await call('DELETE', `/api/v1/follows/${followId}`, a);
    assert.ok([403, 404].includes(stolen.status), `student A deleted B's follow with ${stolen.status}`);
  }

  const thread = await call('POST', '/api/v1/threads', b, { subject: 'Guard thread', body: 'hello', to: 'employer' });
  const threadId = thread.body && (thread.body.thread && (thread.body.thread.id || thread.body.thread.threadId) || thread.body.id);
  if (threadId) {
    const stolen = await call('GET', `/api/v1/threads/${threadId}`, a);
    assert.ok([403, 404].includes(stolen.status), `student A read B's thread with ${stolen.status}`);
  }

  /* two employers, one posting */
  const post = await call('POST', '/api/v1/opportunities', secondEmployer, {
    title: 'Guard posting', kind: 'job', description: 'guard suite', location: 'Cairo', applyUrl: 'https://example.com/apply',
  });
  const postingId = post.body && (post.body.posting && (post.body.posting.id || post.body.posting.postingId) || post.body.id || post.body.opportunityId);
  if (postingId) {
    const edit = await call('PATCH', `/api/v1/opportunities/${postingId}`, employerToken, { title: 'taken' });
    assert.ok([403, 404].includes(edit.status), `employer E1 edited E2's posting with ${edit.status}`);
    const drop = await call('DELETE', `/api/v1/opportunities/${postingId}`, employerToken);
    assert.ok([403, 404].includes(drop.status), `employer E1 deleted E2's posting with ${drop.status}`);
    const byStudent = await call('PATCH', `/api/v1/opportunities/${postingId}`, studentToken, { title: 'student' });
    assert.ok([403, 404].includes(byStudent.status), `a student edited a posting with ${byStudent.status}`);
  }
});

/* The legacy file-backed reads answered anyone, including ?email= on the message list. The API
 * owns both surfaces, so these two paths must not hand out stored account data to a stranger. */
test('the legacy file-backed reads do not answer a stranger', async () => {
  for (const route of ['/api/v1/reports', '/api/v1/messages']) {
    const { status, body } = await call('GET', route, null);
    assert.ok([401, 404].includes(status), `${route} answered a signed-out caller with ${status}`);
    assert.ok(!body || !Array.isArray(body.reports || body.threads), `${route} returned stored rows to a stranger`);
  }
});

test('an admin holding no scopes holds no permission', () => {
  const run = (user) => new Promise((resolve) => {
    const req = { user };
    requireScope('manage_users')(req, {}, (err) => resolve(err || null));
  });
  return (async () => {
    const empty = await run({ role: 'admin', scopes: [] });
    assert.ok(empty && empty.status === 403, 'an admin with no scopes was let through a scope check');
    const wrong = await run({ role: 'admin', scopes: ['view_numbers'] });
    assert.ok(wrong && wrong.status === 403, 'an admin with a different scope was let through');
    const held = await run({ role: 'admin', scopes: ['manage_users'] });
    assert.equal(held, null, 'an admin holding the scope was refused');
    const notAdmin = await run({ role: 'student', scopes: ['manage_users'] });
    assert.ok(notAdmin && notAdmin.status === 403, 'a student holding an admin scope name was let through');
  })();
});

/* Being an admin is not the permission to make more admins. The seeded administrator holds every
 * console scope, so it can create a narrow one; the narrow one must not be able to widen itself
 * by provisioning a fresh full administrator. */
test('a narrowly scoped administrator cannot mint another administrator', async () => {
  const narrowEmail = `guard.narrow.${Date.now()}@huntyourtrack.local`;
  const made = await call('POST', '/api/v1/auth/admin/provision', adminToken, {
    name: 'Narrow Admin', email: narrowEmail, password: 'GuardPass2026!', scopes: ['view_numbers'],
  });
  assert.equal(made.status, 201, `the seeded admin could not provision: ${made.status} ${JSON.stringify(made.body)}`);

  const narrow = await call('POST', '/api/v1/auth/login', null, { email: narrowEmail, password: 'GuardPass2026!' });
  assert.ok(narrow.body && narrow.body.token, 'the narrow administrator could not sign in');

  const escalate = await call('POST', '/api/v1/auth/admin/provision', narrow.body.token, {
    name: 'Second Admin', email: `guard.escalated.${Date.now()}@huntyourtrack.local`, password: 'GuardPass2026!',
  });
  assert.equal(escalate.status, 403, `a view_numbers admin provisioned an administrator with ${escalate.status}`);

  const widen = await call('PATCH', '/api/v1/admin/users/1/scopes', narrow.body.token, { scopes: ['manage_users', 'manage_settings'] });
  assert.equal(widen.status, 403, `a view_numbers admin changed scopes with ${widen.status}`);
});

/* ---- the pages ---- */
const PAGE_DIR = path.join(__dirname, '..', '..', 'frontend', 'pages');
const pages = fs.readdirSync(PAGE_DIR).filter((f) => f.endsWith('.html'));
const readPage = (f) => fs.readFileSync(path.join(PAGE_DIR, f), 'utf8');

/* Endpoints that only answer a session. A page that calls one of these is an account surface.
 *
 * HYT_SERVER is the second door onto the same endpoints (server-mode.js: saves, follows, roadmap,
 * applications). This detector named only HYT_API.*, and a page reached the account through
 * HYT_SERVER.saves.list() while being classified public by a check that could not see it. */
const ACCOUNT_CALLS = /HYT_SERVER\s*[.&|]|HYT_API\.(me|sessions|revokeSession|changePassword|updateProfile|logout|saves|follows|threads|messages|applications|roadmap|apply|saveProvider|followProvider|markAllNotificationsRead)\s*\(/;

/* Deliberately public, with the reason. A page that reads only this browser's storage, or a
 * catalogue the site publishes to everyone, needs no session. */
const PUBLIC_PAGES = {
  'auth.html': 'the sign-in page itself',
  'reset.html': 'opened from an email link, with a token instead of a session',
  'index.html': 'the landing page',
  'courses.html': 'the public catalogue',
  'internships.html': 'the public catalogue',
  'jobs.html': 'the public catalogue',
  'providers.html': 'the public catalogue',
  'provider.html': 'one provider, public',
  'details.html': 'one course, public',
  'search.html': 'the public search',
  'explore.html': 'the public catalogue',
  'splash.html': 'the entry splash',
  'roadmap.html': 'draws this browser\'s plan, calls no account endpoint',
  'onboarding.html': 'draws this browser\'s choices and calls the public keyword parser',
  'cv-match.html': 'the CV check: reads a CV and ranks it against the published catalogue, no account endpoint',
  'profile.html': 'a student\'s shared profile: the link carries the profile in its fragment, so a reader with no account and no server reads exactly what they were sent',
  'students.html': 'the directory of published profiles: a reader with no account reads the list of students who chose to publish, which is the point of publishing',
  'person.html': 'one account, opened from a link: a reader with no account reads the profile that account published (GET /people/:id/public) and nothing else, which is the whole point of sending the link',
  'invite.html': 'opened from an invitation link by somebody who has no account yet: the token in the link is the credential, and the two routes it calls (/invitations/open and /invitations/accept) are public reads and a public join, not account endpoints',
};

/* The two maps above say what each page is for. The directory says which pages exist, and until
 * this check ran they could disagree: the public list named a page that had been deleted and
 * nothing noticed, while a deleted account page only threw a raw ENOENT if someone happened to
 * run this file. Both directions are checked now, so the build fails with the page named and the
 * only fixes are the deliberate ones - delete the row with the page, or restore the page. */
const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend');
/* the landing page sits at the site root, every other page one directory down */
const pageFile = (page) => [path.join(PAGE_DIR, page), path.join(FRONTEND_DIR, page)].find((f) => fs.existsSync(f));

test('every page the guard names exists, and every guarded page is named', () => {
  for (const page of Object.keys(PUBLIC_PAGES)) {
    assert.ok(pageFile(page), `${page} is on the public list but no such page exists: delete the row with the page`);
  }
  for (const page of Object.keys(ACCOUNT_PAGES)) {
    assert.ok(pageFile(page), `${page} is on the account list but no such page exists: delete the row with the page`);
  }
  for (const page of pages) {
    const html = readPage(page);
    if (!/<script src="\.\.\/js\/guard\.js"/.test(html)) continue;
    assert.ok(ACCOUNT_PAGES[page], `${page} loads guard.js and is not on the account list: add it with the roles it allows`);
  }
});

test('every page that calls an account endpoint loads the guard', () => {
  for (const page of pages) {
    const html = readPage(page);
    if (!ACCOUNT_CALLS.test(html)) continue;
    assert.match(html, /guard\.js/, `${page} calls an account endpoint but does not load guard.js`);
    assert.match(html, /data-allowed-roles="[a-z,]+"/, `${page} loads the guard without naming the roles it allows`);
  }
});

/* The pages whose whole point is a signed-in account, with the roles the page accepts. Deleting
 * the guard from one of these fails here instead of waiting for someone to open the page signed
 * out and notice it drew a personal shell for a visitor with no account.
 *
 * person.html is not one of them: it is the page a link is sent to, and the reader of a link has no
 * account. Its guard sent that reader to the sign-in page, which is the one thing a shared link
 * cannot do. js/person.js owns the no-account state instead, and reads the published snapshot from
 * GET /people/:id/public. */
const ACCOUNT_PAGES = {
  'student.html': 'student',
  'employer.html': 'employer',
  'admin.html': 'admin',
  'provider-settings.html': 'provider',
};

test('every account surface loads the guard, with the roles it accepts', () => {
  for (const [page, roles] of Object.entries(ACCOUNT_PAGES)) {
    const html = readPage(page);
    assert.match(html, /<script src="\.\.\/js\/guard\.js"/, `${page} does not load guard.js`);
    assert.ok(
      html.includes(`data-allowed-roles="${roles}"`),
      `${page} should allow ${roles} and does not name them`
    );
    // The guard resolves the session through HYT_API.me(); a page that loads guard.js before
    // api.js throws on the first line and never hides anything.
    const guardAt = html.indexOf('js/guard.js');
    const apiAt = html.indexOf('js/api.js');
    assert.ok(apiAt !== -1 && apiAt < guardAt, `${page} loads guard.js before api.js`);
  }
});

/* The full-mode provisioning route cannot be exercised here: it needs MySQL, and this box has no
 * server to talk to. What can be checked is that the handler still asks for the scope before it
 * writes the row, so deleting the check fails the build instead of waiting for someone to try it.
 * This reads the source: it catches the check being removed, not a check that was inverted. */
test('provisioning asks for manage_users before it creates an administrator', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'backend/routes/auth.api.routes.js'), 'utf8');
  const start = src.indexOf("router.post('/admin/provision'");
  assert.ok(start !== -1, 'the provisioning route moved: this check needs updating');
  const handler = src.slice(start);
  const insertAt = handler.indexOf('INSERT INTO app_users');
  // the code, not the comment: a check that searched for the word would pass on a comment alone
  const scopeAt = handler.indexOf("scope === 'manage_users'");
  assert.ok(insertAt !== -1, 'the provisioning handler no longer inserts an account: this check needs updating');
  assert.ok(scopeAt !== -1 && scopeAt < insertAt, 'the provisioning handler creates an administrator without asking for manage_users');
});

/* The approvals routes are the ones where full mode and lite mode disagreed: lite has asked for
 * approve_posts since the scope middleware landed, and the modular router served full mode with the
 * admin role alone. The two must ask the same question, or a section the console hides is one curl
 * away. This reads the source: it catches the check being removed, not a check that was inverted. */
test('the approvals routes in full mode ask for approve_posts', () => {
  const { ADMIN_SCOPES } = require('../../backend/lib/admin-scopes');
  assert.ok(ADMIN_SCOPES.includes('approve_posts'), 'approve_posts is no longer one of the console scopes');
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'backend/routes/postings.api.routes.js'), 'utf8');
  for (const route of ["router.get('/approvals'", "router.patch('/approvals/:id'"]) {
    const at = src.indexOf(route);
    assert.ok(at !== -1, `${route} moved: this check needs updating`);
    const line = src.slice(at, src.indexOf('\n', at));
    assert.ok(/requireRole\('admin'\)/.test(line), `${route} lost its admin role check`);
    assert.ok(/requireScope\('approve_posts'\)/.test(line), `${route} answers an administrator without asking for approve_posts`);
  }
});

test('a page that needs no session is on the public list, with a reason', () => {
  for (const page of pages) {
    const html = readPage(page);
    if (/guard\.js/.test(html)) continue;
    assert.ok(PUBLIC_PAGES[page], `${page} loads no guard and is not on the public list: either guard it or say why it is public`);
  }
});

/* A bounce is the guard saying "this browser holds no session", and it has to leave the browser
   in the state a sign out leaves it in. api.js writes the token into both stores and the user
   object into both under two names, so a bounce that cleared only this tab's token left the
   browser signed in to a session the server had already ended: the account pill and the account
   menu kept drawing a removed account on every page that never asks the server. */
test('a bounce clears every key a session lives in, in both stores', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'guard.js'), 'utf8');
  const list = /LOCAL_SESSION_KEYS\s*=\s*\[([^\]]*)\]/.exec(src);
  assert.ok(list, 'guard.js no longer names the keys a session lives in');
  for (const key of ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user']) {
    assert.ok(list[1].includes("'" + key + "'"), 'the bounce stopped clearing ' + key + ', so a removed account stays signed in on this browser');
  }
  assert.match(src, /\[window\.sessionStorage, window\.localStorage\]/, 'the bounce clears one store and not the other, and api.js writes both');
});
