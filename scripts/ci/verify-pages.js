#!/usr/bin/env node
/* Verify every page the site ships, in a real browser, against the files as they ship.
 *
 *   npm run verify:pages                 all pages and their in-page routes
 *   npm run verify:pages -- --list       print what would be visited and exit
 *   npm run verify:pages -- --page admin only pages whose path contains "admin"
 *   npm run verify:pages -- --report page-verify-report.json
 *   npm run verify:pages -- --viewport 390x844 --strict-external --no-routes
 *
 *   npm run verify:pages -- --live --base-url http://127.0.0.1:3000
 *   npm run verify:pages -- --live --preflight-only      is the stack up, and is it full mode
 *
 * Two modes, and the difference between them is what a green run is allowed to mean.
 *
 * STATIC is the default, and it is what the Pages deployment is checked with: the site is
 * served out of frontend/ by scripts/local/serve-frontend.js and nothing signs in. It proves the
 * files as they ship render, and it proves nothing at all about a signed-in page, which is
 * how a wrong-account sign-in form sat in the product through green runs.
 *
 * LIVE (--live) is a running stack on this machine. It refuses to start unless
 * /api/v1/health answers `ok` with MySQL and MongoDB both connected - a lite stack has no
 * MySQL, so its health is `degraded` and this mode will not measure it - and it refuses any
 * base URL that is not loopback. It then signs in as the administrator, the student and the
 * provider seat, opens each seat's own destination with that seat's own session, and asserts
 * the seat's own screen rather than the page shell. In this mode a same-origin /api/ failure,
 * a console error and a broken image are failures, not notes.
 *
 * Why it exists: every claim about this site used to be someone's word. This walks the
 * site the way a visitor does and fails on what a visitor would see go wrong.
 *
 * What it fails on, per page:
 *   - an <img> that is same-origin and loaded with naturalWidth 0 (a broken image)
 *   - a same-origin request that answers 4xx or 5xx (a script, stylesheet, font or data
 *     file that is not there)
 *   - a same-origin request that never completes for a reason other than a cancelled
 *     navigation
 *   - a console error, unless it is the browser reporting a failed /api/ request
 *   - an uncaught exception
 *   - a page that renders empty where the landmark should be: no <main>, <main> with
 *     less than MIN_MAIN_TEXT characters of visible text, or an empty <title>
 *   - an in-page section that opens blank: the hash routes are read off the markup
 *     (data-ws-section, the ids frontend/js/workspace-dock.js switches on) and each one
 *     must open a section with visible text in it
 *   - a boot overlay (#hyt-boot-loader) that never clears: the page would stay covered
 *
 * What it deliberately does not fail on, and says so in the output instead:
 *   - /api/ requests, in the static mode only. This harness runs the static site with no
 *     server behind it, which is exactly how it ships to Pages and how the nginx image
 *     serves it. A page that only fails because the API is absent is reported as SKIP, not
 *     as a pass. Under --live there is a server behind the run, so a same-origin /api/ 4xx
 *     or 5xx is a failure there.
 *   - third-party images and requests. Provider logos are hotlinked from the providers'
 *     own hosts, so their availability is not ours to guarantee; they are counted and
 *     listed as external, and --strict-external makes them fail.
 *
 * The server is the repository's own scripts/local/serve-frontend.js, which answers 404 for a
 * missing file the way nginx and Pages do. frontend/serve.js is deliberately not used:
 * it falls back to index.html for unknown paths, which would hide every broken link.
 *
 * No database is needed or touched. DATABASE_MODE is irrelevant here: nothing runs the API.
 */
'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const FRONTEND = path.join(ROOT, 'frontend');

// A page whose <main> carries less visible text than this is rendering empty: the
// smallest real page in the site (the reset form) is ~140 characters, an empty <main>
// after a script crash is 0.
const MIN_MAIN_TEXT = 40;
// A workspace section that opens with less visible text than this is blank: the smallest
// real section is a form or an empty state, and both carry a sentence.
const MIN_ROUTE_TEXT = 20;
const NAV_TIMEOUT_MS = 30000;
const NETWORK_QUIET_MS = 6000;
// frontend/js/boot-loader.js caps its own overlay at 8s and fades it out over 240ms; a
// page still covered after this long is a page a visitor cannot read.
const BOOT_OVERLAY_TIMEOUT_MS = 12000;
// Scroll steps used to trip loading="lazy" images below the fold, so a broken image is
// caught wherever it sits on the page and not only above the fold.
const SCROLL_STEPS = 12;
/* How far a walk may go before it gives up loudly. The height is snapshotted once, so a
 * page that appends rows as the reader scrolls cannot move the bound it is walked to -
 * that moving bound is what spent this afternoon walking a catalogue page forever and
 * leaving every run to be read as a runner problem. The cap is the other half: a walk
 * that runs past it throws with the page, the steps it took and both heights, because a
 * check that cannot finish is not a check and must not look like a slow machine. */
const SCROLL_MAX_STEPS = 60;

/* ------------------------------------------------------------------- live */

/* A live run signs in as three real seats and reads their pages, so it is for the stack on
 * this machine and never for a deployment: the addresses below are the only ones it will
 * talk to. */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const DEFAULT_LIVE_BASE = 'http://127.0.0.1:3000';
const HEALTH_TIMEOUT_MS = 5000;
const LOGIN_TIMEOUT_MS = 10000;

/* The two keys a page reads to know who is signed in: the token every fetch carries, and the
 * serialized account the header prints (frontend/js/api.js writes both, frontend/js/header-auth.js
 * reads both). Spelled here because a storage state is built by hand. */
const TOKEN_KEY = 'hyt_token';
const USER_KEY = 'hyt_session_user';
/* The page gate's cookie, spelled out rather than required from backend/lib/session-cookie.js:
 * that module pulls in backend/config/env, and a check of the front end has no business loading
 * the API's configuration to read one constant. tests/page-gate.test.js owns the backend side. */
const COOKIE_NAME = 'hyt_session';

/* One seat per role, and what that seat's own screen has to show. The section ids are read from
 * the pages' own markup (frontend/pages/admin.html, student.html), and the provider page has no
 * workspace sections, so its landmark is the provider's name once its own API call has filled it.
 * Each one is a destination only that seat can see: the console for the administrator, the For you
 * panel for the student, the provider's own record for the provider. */
const SEATS = [
  { name: 'admin', page: '/pages/admin.html', section: 'overview', what: 'the admin console' },
  { name: 'student', page: '/pages/student.html', section: 'for-you', what: 'the student dashboard' },
  { name: 'provider', page: '/pages/provider.html', selector: '#hyt-provider-name', what: 'the provider page' },
];

/** An expected refusal, phrased for the person who ran the command: no stack trace behind it. */
function refusal(message) {
  const err = new Error(message);
  err.refusal = true;
  return err;
}

function isLoopback(baseUrl) {
  try {
    const u = new URL(baseUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return LOOPBACK_HOSTS.has(u.hostname);
  } catch (e) {
    return false;
  }
}

function trimBase(baseUrl) {
  return String(baseUrl || '').replace(/\/+$/, '');
}

/* The refusal that makes --live worth anything: it will not sign in anywhere but this machine,
 * and it will not measure a stack whose health is not `ok` in full mode. A lite stack answers
 * `degraded`, because its MySQL is absent, so the two conditions are the same check written out.
 * Pure apart from the fetch, so a test can drive it against a fake server. */
async function preflightLive(baseUrl, fetchImpl = fetch) {
  if (!isLoopback(baseUrl)) {
    throw refusal(`--live refuses to run against ${baseUrl || '(no base URL)'}: it is not a loopback address. `
      + 'This mode signs in as three real seats and reads their pages, so it is for the stack on this machine '
      + '(127.0.0.1, localhost or ::1) and never for a deployment.');
  }
  const healthUrl = trimBase(baseUrl) + '/api/v1/health';
  let res;
  try {
    res = await fetchImpl(healthUrl, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
  } catch (e) {
    throw refusal(`--live could not reach ${healthUrl}: ${String((e && e.message) || e).split('\n')[0]}. `
      + 'Start the stack first: npm run start:full, or docker compose up -d --build.');
  }
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  if (!body) {
    throw refusal(`--live needs a JSON health report and ${healthUrl} answered ${res.status} with `
      + `${text.slice(0, 200) || 'nothing'}. That address is not this API.`);
  }
  const mysqlUp = !!(body.db && body.db.mysql && body.db.mysql.connected);
  const mongoUp = !!(body.db && body.db.mongodb && body.db.mongodb.connected);
  if (res.status !== 200 || body.status !== 'ok' || !mysqlUp || !mongoUp) {
    throw refusal('--live needs a full-mode stack: /api/v1/health has to answer 200 `ok` with MySQL and '
      + `MongoDB connected, and it answered ${res.status} ${body.status || '(no status)'}`
      + `${mysqlUp ? '' : ', MySQL down'}${mongoUp ? '' : ', MongoDB down'}`
      + `${body.problem ? `: ${body.problem}` : ''}. A lite stack reports degraded and cannot be measured this way.`);
  }
  return body;
}

/* The three seats, with the one password the seed gives them. The addresses come from
 * backend/seed/demo-accounts.js, which is the list the seed and the demo scripts read, so this
 * cannot drift from what a seeded stack actually holds; the password is the seed's own rule
 * (DEMO_PASSWORD, or TEST_ACCOUNT_PASSWORD, or the documented local constant). */
function seatPlan() {
  const { DEMO_ACCOUNTS, adminSeat } = require('../../backend/seed/demo-accounts');
  const { demoPasswordPlan } = require('../../backend/lib/seed-password');
  /* The seed's own rule for the password, called the way backend/seed/test-accounts.js calls it:
   * TEST_ACCOUNT_PASSWORD is the operator's word for it, DEMO_PASSWORD is accepted too because a
   * person who set one does not expect the other to be ignored. Required from the rule rather than
   * from test-accounts.js because that module loads bcryptjs, and a check of the front end should
   * not need a hashing library to know which password the seed used. */
  const TEST_PASSWORD = demoPasswordPlan({
    NODE_ENV: process.env.NODE_ENV,
    DEMO_PASSWORD: String(process.env.TEST_ACCOUNT_PASSWORD || process.env.DEMO_PASSWORD || ''),
  }).value;
  const admin = adminSeat();
  const byRole = (role) => DEMO_ACCOUNTS.find((account) => account.role === role);
  const seatFor = { admin, student: byRole('student'), provider: byRole('provider') };
  return SEATS.map((seat) => {
    const account = seatFor[seat.name];
    if (!account) {
      throw refusal(`--live has no ${seat.name} seat to sign in as: backend/seed/demo-accounts.js `
        + 'holds none, so there is nothing to measure. Seed the stack with npm run seed.');
    }
    return { ...seat, email: account.email, fullName: account.full_name, password: TEST_PASSWORD };
  });
}

/* Sign one seat in through the API the way the sign-in page does, and keep the two things the
 * pages read: the token, and the page gate's cookie. The cookie is what stops the gate sending
 * the browser back to auth.html on a navigation; the token is what makes every fetch carry the
 * session. Both are needed, and a run that sets only one measures the sign-in form. */
async function signIn(baseUrl, seat, fetchImpl = fetch) {
  const res = await fetchImpl(trimBase(baseUrl) + '/api/v1/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: seat.email, password: seat.password }),
    signal: AbortSignal.timeout(LOGIN_TIMEOUT_MS),
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  if (!res.ok || !body || !body.token) {
    const why = (body && (body.message || body.error)) || text.slice(0, 300) || 'no answer';
    throw refusal(`--live could not sign in as the ${seat.name} seat (${seat.email}): ${res.status} ${why}. `
      + 'The seats come from npm run seed (the demo seats) and npm run seed:test-accounts (the administrator), '
      + 'and the password from DEMO_PASSWORD or TEST_ACCOUNT_PASSWORD.');
  }
  const lines = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie') || ''];
  const cookieLine = lines.map((line) => line.match(new RegExp(`(?:^|[;,\\s])${COOKIE_NAME}=([^;]+)`))).find(Boolean);
  if (!cookieLine) {
    throw refusal(`--live signed in as the ${seat.name} seat, but the answer carried no ${COOKIE_NAME} cookie, `
      + 'so the page gate would send the browser straight back to the sign-in form.');
  }
  let value = cookieLine[1];
  try { value = decodeURIComponent(value); } catch (e) { /* keep the raw value */ }
  return { token: body.token, user: body.user || null, cookie: value };
}

/** The Playwright storage state that makes a context that seat's browser. Pure, so it can be tested. */
function sessionState(baseUrl, session) {
  const url = new URL(trimBase(baseUrl));
  const localStorage = [{ name: TOKEN_KEY, value: session.token }];
  if (session.user) localStorage.push({ name: USER_KEY, value: JSON.stringify(session.user) });
  return {
    cookies: [{ name: COOKIE_NAME, value: session.cookie, domain: url.hostname, path: '/', httpOnly: true, sameSite: 'Lax' }],
    origins: [{ origin: url.origin, localStorage }],
  };
}

/* ---------------------------------------------------------------- discovery */

function discoverPages(dir = FRONTEND, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) discoverPages(full, out);
    else if (/\.html$/i.test(entry.name)) {
      out.push('/' + path.relative(FRONTEND, full).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

/* In-page routes are the workspace sections: frontend/js/workspace-dock.js switches on
 * location.hash and the valid ids are the data-ws-section values, so the routes are read
 * off the markup instead of being listed here and going stale. __denied is the
 * permission-denied placeholder, not a destination. */
function discoverRoutes(pagePath) {
  const html = fs.readFileSync(path.join(FRONTEND, pagePath), 'utf8');
  const ids = [];
  const re = /data-ws-section="([A-Za-z0-9_-]+)"/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[1] === '__denied') continue;
    if (!ids.includes(m[1])) ids.push(m[1]);
  }
  return ids;
}

/* ------------------------------------------------------------------- server */

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'local', 'serve-frontend.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stderr = [];
  child.stderr.on('data', (d) => stderr.push(String(d)));
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`scripts/local/serve-frontend.js exited (${child.exitCode}): ${stderr.join('')}`);
    }
    try {
      const res = await fetch(base + '/index.html');
      if (res.ok) return { base, stop: () => child.kill() };
    } catch (e) { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`scripts/local/serve-frontend.js did not answer on ${base} within 15s`);
}

/* ------------------------------------------------------------------ browser */

async function launchBrowser() {
  const { chromium } = require('playwright');
  // Chrome refuses its own sandbox as root, which is how CI containers and some dev
  // boxes run; everywhere else the sandbox stays on.
  const args = typeof process.getuid === 'function' && process.getuid() === 0 ? ['--no-sandbox'] : [];
  const tried = [];
  const describe = (e) => String((e && e.message) || e).split('\n')[0];

  try {
    return { browser: await chromium.launch({ args }), how: 'playwright chromium' };
  } catch (e) {
    tried.push('playwright chromium: ' + describe(e));
  }

  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const executablePath of candidates) {
    if (!fs.existsSync(executablePath)) continue;
    try {
      return { browser: await chromium.launch({ executablePath, args }), how: executablePath };
    } catch (e) {
      tried.push(executablePath + ': ' + describe(e));
    }
  }

  try {
    return { browser: await chromium.launch({ channel: 'chrome', args }), how: 'channel chrome' };
  } catch (e) {
    tried.push('channel chrome: ' + describe(e));
  }

  throw new Error(
    'no usable browser. Tried:\n  ' + tried.join('\n  ') +
    '\nInstall one with: npx playwright install chromium'
  );
}

/* -------------------------------------------------------------- page check */

function normaliseUrl(raw) {
  try { return new URL(raw); } catch (e) { return null; }
}

async function scrollThrough(page, pagePath) {
  const walked = await page.evaluate(async ({ steps, maxSteps }) => {
    const height = document.body.scrollHeight;
    const step = Math.max(200, Math.ceil(height / steps));
    let taken = 0;
    for (let y = 0; y < height; y += step) {
      if (taken >= maxSteps) {
        return { reason: 'steps', taken, height, live: document.body.scrollHeight };
      }
      window.scrollTo(0, y);
      taken += 1;
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 60));
    return { reason: null, taken, height, live: document.body.scrollHeight };
  }, { steps: SCROLL_STEPS, maxSteps: SCROLL_MAX_STEPS });

  if (walked.reason) {
    throw new Error('the page kept growing while it was scrolled, so the walk stopped after '
      + walked.taken + ' step(s) on ' + pagePath + ': it was ' + walked.height + 'px tall when the walk began and '
      + walked.live + 'px when the cap was reached. A page that streams rows as the reader scrolls cannot be '
      + 'walked to a fixed end; bound the walk or bound the stream.');
  }
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(150);
  return walked;
}

async function checkPage(browser, base, pagePath, opts) {
  const result = {
    page: pagePath,
    seat: opts.seat ? opts.seat.name : null,
    status: 'pass',
    title: '',
    finalPath: pagePath,
    redirected: false,
    images: { total: 0, brokenLocal: 0, brokenExternal: 0 },
    failures: [],
    api: [],
    external: [],
    notes: [],
    routes: [],
  };

  const ctx = await browser.newContext({
    viewport: opts.viewport,
    reducedMotion: 'reduce',
    /* A live run hands the page the session signIn() minted for this seat: the page gate's
     * cookie and the token the front end reads out of localStorage. Nothing else about the
     * context changes, so a signed-in page is measured the way a signed-in visitor gets it. */
    ...(opts.storageState ? { storageState: opts.storageState } : {}),
  });
  const page = await ctx.newPage();
  let events = [];

  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = (m.location() && m.location().url) || '';
    events.push({ kind: 'console', text: m.text(), url: loc });
  });
  page.on('pageerror', (err) => {
    events.push({ kind: 'exception', text: String(err && err.message ? err.message : err), url: page.url() });
  });
  page.on('response', (res) => {
    if (res.status() >= 400) events.push({ kind: 'http', status: res.status(), url: res.url() });
  });
  page.on('requestfailed', (req) => {
    const failure = req.failure() || {};
    events.push({ kind: 'request', text: failure.errorText || 'failed', url: req.url() });
  });

  const sameSite = (url) => {
    const u = normaliseUrl(url);
    if (!u) return false;
    return u.origin === base;
  };
  const isApi = (url) => {
    const u = normaliseUrl(url);
    return !!u && u.pathname.startsWith('/api/');
  };

  /* Turns raw events into failures (ours to fix), api notes (the server this check does
   * not run), and external notes (other people's hosts). seenHttp holds the URLs that
   * already produced a 4xx/5xx so the requestfailed event the same broken request also
   * emits is not reported twice. failedResponses counts every 4xx/5xx, whoever answered,
   * because the browser's own "Failed to load resource" console line repeats one of
   * them and is never more informative than the response event already recorded. */
  const seenHttp = new Set();
  const state = { failedResponses: 0 };
  function classify(list, bucket) {
    for (const ev of list) {
      const local = sameSite(ev.url);
      if (ev.kind === 'http') {
        state.failedResponses += 1;
        if (isApi(ev.url)) { bucket.api.push(`${ev.status} ${pathOf(ev.url, base)}`); continue; }
        if (!local) { bucket.external.push(`http ${ev.status} ${ev.url}`); continue; }
        seenHttp.add(ev.url);
        bucket.failures.push(`HTTP ${ev.status} ${pathOf(ev.url, base)}`);
        continue;
      }
      if (ev.kind === 'request') {
        if (isApi(ev.url)) { bucket.api.push(`${ev.text} ${pathOf(ev.url, base)}`); continue; }
        if (!local) { bucket.external.push(`request failed ${ev.url} (${ev.text})`); continue; }
        if (seenHttp.has(ev.url)) continue;
        if (/ERR_ABORTED/.test(ev.text)) { bucket.notes.push(`request cancelled ${pathOf(ev.url, base)}`); continue; }
        bucket.failures.push(`request failed ${pathOf(ev.url, base)} (${ev.text})`);
        continue;
      }
      if (ev.kind === 'console') {
        if (isApi(ev.url)) { bucket.api.push(`console error from ${pathOf(ev.url, base)}`); continue; }
        if (ev.url && !local) { bucket.external.push(`console error from ${ev.url}: ${ev.text}`); continue; }
        if (/Failed to load resource/i.test(ev.text) && state.failedResponses > 0) continue;
        bucket.failures.push(`console error: ${ev.text}`);
        continue;
      }
      if (ev.kind === 'exception') {
        bucket.failures.push(`uncaught exception: ${ev.text}`);
      }
    }
  }

  /* THE VEIL'S DEPARTURE IS AN EVENT, NOT A QUESTION ASKED LATER.
   *
   * This used to ask the page, after the load had settled, whether #hyt-boot-loader was still
   * there, and the answer came back through a requestAnimationFrame poll. On a busy runner
   * the renderer had no frames to give: measured on 2026-12-29 on /pages/search.html with its
   * 90 card images in flight, the page produced 2 animation frames in 3 seconds, and the
   * rAF-polled predicate, an interval-polled one and a selector wait for detachment all ran
   * out while the veil had actually left the document 1.3s in. The report said "the boot
   * overlay never cleared" about a page that was not covered - the check was measuring how
   * quickly the machine could answer, not whether the veil went.
   *
   * So the page reports the veil leaving at the moment it happens, through a binding that
   * Playwright delivers on its own channel: the observer runs when the element leaves the
   * document, and the check hears it even if the renderer is busy afterwards. What is waited
   * for is the event, not the page's ability to answer a question later. A page that never
   * shows a veil reports that too, at DOMContentLoaded, so the wait ends either way. */
  let veilReported = () => {};
  const veilSettled = new Promise((resolve) => { veilReported = resolve; });
  await page.exposeBinding('__hytBootVeil', (_source, report) => veilReported(report || {}));
  await page.addInitScript(() => {
    const veil = () => document.getElementById('hyt-boot-loader');
    let seen = false;
    let told = false;
    const tell = (how) => {
      if (told) return;
      told = true;
      try { window.__hytBootVeil({ how, at: Math.round(performance.now()), shown: seen }); } catch (e) {}
    };
    const left = () => {
      if (veil()) { seen = true; return false; }
      return seen;
    };
    try {
      const watch = new MutationObserver(() => { if (left()) { watch.disconnect(); tell('left'); } });
      watch.observe(document, { childList: true, subtree: true });
    } catch (e) {}
    document.addEventListener('DOMContentLoaded', () => {
      if (left()) tell('left'); else if (!seen) tell('never-shown');
    }, { once: true });
    window.addEventListener('load', () => {
      if (left()) tell('left'); else if (!seen) tell('never-shown');
    }, { once: true });
  });

  let navError = null;
  try {
    await page.goto(base + pagePath, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS });
    await page.waitForLoadState('networkidle', { timeout: NETWORK_QUIET_MS }).catch(() => {});
    await page.waitForTimeout(200);
  } catch (e) {
    navError = String((e && e.message) || e).split('\n')[0];
  }

  if (navError) {
    result.status = 'fail';
    result.failures.push(`navigation failed: ${navError}`);
    classify(events, result);
    events = [];
    await ctx.close();
    return result;
  }

  result.finalPath = pathOf(page.url(), base);
  result.redirected = result.finalPath !== pagePath;

  /* The boot overlay covers the whole page until the document has loaded. It is meant to
   * hand off by itself; if it never does, the visitor is looking at a spinner instead of
   * the page, so that is a failure. The wait ends when the page reports the veil leaving
   * (see the binding above), not when the renderer gets round to answering a poll. */
  const veil = await Promise.race([
    veilSettled,
    new Promise((resolve) => { setTimeout(() => resolve(null), BOOT_OVERLAY_TIMEOUT_MS); }),
  ]);
  if (!veil) {
    /* No report arrived. That is not proof the veil is there - a renderer can be too busy to
       report - so the page is read once, and the failure says which of the two was seen. */
    const stillThere = await page.evaluate(() => !!document.getElementById('hyt-boot-loader')).catch(() => 'unknown');
    if (stillThere !== false) {
      result.failures.push('the boot overlay (#hyt-boot-loader) did not leave the page within '
        + Math.round(BOOT_OVERLAY_TIMEOUT_MS / 1000) + 's'
        + (stillThere === true ? ', and it is still in the document' : ' (the page could not answer)') +
        ', so the page stays covered');
    }
  }

  const walked = await scrollThrough(page, pagePath);
  /* Recorded, not failed: the catalogue pages stream their rows in as the reader scrolls,
   * which is the page working as intended. What matters is that the walk had a fixed end
   * and reached it - the note says how far the page moved under it. */
  if (walked.live > walked.height) {
    result.notes.push('the page grew from ' + walked.height + 'px to ' + walked.live
      + 'px while it was scrolled, so the walk covers the height it started at');
  }

  classify(events, result);
  events = [];

  /* Images. naturalWidth 0 on a finished load is a broken image. An image still in flight
   * (complete false) is not counted either way; the settle above gives it its chance. */
  const imageState = await page.evaluate(() => {
    const rows = [];
    for (const img of document.images) {
      const src = img.currentSrc || img.src || '';
      if (!src) continue;
      rows.push({ src, complete: img.complete, width: img.naturalWidth });
    }
    return rows;
  }).catch(() => []);
  result.images.total = imageState.length;
  for (const img of imageState) {
    if (!img.complete || img.width > 0) continue;
    if (sameSite(img.src)) {
      result.images.brokenLocal += 1;
      result.failures.push(`broken image ${pathOf(img.src, base)}`);
    } else {
      result.images.brokenExternal += 1;
      result.external.push(`broken image ${img.src}`);
    }
  }

  /* Landmark: the page has to actually render something. */
  const landmark = await page.evaluate(() => {
    const main = document.querySelector('main');
    return {
      hasMain: !!main,
      mainText: main ? (main.innerText || '').trim().length : -1,
      title: (document.title || '').trim(),
      bodyText: (document.body ? document.body.innerText : '').trim().length,
    };
  }).catch((e) => ({ hasMain: false, mainText: -1, title: '', bodyText: 0, error: String(e.message) }));
  result.title = landmark.title;
  if (landmark.error) result.failures.push(`could not read the page: ${landmark.error}`);
  else if (!landmark.hasMain) result.failures.push('no <main> landmark on the page');
  else if (landmark.mainText < MIN_MAIN_TEXT) {
    result.failures.push(`<main> renders empty (${landmark.mainText} chars of visible text, expected at least ${MIN_MAIN_TEXT})`);
  }
  if (!landmark.title) result.failures.push('empty document title');

  /* The seat's own screen, not the shell. Three things have to hold for a signed-in run: the
   * gate did not bounce the seat to the sign-in form, the destination only that seat can open
   * rendered something, and one named section of it opened with text in it. */
  if (opts.seat) {
    if (/\/auth\.html$/.test(result.finalPath)) {
      result.failures.push(`signed in as the ${opts.seat.name} seat, but the page gate sent it to ${result.finalPath}`);
    }
    /* Open the section first, the way the dock does, so what is measured is the section opening
     * for this seat and not whichever one the page happens to start on. */
    if (opts.seat.section) {
      await page.evaluate((id) => { window.location.hash = id; }, opts.seat.section).catch(() => {});
      await page.waitForTimeout(250);
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
    }
    const seatScreen = await page.evaluate(({ section, selector, fullName, email, localPart }) => {
      const target = section
        ? document.querySelector(`[data-ws-section="${section}"]`)
        : (selector ? document.querySelector(selector) : null);
      const text = document.body ? document.body.innerText : '';
      const style = target ? window.getComputedStyle(target) : null;
      const box = target ? target.getBoundingClientRect() : null;
      return {
        found: !!target,
        visible: !!target && style.display !== 'none' && style.visibility !== 'hidden' && box.height > 0,
        chars: target ? (target.innerText || '').trim().length : -1,
        names: [fullName, email, localPart].some((needle) => needle && text.includes(needle)),
      };
    }, {
      section: opts.seat.section || '',
      selector: opts.seat.selector || '',
      fullName: opts.seat.fullName || '',
      email: opts.seat.email || '',
      localPart: String(opts.seat.email || '').split('@')[0],
    }).catch((e) => ({ error: String(e.message) }));

    if (seatScreen.error) {
      result.failures.push(`could not read the ${opts.seat.what} as the ${opts.seat.name} seat: ${seatScreen.error}`);
    } else {
      const where = opts.seat.section ? `section #${opts.seat.section}` : opts.seat.selector;
      if (!seatScreen.found) result.failures.push(`the ${opts.seat.what} has no ${where}, so the seat's own screen never rendered`);
      else if (!seatScreen.visible) result.failures.push(`the ${opts.seat.what}: ${where} is on the page but not visible to the seat`);
      else if (seatScreen.chars < MIN_ROUTE_TEXT) {
        result.failures.push(`the ${opts.seat.what}: ${where} opened with ${seatScreen.chars} characters of text`);
      }
      if (!seatScreen.names) {
        result.failures.push(`the ${opts.seat.what} never names the account it is signed in as (${opts.seat.email}), so the shell rendered for nobody`);
      }
    }
  }

  /* In-page routes: same page load, hash switch, the way the dock moves a visitor. --no-routes
   * skips the walk here rather than throwing its result away afterwards: it used to run and be
   * discarded, so the flag saved no work and hid nothing. */
  for (const id of routesFor(opts, pagePath)) {
    const route = { route: `${pagePath}#${id}`, status: 'pass', failures: [], api: [], external: [], notes: [] };
    const before = events.length;
    await page.evaluate((sectionId) => { window.location.hash = sectionId; }, id).catch(() => {});
    await page.waitForTimeout(200);
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(150);

    const state = await page.evaluate((sectionId) => {
      const section = document.querySelector(`[data-ws-section="${sectionId}"]`);
      if (!section) return { found: false };
      const style = window.getComputedStyle(section);
      const box = section.getBoundingClientRect();
      return {
        found: true,
        active: section.classList.contains('active'),
        display: style.display,
        visible: style.display !== 'none' && style.visibility !== 'hidden' && box.height > 0,
        text: (section.innerText || '').trim().length,
      };
    }, id).catch((e) => ({ found: false, error: String(e.message) }));

    const routeEvents = events.slice(before);
    events = [];
    classify(routeEvents, route);
    if (!state.found) route.failures.push(`section #${id} is not in the page`);
    else if (state.display === 'none') route.failures.push(`section #${id} did not open: the hash left it display:none`);
    else if (state.text < MIN_ROUTE_TEXT) {
      route.failures.push(`section #${id} opened but renders empty (${state.text} chars of visible text)`);
    } else if (!state.active) route.notes.push(`section #${id} is visible but the dock did not mark it active`);
    if (route.failures.length) route.status = 'fail';
    result.routes.push(route);
  }

  await ctx.close();

  return verdict(result, opts);
}

/* What a run of measurements is allowed to mean.
 *
 * In the static mode a page that renders empty because nothing answers /api/ is a SKIP, not a
 * pass: this harness has no server behind it, and calling that green is the claim the file exists
 * to stop making. Under --live there is a server, so the same emptiness is a failure, and every
 * /api/ note the static mode would print is a failure too - which is the class of defect this
 * product actually had. Pure, so the rule can be tested without a browser. */
function verdict(result, opts = {}) {
  if (opts.live) {
    for (const note of result.api) result.failures.push(`API ${note}`);
    result.api = [];
    for (const route of result.routes) {
      for (const note of route.api) route.failures.push(`API ${note}`);
      route.api = [];
      if (route.failures.length) route.status = 'fail';
    }
    result.status = result.failures.length ? 'fail' : 'pass';
  } else if (result.failures.length) {
    const onlyLandmark = result.failures.every((f) => /<main>|no <main>|empty document title/.test(f));
    const apiNote = result.api.length > 0;
    result.status = onlyLandmark && apiNote ? 'skip' : 'fail';
    if (result.status === 'skip') {
      result.skipReason = 'renders empty because there is no API behind this check (static site, no database)';
    }
  }
  if (result.routes.some((r) => r.status === 'fail')) result.status = 'fail';
  return result;
}

/** The sections this run walks: none at all under --no-routes, and the page's own markup otherwise. */
function routesFor(opts, pagePath) {
  return opts.routes === false ? [] : discoverRoutes(pagePath);
}

function pathOf(url, base) {
  const u = normaliseUrl(url);
  if (!u) return url;
  return u.origin === base ? u.pathname + u.search : url;
}

/* ------------------------------------------------------------------- report */

function printReport(results, meta) {
  const lines = [];
  const counts = { pass: 0, fail: 0, skip: 0 };
  let failureCount = 0;

  lines.push(meta.live
    ? 'HuntYourTrack page check · live stack, signed in as the admin, student and provider seats'
    : 'HuntYourTrack page check · static site, no database');
  lines.push(meta.live
    ? `against ${meta.base} · health ok, MySQL and MongoDB connected · full mode`
    : (meta.servedBy
      ? `serving ${path.relative(ROOT, FRONTEND)}/ with scripts/local/serve-frontend.js at ${meta.base}`
      : `checking the server already running at ${meta.base}`));
  lines.push(`browser: ${meta.browser} · viewport ${meta.viewport.width}x${meta.viewport.height} · ${results.length} pages · ${meta.routeCount} in-page routes`);
  lines.push('');

  for (const r of results) {
    counts[r.status] += 1;
    const badge = r.status === 'pass' ? 'PASS' : r.status === 'skip' ? 'SKIP' : 'FAIL';
    const bits = [`${r.images.total} images`];
    if (r.images.brokenExternal) bits.push(`${r.images.brokenExternal} external broken`);
    if (r.routes.length) bits.push(`${r.routes.length} routes`);
    if (r.redirected) bits.push(`redirects to ${r.finalPath}`);
    lines.push(`${badge.padEnd(4)}  ${(r.seat ? `${r.page} as ${r.seat}` : r.page).padEnd(34)} ${bits.join(' · ')}`);

    for (const f of r.failures) { failureCount += 1; lines.push(`        ✗ ${f}`); }
    for (const route of r.routes) {
      if (route.status === 'fail') {
        for (const f of route.failures) { failureCount += 1; lines.push(`        ✗ ${route.route}: ${f}`); }
      }
    }
    if (r.status === 'skip' && r.skipReason) lines.push(`        · ${r.skipReason}`);
    if (r.api.length) {
      lines.push(`        · ${r.api.length} request(s) to /api/ answered nothing: this check runs without a server (first: ${r.api[0]})`);
    }
    for (const n of r.notes) lines.push(`        · ${n}`);
    if (r.external.length && meta.strictExternal) {
      for (const x of r.external) { failureCount += 1; lines.push(`        ✗ external: ${x}`); }
    } else if (r.external.length) {
      lines.push(`        · ${r.external.length} external problem(s), not ours to fix: ${r.external[0]}`);
    }
    for (const route of r.routes) {
      if (route.status === 'pass' && meta.showRoutes) lines.push(`        · ${route.route} ok`);
      if (route.api.length) lines.push(`        · ${route.route}: ${route.api.length} /api/ request(s) with no server behind them`);
      for (const n of route.notes) lines.push(`        · ${route.route}: ${n}`);
    }
  }

  lines.push('');
  lines.push(
    `Summary: ${counts.pass} passed, ${counts.fail} failed, ${counts.skip} skipped, ` +
    `${failureCount} failure(s), ${meta.routeCount} in-page routes`
  );
  if (counts.fail) lines.push('RESULT: FAIL');
  else lines.push('RESULT: PASS');
  return { text: lines.join('\n'), counts, failureCount };
}

function parseArgs(argv) {
  const opts = {
    list: false,
    json: false,
    report: '',
    filter: '',
    baseUrl: '',
    viewport: { width: 1440, height: 900 },
    strictExternal: false,
    showRoutes: false,
    routes: true,
    live: false,
    preflightOnly: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--list') opts.list = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--live') opts.live = true;
    else if (a === '--preflight-only') opts.preflightOnly = true;
    else if (a === '--strict-external') opts.strictExternal = true;
    else if (a === '--show-routes') opts.showRoutes = true;
    else if (a === '--no-routes') opts.routes = false;
    else if (a === '--report') opts.report = argv[++i] || '';
    else if (a === '--page') opts.filter = argv[++i] || '';
    else if (a === '--base-url') opts.baseUrl = argv[++i] || '';
    else if (a === '--viewport') {
      const [w, h] = String(argv[++i] || '').split('x').map(Number);
      if (w > 0 && h > 0) opts.viewport = { width: w, height: h };
    } else if (a === '--help' || a === '-h') {
      console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#![^\n]*\n\/\*/, ''));
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${a}`);
    }
  }
  if (opts.preflightOnly && !opts.live) throw new Error('--preflight-only is part of --live: pass both');
  if (opts.live && !opts.baseUrl) opts.baseUrl = DEFAULT_LIVE_BASE;
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  /* The live mode measures three signed-in destinations instead of walking every page as a
   * visitor: what a green run has to mean there is "the administrator's console, the student's
   * dashboard and the provider's page worked for the seat that owns them". */
  if (opts.live) return runLive(opts);

  let pages = discoverPages();
  if (opts.filter) pages = pages.filter((p) => p.includes(opts.filter));
  if (!pages.length) throw new Error(`no page matched ${JSON.stringify(opts.filter)}`);

  const routeCount = opts.routes
    ? pages.reduce((n, p) => n + discoverRoutes(p).length, 0)
    : 0;

  if (opts.list) {
    for (const p of pages) {
      const routes = opts.routes ? discoverRoutes(p) : [];
      console.log(p + (routes.length ? '  →  ' + routes.map((r) => '#' + r).join(' ') : ''));
    }
    console.log(`\n${pages.length} pages, ${routeCount} in-page routes`);
    return 0;
  }

  let server = null;
  let base = opts.baseUrl;
  if (!base) {
    server = await startServer();
    base = server.base;
  }

  const { browser, how } = await launchBrowser();
  const results = new Array(pages.length);
  /* Three pages at a time: each gets its own context, so no page can see another's
   * storage or console, and a full run stays inside a couple of minutes. */
  const concurrency = Math.max(1, Math.min(Number(process.env.PAGE_CHECK_CONCURRENCY || 3), pages.length));
  let cursor = 0;
  try {
    await Promise.all(Array.from({ length: concurrency }, async () => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        if (index >= pages.length) return;
        const result = await checkPage(browser, base, pages[index], opts);
        results[index] = result;
        process.stderr.write(`${result.status.toUpperCase().padEnd(4)} ${pages[index]}\n`);
      }
    }));
  } finally {
    await browser.close().catch(() => {});
    if (server) server.stop();
  }

  const meta = {
    base,
    servedBy: !opts.baseUrl,
    browser: how,
    viewport: opts.viewport,
    routeCount: results.reduce((n, r) => n + r.routes.length, 0),
    strictExternal: opts.strictExternal,
    showRoutes: opts.showRoutes,
  };
  return finish(opts, results, printReport(results, meta), base);
}

/* The report, the JSON, the file and the exit code, for both modes. */
function finish(opts, results, printed, base) {
  if (opts.report) {
    const payload = {
      generatedAt: new Date().toISOString(),
      base: base || '',
      live: !!opts.live,
      summary: { ...printed.counts, failures: printed.failureCount },
      pages: results,
    };
    fs.writeFileSync(path.resolve(ROOT, opts.report), JSON.stringify(payload, null, 2));
  }
  if (opts.json) console.log(JSON.stringify({ summary: printed.counts, failures: printed.failureCount, pages: results }, null, 2));
  else console.log(printed.text);
  const failed = printed.counts.fail > 0 || (opts.strictExternal && results.some((r) => r.external.length));
  return failed ? 1 : 0;
}

/* The live mode: one destination per seat, each opened with that seat's own session.
 *
 * The preflight runs first and is the whole safety of the mode - loopback only, and only a stack
 * whose health says `ok` in full mode - so a refusal happens before a browser is launched and
 * before any password is sent anywhere. --preflight-only stops there, which is the cheap question
 * "is my stack the one this check can measure". */
async function runLive(opts) {
  const base = trimBase(opts.baseUrl);
  if (opts.list) {
    for (const seat of seatPlan()) console.log(`${seat.page} as ${seat.name} (${seat.email})`);
    return 0;
  }
  const health = await preflightLive(base);
  const schemaNote = health.schema && health.schema.ok === false ? ', the schema is behind this build' : '';
  if (opts.preflightOnly) {
    console.log(`live stack at ${base}: health ok, MySQL and MongoDB connected${schemaNote}`);
    console.log('preflight only: no page opened, no seat signed in');
    return 0;
  }
  const seats = seatPlan().filter((seat) => !opts.filter
    || seat.name === opts.filter
    || seat.page.includes(opts.filter));
  if (!seats.length) throw new Error(`no seat matched ${JSON.stringify(opts.filter)}: the seats are ${seatPlan().map((s) => s.name).join(', ')}`);

  const { browser, how } = await launchBrowser();
  const results = [];
  try {
    for (const seat of seats) {
      const session = await signIn(base, seat);
      const storageState = sessionState(base, session);
      process.stderr.write(`SIGN ${seat.name} ${seat.email}\n`);
      const result = await checkPage(browser, base, seat.page, { ...opts, storageState, seat });
      results.push(result);
      process.stderr.write(`${result.status.toUpperCase().padEnd(4)} ${seat.page} as ${seat.name}\n`);
    }
  } finally {
    await browser.close().catch(() => {});
  }

  const meta = {
    base,
    servedBy: false,
    browser: how,
    viewport: opts.viewport,
    routeCount: results.reduce((n, r) => n + r.routes.length, 0),
    strictExternal: opts.strictExternal,
    showRoutes: opts.showRoutes,
    live: true,
  };
  return finish(opts, results, printReport(results, meta), base);
}

/* The guards and the pieces of the live mode are exported so a test can drive them without a
 * browser: the refusal, the seat plan, the sign-in, the storage state it becomes, and the rule
 * that decides what a run of measurements means. */
module.exports = {
  parseArgs,
  isLoopback,
  preflightLive,
  seatPlan,
  signIn,
  sessionState,
  verdict,
  discoverPages,
  discoverRoutes,
  routesFor,
  SEATS,
  TOKEN_KEY,
  USER_KEY,
  COOKIE_NAME,
};

if (require.main === module) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error('page check could not run: ' + (e && e.refusal ? e.message : ((e && e.stack) || e)));
      process.exit(2);
    });
}
