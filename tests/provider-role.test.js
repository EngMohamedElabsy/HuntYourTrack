/* A provider can sign in and see its own page, and only its own page.
 *
 * There are three roles in the product and only two of them have a session. A student gets a
 * workspace, an admin gets a console, and a provider - a university or company that owns courses in
 * the catalog - has a public page and no way to be that provider. This file holds the fourth role's
 * rules: it is provisioned rather than self-registered, it lands on its own page, it may open the
 * public catalog and nothing that belongs to another role, and the one stack that cannot store the
 * role refuses it by name instead of reading it as a student.
 *
 * The lite layer is exercised through its real transport. The MySQL router cannot run here without a
 * database, so its refusal is proved the way the profile-name test proves that route: the handler is
 * mounted for real and only the database and the auth middleware are replaced.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'provider-role-test-secret-32bytes-minimum!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-provider-role-${process.pid}.json`);

const { createApp } = require('../backend/app');
const rateLimit = require('../backend/lib/rate-limit');

function clearBuckets() {
  rateLimit.sweep(Date.now() + 60 * 60 * 1000);
}

const DEMO_PASSWORD = 'HuntYourTrack2026!';

test('the provider seat signs in and lands with its own provider', async (t) => {
  const app = createApp({ mode: 'lite' });
  const server = app.listen(0);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const api = `${origin}/api/v1`;
  const post = (p, body, token) => { clearBuckets(); return fetch(api + p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  }); };
  const get = (p, token) => { clearBuckets(); return fetch(api + p, { headers: { Authorization: `Bearer ${token}` } }); };

  try {
    const login = await post('/auth/login', { email: 'provider@huntyourtrack.local', password: DEMO_PASSWORD });
    const signedIn = await login.json();
    assert.equal(login.status, 200, `the provisioned provider seat signs in: ${JSON.stringify(signedIn)}`);
    assert.equal(signedIn.user.role, 'provider', 'the session carries the fourth role');
    assert.equal(signedIn.user.providerSlug, 'coursera', 'the session carries the provider the seat speaks for');
    assert.ok(signedIn.token, 'the sign-in issued a token');
    const token = signedIn.token;

    await t.test('it is the same account on the next read, not a role read out of the browser', async () => {
      const me = await get('/auth/me', token);
      assert.equal(me.status, 200);
      const body = await me.json();
      assert.equal(body.user.role, 'provider');
      assert.equal(body.user.providerSlug, 'coursera');
    });

    await t.test('it cannot reach another role\'s workspace', async () => {
      /* The employer's approval queue and the admin's user list are the two the other roles own.
         A provider holding a real token must be refused by the server, not only by a page guard. */
      assert.equal((await get('/employer/approvals', token)).status, 403, 'the employer queue is refused');
      assert.equal((await get('/admin/users', token)).status, 403, 'the admin user list is refused');
      assert.equal((await get('/auth/sessions', token)).status, 200, 'its own session is still readable');
    });

    await t.test('a provider cannot register itself', async () => {
      /* Provisioned, never self-registrable: a public "sign up as Coursera" is a claim anyone can
         make about a company that is not them. Same answer the MySQL router gives. */
      const asked = await post('/auth/register', {
        name: 'Not Coursera', email: `not-coursera-${Date.now()}@example.test`,
        password: 'ProviderPass123!', role: 'provider',
      });
      assert.equal(asked.status, 400, 'a registration asking for the provider role is refused');
      assert.equal((await asked.json()).error, 'Invalid role specified.');
    });
  } finally {
    server.close();
    try { fs.rmSync(process.env.LITE_STATE_FILE, { force: true }); } catch (err) { /* already gone */ }
  }
});

test('the browser is wired for the fourth role, in one place per decision', () => {
  const auth = fs.readFileSync(path.join(ROOT, 'frontend/js/auth.js'), 'utf8');
  assert.match(auth, /provider: 'provider\.html'/, 'a provider lands on its own page');
  assert.match(auth, /provider: new Set\(PUBLIC_PAGES\)/, 'a provider may open the public catalog and nothing else');
  assert.match(auth, /function providerHome\(user\)/, 'the address of that page is built from the session');
  assert.match(auth, /Provider accounts are provisioned by the platform and cannot be self-registered\./, 'the sign-up form refuses the role');

  const topbar = fs.readFileSync(path.join(ROOT, 'frontend/js/topbar-account.js'), 'utf8');
  assert.match(topbar, /provider: 'provider\.html'/, 'the top bar knows where a provider lives');
  assert.match(topbar, /provider: 'Provider'/, 'and names the seat');
  assert.match(topbar, /My provider page/, 'the menu offers the provider its own page');

  const dock = fs.readFileSync(path.join(ROOT, 'frontend/js/dock-model.js'), 'utf8');
  assert.match(dock, /provider: 'pages\/provider\.html'/, 'the dock knows the page');
  assert.match(dock, /r === 'provider'/, 'and recognises the role, so a provider is never treated as a student');
  assert.match(dock, /providerSlug: function/, 'the dock reads the slug from the session for the page address');

  const page = fs.readFileSync(path.join(ROOT, 'frontend/pages/provider.html'), 'utf8');
  assert.match(page, /id="hyt-provider-owner"/, 'the page has a band for the signed-in provider');

  const script = fs.readFileSync(path.join(ROOT, 'frontend/js/provider.js'), 'utf8');
  assert.match(script, /HTY_API|HYT_API\.me\(\)/, 'the band is filled from a checked session');
  assert.match(script, /hyt-follow-btn, \.hyt-provider-save/, 'and the page stops offering to follow itself');

  const migration = fs.readFileSync(path.join(ROOT, 'database/sql/core/030_provider_accounts.sql'), 'utf8');
  assert.match(migration, /MODIFY COLUMN role ENUM\('student','employer','admin','provider'\)/, 'the role reaches the accounts table');
  assert.match(migration, /ADD COLUMN provider_slug VARCHAR\(160\)/, 'and the link to the provider it speaks for');
  assert.match(migration, /MODIFY COLUMN sender_role ENUM\('student','employer','admin','system','provider'\)/, 'messages can carry a provider sender');
  assert.match(migration, /WHEN 'provider' THEN 4/, 'the legacy users view maps a provider to 4, not to a student');
  assert.match(migration, /CREATE OR REPLACE VIEW app_users[\s\S]*provider_slug/, 'the API view exposes the new column');

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.match(readme, /\| `provider@huntyourtrack\.local` \| `HuntYourTrack2026!` \|/, 'the published accounts table names the provider seat');
});
