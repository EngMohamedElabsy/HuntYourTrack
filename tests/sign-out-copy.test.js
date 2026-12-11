'use strict';
/* A page a stranger reaches may say what it holds. It may not say they were here before.
 *
 * The route guard reveals the student and employer workspaces to a browser with no session: the
 * shipped export, read-only, with a line at the top telling the reader to sign in. So the top of
 * the student page said "sign in" and the heading under it said "Welcome back", and the only thing
 * that ever rewrote that heading is the settings sync, which returns early when there is no user.
 * The kicker above it already said "Student dashboard", so the heading carried nothing a
 * session-less reader needed, and it carried one thing that was false.
 *
 * This reads the markup rather than a rendered page, because the markup is what a stranger gets
 * before any script runs and it is where the wrong words were. Headings only: a button or an empty
 * state that explains itself ("Nothing saved yet") is doing its job, and sweeping every string
 * would go red on honest copy and then get deleted.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGES = ['frontend/index.html'].concat(
  fs.readdirSync(path.join(ROOT, 'frontend', 'pages'))
    .filter((f) => f.endsWith('.html'))
    .sort()
    .map((f) => 'frontend/pages/' + f),
);

/* About the reader, not about the word. A heading may welcome a first-time visitor, and the
   signed-in greeting stays personal ("Welcome back, Sam"). What it may not do is assume a
   history, a save or an activity that a browser with no session has not got. */
const RETURNING_READER = [
  [/welcome back/i, 'greets the reader as somebody who was here before'],
  [/good to see you again/i, 'greets the reader as somebody who was here before'],
  [/continue where you left off/i, 'assumes work the reader did in an earlier visit'],
  [/your saved (items|courses|searches)/i, 'assumes saves the reader has not made'],
  [/your (applications|cv score|progress)/i, 'assumes activity the reader has not done'],
];

/* The static text of each heading: tags and entities out, whitespace collapsed. */
const headings = (html) => [...html.matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi)]
  .map((m) => ({
    tag: 'h' + m[1],
    text: m[2].replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim(),
  }))
  .filter((h) => h.text);

test('no heading on a page a stranger can reach greets them as a returning reader', () => {
  const offenders = [];
  for (const page of PAGES) {
    for (const h of headings(fs.readFileSync(path.join(ROOT, page), 'utf-8'))) {
      for (const [re, why] of RETURNING_READER) {
        if (re.test(h.text)) offenders.push(`${page} <${h.tag}> "${h.text}" ${why}`);
      }
    }
  }
  assert.deepStrictEqual(offenders, [],
    'a page a stranger can reach greets them as a returning reader:\n  ' + offenders.join('\n  '));
});

test('the student heading says what the page holds, and the signed-in greeting stays personal', () => {
  const page = fs.readFileSync(path.join(ROOT, 'frontend/pages/student.html'), 'utf-8');
  const heading = page.match(/<h1 id="student-welcome-heading">([\s\S]*?)<\/h1>/);
  assert.ok(heading, 'the student page still has its welcome heading');
  assert.doesNotMatch(heading[1], /welcome back/i, 'the default heading is not a greeting to somebody who left');
  assert.match(heading[1], /\S/, 'and it is not empty either');
  // the greeting a signed-in student gets is still theirs
  assert.match(page, /Welcome back, \$\{user\.name \|\| 'Student'\}/, 'the signed-in greeting still names the student');
});

/* The workspace bar drew an account chip from the role label: "S Student" on the student page and
   "E Employer" on the employer page, in a browser with no session, beside a Sign in control. The
   label names the page, not a person. The bar now reads the session itself and drops the chip
   when there is nobody behind it, and the public bar's chip, which is the Sign in link, stays. */
test('the bar knows when no account answers, from the keys the rest of the site uses', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'frontend/js/shared-shell.js'), 'utf-8');
  /* The reader is two functions: hasToken, which decides whether there is a session at all, and
     sessionUser, which reads the object. Both are lifted. Lifting only the second is what this test
     used to do, and it died on a name it never defined the moment the reader started asking whether
     a session existed - the harness ran a function whose helper was not in scope. */
  const token = shell.match(/function hasToken\(\) \{[\s\S]*?\n    \}/);
  const source = shell.match(/function sessionUser\(\) \{[\s\S]*?\n    \}/);
  assert.ok(token, 'the bar still asks whether a session exists before reading who is in it');
  assert.ok(source, 'the bar still has its session reader');
  /* The helpers are lifted out of the shell and run against a fake window, the way the courses page's
     count helpers are lifted and run against a table: the rule is tested, not the markup. */
  const withWindow = (w) => new Function('window', token[0] + '\n' + source[0] + '\nreturn sessionUser;')(w);
  const store = (data) => ({ getItem: (k) => (k in data ? data[k] : null) });
  const win = (session, local) => ({ sessionStorage: store(session), localStorage: store(local) });
  /* api.js writes the token and the object together at sign-in and clears both on a 401, so a
     signed-in browser has both and every case below that is about the object carries its token. */

  assert.strictEqual(withWindow(win({}, {}))(), null, 'no keys at all is nobody');
  assert.deepStrictEqual(
    withWindow(win({ hyt_token: 'a.b.c' }, { hyt_session_user: JSON.stringify({ id: 'u1', name: 'Sam' }) }))(),
    { id: 'u1', name: 'Sam' },
    'the key api.js writes is an account, alongside the token api.js writes with it',
  );
  assert.strictEqual(
    withWindow(win({}, { hyt_session_user: JSON.stringify({ id: 'u1', name: 'Sam' }) }))(),
    null,
    'the object left behind when the token is gone is not a session',
  );
  assert.strictEqual(withWindow(win({ hyt_token: 'a.b.c' }, {}))(), null, 'a token alone names nobody');
  assert.strictEqual(withWindow(win({ hyt_token: 'a.b.c' }, { hyt_user: '{not json' }))(), null,
    'a value that will not parse is nobody');
  assert.strictEqual(
    withWindow(win({ hyt_token: 'a.b.c' }, { hyt_session_user: JSON.stringify({ name: 'no id' }) }))(),
    null,
    'an object with neither id nor email is not an account',
  );
});

test('with no account the workspace chip is the Sign in link, not a role initial', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'frontend/js/shared-shell.js'), 'utf-8');
  /* The chip is the bar's only account control, so it is not dropped: a signed-out visitor gets the
     chip the public bar already shows a stranger, the person glyph and "Sign in". */
  assert.match(shell, /if \(!sessionUser\(\)\) \{[\s\S]{0,900}hyt-ws-profile-chip[\s\S]{0,900}>Sign in</,
    'the signed-out workspace chip says Sign in');
  assert.match(shell, /signIn\.setAttribute\('href', \(config\.navPrefix \|\| ''\) \+ 'auth\.html'\)/,
    'and it points at the sign-in page');
  assert.match(shell, /GUEST_GLYPH/, 'and shows the glyph the public chip shows a stranger, never an initial');
  assert.match(shell, /chip\.tagName === 'BUTTON'/,
    'only the workspace chip is swapped: the public bar already renders a link');
});
