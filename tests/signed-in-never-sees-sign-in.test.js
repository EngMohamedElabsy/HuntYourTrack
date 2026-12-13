/* A signed-in account must never be shown a sign-in form.
 *
 * The guard bounced a signed-in account that landed on another account type's page to
 * auth.html?error=unauthorized, which paints the sign-in card in front of somebody who is already
 * signed in. Every such person reads that as being logged out - a head administrator reported the
 * console as unreachable because of it. The profile page had the same shape: its empty state
 * offered "Sign in to see your own" to everybody, including a signed-in admin.
 *
 * Both are now an in-page state with one press to the workspace the account actually holds. These
 * tests pin the shape, because the failure is a redirect nobody notices until a person is staring
 * at a login form while signed in.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const GUARD = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'guard.js'), 'utf8');
const PROFILE = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'student-profile.js'), 'utf8');

test('a role mismatch does not bounce a signed-in account to the sign-in page', () => {
  assert.ok(!/redirectToAuth\(\s*'unauthorized'/.test(GUARD),
    'the guard still bounces a role mismatch to auth.html');
  assert.ok(/function showWrongWorkspace\(/.test(GUARD), 'the guard has no wrong-workspace state');
  assert.ok(/showWrongWorkspace\(user\)/.test(GUARD), 'the guard never draws the wrong-workspace state');
});

test('the wrong-workspace state keeps the session and points at the account own workspace', () => {
  const body = GUARD.slice(GUARD.indexOf('function showWrongWorkspace('), GUARD.indexOf('function apiIsOff('));
  assert.ok(!/clearLocalSession\(/.test(body), 'the wrong-workspace state signs the person out');
  ['admin.html', 'employer.html', 'student.html'].forEach((page) => {
    assert.ok(body.indexOf(page) >= 0, 'the wrong-workspace state has no way to ' + page);
  });
});

test('the profile page does not offer a sign-in to a reader who is signed in', () => {
  const card = PROFILE.slice(PROFILE.indexOf('function noneCard('), PROFILE.indexOf('function brokenCard('));
  assert.ok(/hyt_session_user/.test(card), 'the profile empty state does not read the session before offering a way out');
  assert.ok(/own \? own\.href : 'auth\.html'/.test(card), 'the profile empty state still points at auth.html for everybody');
  assert.ok(/Back to the site/.test(card), 'the profile empty state has no way back to the site');
});

test('a refused page asks the server for nothing', () => {
  /* The page modules fire their reads before the guard has answered, so the guard installs a gate
     on fetch: an API call waits for the guard's answer, and a refused page answers it with the 403
     the server would have sent. Without the gate, a student visiting the employer workspace sent
     three employer-only reads and collected three refusals. */
  assert.ok(/window\.fetch = function/.test(GUARD), 'the guard installs no fetch gate');
  assert.ok(/AUTH_PATHS/.test(GUARD) && /auth\\\/\(me\|login/.test(GUARD), 'the gate does not exempt the guard own session read');
  assert.ok(/status: 403/.test(GUARD), 'a refused page does not answer its own calls with the refusal');
  assert.ok(/guardAnswer = \{ allows: false \}/.test(GUARD), 'the guard never marks a page as refused');
});
