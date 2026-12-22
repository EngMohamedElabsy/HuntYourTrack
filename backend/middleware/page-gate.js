'use strict';
/**
 * The page gate: four documents that belong to one account type each, served only to that type.
 *
 * Why it exists. Every page is a static file, and express.static served /pages/admin.html to
 * anyone who asked: 350,922 bytes of console markup, hidden after the fact by frontend/js/guard.js.
 * The data behind it was always gated (the API answers 401 without a token), but the document was
 * not. docs/project/server-page-gating-spec.md is the reasoning; this is shape A from it.
 *
 * What it does, for exactly the three paths below and no others:
 *
 *   no session       302 to pages/auth.html?redirect=<page>&error=login_required
 *   a bad session    302 to the same place with error=session_expired
 *   wrong role       403, and a small document that says which account type the page is for
 *   right role       next(), with Cache-Control private, no-store and Vary: Cookie
 *
 * The path is resolved the way express.static resolves it. `express.static` is mounted with
 * `extensions: ['html']`, so /pages/admin and /pages/admin.html are the same file; a gate keyed on
 * the URL string alone would leave /pages/admin downloadable and look fixed in every test that
 * asked for the obvious URL. tests/page-gate.test.js asks for both.
 *
 * What it deliberately does not do: it does not decide anything about the API, it does not touch
 * any page but these four, and it does not run on a build with no server (the static host), where
 * there is nothing to run it.
 */
const path = require('path');
const { readCookie } = require('../lib/session-cookie');
const { isUnreachable } = require('../lib/driver-codes');

/* The role (or roles) each gated document belongs to. This table is the server's copy of what each
   page states in its own data-allowed-roles attribute, and tests/page-gate.test.js fails when the
   two disagree, so a role change cannot land in one place only.
 *
 * pages/provider.html is deliberately not here. It is a public catalogue page - the top bar's
 * results and providers.html link to it with ?id=<slug>, it shows a provider's identity, website,
 * courses and related opportunities, and provider-account.js hides the account band for visitors
 * and for every other role. The first version of this table listed it because its name matches the
 * provider seat, and that put a public detail page behind the provider role: a student got a 403
 * and a visitor was bounced to sign-in, which broke provider discovery for everyone except the
 * provider. The private surface is /provider/me and the write endpoints, and those are gated where
 * they are defined. A page whose own markup states data-allowed-roles is a role document; one that
 * does not is not. */
const GATED = Object.freeze({
  '/pages/admin.html': ['admin'],
  '/pages/student.html': ['student'],
  '/pages/employer.html': ['employer'],
  /* The provider seat's own settings page: its profile, the account it signs in with, its theme.
     It states data-allowed-roles="provider" and loads guard.js, so it is a role document by the
     rule below, and it was the one page that stated a role the table did not know - served to
     anyone, refused only by the client gate and the API. The provider's PUBLIC page
     (pages/provider.html) is still deliberately absent; see the comment above. */
  '/pages/provider-settings.html': ['provider'],
});

const GATED_PATHS = Object.keys(GATED);

/**
 * The gated path a request would be served from, or '' when it is not gated.
 * Handles the extension-less form the static handler also answers.
 */
/**
 * The gated path a request resolves to, or '' when it resolves to none of the four.
 *
 * This matches on what the static handler will actually open, not on the string as it arrived.
 * express.static decodes percent-escapes and collapses dot segments before it resolves a file, so
 * /pages/%61dmin.html and /pages/./admin.html are both the console; a matcher that compares the raw
 * path hands out both while looking correct in any test that spells the URL properly.
 *
 * The decode is single, because the static handler decodes once: /pages/%2561dmin.html reaches it as
 * the literal text %61dmin.html, which is not a file, and it answers 404. Gating that spelling would
 * turn a 404 into a sign-in redirect, and this gate is not allowed to change what a missing file
 * does. Same for a trailing slash or a trailing dot, which the handler also refuses.
 *
 * Case is left alone for the same reason: /pages/ADMIN.HTML is a 404 on the deployment target, and a
 * gate that folded case would be claiming a bypass that does not exist.
 */
function gatedPathFor(pathname) {
  const raw = String(pathname || '');
  if (!raw) return '';
  let decoded;
  try { decoded = decodeURIComponent(raw); } catch (err) { return ''; }
  const normal = path.posix.normalize(decoded.split('\\').join('/'));
  const candidates = [normal];
  if (!normal.endsWith('/')) candidates.push(`${normal}.html`);
  for (const candidate of candidates) {
    if (GATED_PATHS.indexOf(candidate) >= 0) return candidate;
  }
  return '';
}

const ROLE_NOUNS = {
  admin: 'an administrator',
  employer: 'an employer',
  student: 'a student',
  provider: 'a provider',
};

const ROLE_PAGES = {
  admin: 'admin.html',
  employer: 'employer.html',
  student: 'student.html',
  provider: 'provider.html',
};

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

function listOfNouns(roles) {
  const nouns = roles.map((role) => ROLE_NOUNS[role] || 'another account type');
  if (nouns.length === 1) return nouns[0];
  return nouns.slice(0, -1).join(', ') + ' or ' + nouns[nouns.length - 1];
}

/* The same card the guard draws for a signed-in account on another type's page, served by the
   server instead: same words, no session cleared, one press to the page the account does hold.
   It is deliberately self-contained - inline styles only - because a 403 that needs a stylesheet
   is a 403 that can render wrong. */
function wrongWorkspaceHtml(role, allowed) {
  const held = ROLE_NOUNS[role] || 'signed in';
  const needs = listOfNouns(allowed);
  const home = ROLE_PAGES[role] || 'index.html';
  const homeLabel = role === 'admin' ? 'Open the admin console'
    : (role === 'employer' ? 'Open the employer workspace'
      : (role === 'provider' ? 'Open your provider page' : 'Open your dashboard'));
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HuntYourTrack - signed in, wrong page</title>
<meta name="robots" content="noindex">
<style>
  html,body{margin:0;height:100%;background:#0b1220;color:#e8edf7;font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  main{min-height:100%;display:flex;align-items:center;justify-content:center;padding:1.5rem}
  .card{max-width:34rem;width:100%;padding:1.6rem;border:1px solid #2a3550;border-radius:1rem;background:#111a2b}
  .tag{margin:0 0 .5rem;font-size:.72rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#7aa2ff}
  h1{margin:0 0 .6rem;font-size:1.25rem;line-height:1.3}
  p{margin:0 0 .9rem;font-size:.92rem;color:#a9b6cc}
  .actions{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1.1rem}
  a{display:inline-block;padding:.6rem 1rem;border-radius:.6rem;font-weight:700;font-size:.88rem;text-decoration:none}
  a.in{background:#3b6cf6;color:#fff}
  a.out{border:1px solid #2a3550;color:#e8edf7}
</style></head>
<body><main><div class="card" id="hyt-wrong-workspace">
<p class="tag">Signed in, wrong page</p>
<h1>You are signed in as ${escapeHtml(held)}</h1>
<p>This page is for ${escapeHtml(needs)}. Your session is still open and nothing has been signed
out: the console, your saved items and your account are where you left them.</p>
<div class="actions">
<a class="in hyt-so-in" href="/pages/${escapeHtml(home)}">${escapeHtml(homeLabel)}</a>
<a class="out" href="/">Back to the site</a>
</div>
</div></main></body></html>`;
}

/* The page a signed-in person gets when the database that resolves their session is not answering.
 *
 * Before this, the gate called lookup() and let whatever it threw reach the server's error handler,
 * which answers in the API's JSON shape - so a person reloading their dashboard with MySQL stopped
 * got a wall of JSON in the browser ("success":false,"code":"DB_UNREACHABLE",...), not a page and
 * not a sentence they could act on. The API should answer JSON; a document should answer a document.
 *
 * It is deliberately not the gated shell. Serving /pages/admin.html when the session cannot be read
 * would hand the console markup to any cookie holder, which is the thing this gate exists to stop.
 * It says which database is down, says the session is still there, and reloads itself until the
 * database answers, so the person is not left to guess whether to refresh. */
function degradedHtml(store) {
  const which = escapeHtml(store || 'A database this site depends on');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HuntYourTrack - ${which} is not answering</title>
<meta name="robots" content="noindex">
<style>
  html,body{margin:0;height:100%;background:#0b1220;color:#e8edf7;font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  main{min-height:100%;display:flex;align-items:center;justify-content:center;padding:1.5rem}
  .card{max-width:34rem;width:100%;padding:1.6rem;border:1px solid #2a3550;border-radius:1rem;background:#111a2b}
  .tag{margin:0 0 .5rem;font-size:.72rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#ffb347}
  h1{margin:0 0 .6rem;font-size:1.25rem;line-height:1.3}
  p{margin:0 0 .9rem;font-size:.92rem;color:#a9b6cc}
  .actions{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1.1rem}
  a,button{display:inline-block;padding:.6rem 1rem;border-radius:.6rem;font-weight:700;font-size:.88rem;text-decoration:none;cursor:pointer}
  a.in,button.in{background:#3b6cf6;color:#fff;border:0}
  a.out{border:1px solid #2a3550;color:#e8edf7}
  .tick{margin:.9rem 0 0;font-size:.8rem;color:#7f8ca6}
</style></head>
<body><main><div class="card" id="hyt-database-down">
<p class="tag">Database not answering</p>
<h1>${which} is not answering, so this page cannot load</h1>
<p>HuntYourTrack keeps its accounts and its courses in MySQL, and that server is not replying right
now. This page needs it to check your session, so it is waiting rather than showing you a version of
your account that may be wrong.</p>
<p>Nothing was signed out and nothing was changed. Start the database and this page reloads by
itself; if you started it on purpose, the reload will pick it up within a few seconds.</p>
<div class="actions">
<button class="in" onclick="location.reload()">Try now</button>
<a class="out" href="/api/v1/health">What the server says (health)</a>
</div>
<p class="tick" id="hyt-database-down-tick">Reloading in 5 seconds.</p>
</div></main>
<script>
  (function () {
    var left = 5;
    var tick = document.getElementById('hyt-database-down-tick');
    setInterval(function () {
      left -= 1;
      if (left <= 0) { location.reload(); return; }
      if (tick) tick.textContent = 'Reloading in ' + left + ' second' + (left === 1 ? '' : 's') + '.';
    }, 1000);
  })();
</script>
</body></html>`;
}

/**
 * Build the middleware. `lookup(token)` resolves a session token to `{ role }` or null; it is
 * injected so the gate can be tested without a database and so each mode can answer from its own
 * store (app.js passes the SQL lookup in full mode and the lite store's in lite mode).
 *
 * `store` is the name of that database, for the one page this gate serves itself when it cannot be
 * reached ("MySQL" in the full stack).
 */
function createPageGate(options = {}) {
  const lookup = typeof options.lookup === 'function' ? options.lookup : async () => null;
  const store = options.store || 'The database this site depends on';

  return function pageGate(req, res, next) {
    const method = String(req.method || '').toUpperCase();
    /* express.static answers GET and HEAD and nothing else, so there is nothing to protect on a
       POST and no reason to change what a POST to these paths answers. */
    if (method !== 'GET' && method !== 'HEAD') return next();

    const gated = gatedPathFor(req.path);
    if (!gated) return next();

    const allowed = GATED[gated];
    const page = gated.slice(gated.lastIndexOf('/') + 1).replace(/\.html$/, '');

    const backToSignIn = (error) => {
      const query = new URLSearchParams({ redirect: page });
      if (error) query.set('error', error);
      res.redirect(302, `/pages/auth.html?${query.toString()}`);
    };

    const token = readCookie(req);
    if (!token) return backToSignIn('login_required');

    Promise.resolve()
      .then(() => lookup(token))
      .then((user) => {
        const role = user && user.role ? String(user.role).toLowerCase() : '';
        if (!role) return backToSignIn('session_expired');
        if (allowed.indexOf(role) < 0) {
          res.status(403);
          res.set('Cache-Control', 'private, no-store');
          res.vary('Cookie');
          res.type('html');
          return res.send(wrongWorkspaceHtml(role, allowed));
        }
        /* The document is for this reader only. express.static sets `public, max-age=0` when it
           serves the file, which would hand an admin's copy to a shared cache, so the header is
           held to the gated answer even after the static handler writes its own. */
        res.set('Cache-Control', 'private, no-store');
        res.vary('Cookie');
        const setHeader = res.setHeader.bind(res);
        res.setHeader = (name, value) => {
          if (String(name).toLowerCase() === 'cache-control') return setHeader(name, 'private, no-store');
          return setHeader(name, value);
        };
        return next();
      })
      .catch((err) => {
        /* A database that did not answer is not a bug in this request: it is the one failure a
           document can explain better than a stack trace, so it is answered here, as a page. Any
           other error keeps the server's own handler. */
        if (!isUnreachable(err)) return next(err);
        res.status(503);
        res.set('Retry-After', '5');
        res.set('Cache-Control', 'no-store');
        res.vary('Cookie');
        res.type('html');
        return res.send(degradedHtml(store));
      });
  };
}

module.exports = { createPageGate, gatedPathFor, GATED, wrongWorkspaceHtml, degradedHtml };
