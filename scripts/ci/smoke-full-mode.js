'use strict';
/**
 * Full mode, end to end, as the three kinds of reader the site has.
 *
 * WHAT THIS IS FOR. Every other check in this repository stops short of the question a deployment
 * actually asks: a database built from nothing, a seed, a server booted in full mode, and the pages
 * a person opens. `npm test` runs with no database (tests/run-api-if-databases.js prints its skip
 * line), the Playwright suite serves the shipped files with no server behind them, and the Data
 * Path job proves the database and the API but never opens a page. So a clean clone could be green
 * with every page drawing an empty state over a 503, which is exactly what happened twice:
 *
 *   - a search page that said "72 catalogue results" over an empty body while every type count read
 *     0, because the database had not applied 055_accounts_full_name_ar.sql and each query failed
 *     on `u.full_name_ar`;
 *   - two migrations behind again (057_employer_posting_stopped, 058_account_media), same shape.
 *
 * Neither was a 500 on the page. The page was 200, its heading drew, and the body was empty, which
 * is why "returns 200" alone would not have caught either. So every check below asserts three
 * things and fails on any of them: the page is served (200, at the address asked for, not bounced
 * to sign-in), its main heading is on screen, and the thing the heading is over is there - cards in
 * the grid, rows in the list, a number that is not zero - with no schema sentence, driver refusal or
 * empty state in its place.
 *
 * WHAT IT DOES NOT DO. It does not write anything, sign anything up, or press a control that
 * changes a row. It reads the site the way a visitor, a student and an administrator do.
 *
 * Usage (the server has to be running in full mode):
 *   node scripts/ci/smoke-full-mode.js --base http://127.0.0.1:3001 [--report smoke-report.json]
 *
 * Accounts come from the environment, because they are the seed's: SMOKE_STUDENT_EMAIL /
 * SMOKE_STUDENT_PASSWORD default to the seeded demo student and DEMO_PASSWORD, and
 * SMOKE_ADMIN_EMAIL / SMOKE_ADMIN_PASSWORD default to ADMIN_EMAIL / ADMIN_PASSWORD.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const BASE = String(arg('base', process.env.SMOKE_BASE || 'http://127.0.0.1:3001')).replace(/\/$/, '');
const REPORT = arg('report', '');
const PAGE_TIMEOUT_MS = Number(arg('page-timeout', '25000'));

const STUDENT = {
  email: process.env.SMOKE_STUDENT_EMAIL || 'student@huntyourtrack.local',
  password: process.env.SMOKE_STUDENT_PASSWORD || process.env.DEMO_PASSWORD || 'HuntYourTrack2026!',
};
const ADMIN = {
  email: process.env.SMOKE_ADMIN_EMAIL || process.env.ADMIN_EMAIL || '',
  password: process.env.SMOKE_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || '',
};

/* The refusal sentences a broken schema produces, in the words the server uses. A page that draws
 * one of these is a page whose data layer is missing, however good its heading looks. */
const ERROR_TEXT = /schema is behind|Run: npm run migrate|Internal server error|is not reachable|Failed to fetch|Something went wrong|Unknown column|ER_BAD_FIELD_ERROR|ER_NO_SUCH_TABLE/i;

/* Every page below is a claim about the product, so each one names what a reader must see: the
 * heading, and the thing under it. `min` is a child count, not a pixel count - one card is enough
 * to prove the query answered, and zero is the failure this job exists for. */
function checks({ courseId, courseTitle, providerSlug, providerName }) {
  return [
    {
      name: 'home',
      role: 'visitor',
      path: '/',
      heading: /Stop collecting courses/,
      text: /Browse the catalog/,
    },
    {
      name: 'courses',
      role: 'visitor',
      path: '/pages/courses.html',
      heading: /Courses Across Every Discipline/,
      container: '#courses-results-grid',
      min: 1,
    },
    {
      name: 'internships',
      role: 'visitor',
      path: '/pages/internships.html',
      heading: /Global Internships Directory/,
      container: '#opp-results-grid',
      min: 1,
    },
    {
      name: 'jobs',
      role: 'visitor',
      path: '/pages/jobs.html',
      heading: /^Jobs$/,
      container: '#hyt-job-list',
      min: 1,
    },
    {
      name: 'providers',
      role: 'visitor',
      path: '/pages/providers.html',
      heading: /^Providers$/,
      container: '#hyt-prov-list',
      min: 1,
    },
    {
      name: 'provider page',
      role: 'visitor',
      path: `/pages/provider.html?id=${encodeURIComponent(providerSlug)}`,
      heading: new RegExp(escapeRe(providerName)),
      text: /All providers/,
    },
    {
      name: 'course details',
      role: 'visitor',
      path: `/pages/details.html?id=${encodeURIComponent(courseId)}`,
      heading: new RegExp(escapeRe(courseTitle.slice(0, 40))),
      /* No badge text is required here. The course details page carried a COURSE badge until
         28 December 20:51, when he asked for it to come off: "no COURSE badge on the details
         header - the breadcrumb says it, and a page that is only ever one kind of record does not
         need to announce which" (frontend/pages/details.html:1102). The walk kept asking for a
         word the page no longer prints, so it sat out its own 25s page timeout and failed a page
         that had already drawn. The heading is the check that this page is the record asked for;
         the badge was never the thing being verified. */
    },
    {
      name: 'search',
      role: 'visitor',
      path: '/pages/search.html?q=python',
      heading: /Results for/i,
      container: '#search-results-root',
      min: 1,
    },
    {
      name: 'roadmap',
      role: 'student',
      path: '/pages/roadmap.html',
      /* The page's own h1 is "My Roadmap" (frontend/pages/roadmap.html) and the dock calls the
         destination "My Roadmap"; this walk asked for "Roadmap" and reported the page as never drawing
         a heading it never had. Matched against the page, not the other way round. */
      heading: /^My Roadmap$/,
      text: /Choose a track|Add your first box|Roadmap canvas/,
    },
    {
      name: 'student dashboard',
      role: 'student',
      path: '/pages/student.html',
      heading: /Welcome back/i,
      hidden: ['#hyt-student-empty'],
      /* What the page opens on. The greeting is filled from the account the moment /auth/me answers,
         so a name in it is the proof that the session resolved and the page drew rather than sat in
         its skeleton. This check used to ask for /Applications/, which lives in the Saved section -
         a section this page does not open on - so it could only pass when the section happened to be
         the one showing, and when it was not it waited out the whole 25 s deadline and failed on a
         page that had drawn in under two seconds. The section is checked by walking to it below. */
      text: /Welcome back,\s*\S/,
    },
    {
      /* The same page, walked to the section the greeting does not show: the address names it and
         the workspace opens on it, which is how a reader gets there. Two checks because they are two
         claims - the page arrives, and the section is reachable - and one check could only make one
         of them while pretending to make both. */
      name: 'student saved and applications',
      role: 'student',
      path: '/pages/student.html#saved',
      heading: /^Saved$/,
      text: /Applications/,
    },
    {
      name: 'admin console',
      role: 'admin',
      path: '/pages/admin.html',
      // The console's own h1 is inside a tab panel that is hidden until that tab is chosen, so the
      // console is judged by what the overview draws: its region label and its two counts.
      text: /PLATFORM|Dashboard|Overview/,
      /* The Courses card names its own source, because the card shows a label and a figure and
         nothing else: "Courses in the database" when the server answered, "Courses in the export"
         when it did not. Either is the card this check is looking for. */
      also: [/Registered accounts/i, /Courses in the (database|export)/i],
      nonzero: /Courses in the (?:database|export)\s*([\d,]+)/,
    },
  ];
}

function escapeRe(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function apiJson(route) {
  const res = await fetch(`${BASE}${route}`);
  if (!res.ok) throw new Error(`GET ${route} answered ${res.status}`);
  return res.json();
}

/** One signed-in context, so the page gate's cookie and the page scripts' token both exist. */
async function contextFor(browser, role) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (role === 'visitor') return context;
  const who = role === 'student' ? STUDENT : ADMIN;
  if (!who.email || !who.password) throw new Error(`no ${role} account was supplied in the environment`);
  const res = await context.request.post(`${BASE}/api/v1/auth/login`, { data: { email: who.email, password: who.password } });
  const body = await res.json().catch(() => ({}));
  if (res.status() !== 200 || !body.token) {
    throw new Error(`sign-in as ${who.email} answered ${res.status()}: ${(body && (body.error || body.message)) || 'no token'}`);
  }
  if (String((body.user && body.user.role) || '').toLowerCase() !== role) {
    throw new Error(`${who.email} signed in as ${body.user && body.user.role}, not ${role}`);
  }
  /* The pages read the token from localStorage; the document gate reads the cookie the login
   * already put in this context. Both come from the same session, the way a browser has both. */
  await context.addInitScript((token) => {
    try { window.localStorage.setItem('hyt_token', token); } catch (e) { /* private mode */ }
  }, body.token);
  return context;
}

async function runCheck(browser, check) {
  const started = Date.now();
  const context = await contextFor(browser, check.role);
  const page = await context.newPage();
  const failures = [];
  const serverErrors = [];
  const consoleErrors = [];
  page.on('response', (response) => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url().replace(BASE, '')}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200));
  });

  let status = null;
  try {
    const response = await page.goto(BASE + check.path, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT_MS });
    status = response ? response.status() : null;
    if (status !== 200) failures.push(`answered ${status}`);

    /* A role page with no session is a 302 to the sign-in page, and the browser reports the sign-in
     * page's own 200. Landing somewhere other than where we asked is the failure. */
    const landed = new URL(page.url()).pathname;
    /* The address may name a section (#saved) or carry a query (?q=python); what landed has to be
     * the page, not the fragment, or a check that walks to a section would report itself as bounced. */
    if (landed !== check.path.split(/[?#]/)[0]) failures.push(`landed on ${landed}`);

    if (check.heading) {
      const heading = await waitForHeading(page, check.heading);
      if (!heading.ok) failures.push(`heading ${check.heading} never drew (${heading.seen || 'none visible'})`);
    }
    if (check.container) {
      const filled = await waitForChildren(page, check.container, check.min || 1);
      if (!filled.ok) failures.push(`${check.container} holds ${filled.count} rows, wanted ${check.min || 1}`);
    }
    if (check.text || check.also || check.nonzero) {
      /* The lists and the counts arrive after the heading does - a page draws its shell, then asks
       * the API - so the body is read on a deadline rather than once. Reading it once is how a
       * check passes on a slow runner and fails on a fast one for no reason that matters. */
      const body = await waitForBody(page, (text) => bodySatisfies(check, text));
      if (check.text && !check.text.test(body.text)) failures.push(`no ${check.text} in the page`);
      for (const also of check.also || []) {
        if (!also.test(body.text)) failures.push(`no ${also} in the page`);
      }
      if (check.nonzero) {
        const match = body.text.match(check.nonzero);
        const count = match ? Number(match[1].replace(/,/g, '')) : 0;
        if (!(count > 0)) failures.push(`${check.nonzero} read ${match ? match[1] : 'nothing'}`);
      }
      if (ERROR_TEXT.test(body.text)) failures.push(`the page drew a refusal: "${(body.text.match(ERROR_TEXT) || [''])[0]}"`);
    }
    for (const selector of check.hidden || []) {
      const visible = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      }, selector);
      if (visible) failures.push(`${selector} is showing its empty state`);
    }
  } catch (error) {
    failures.push(`the page threw: ${String(error.message || error).slice(0, 200)}`);
  }

  /* A 5xx under a page is the schema failure this job is for, whether or not the page drew anyway:
   * the search page above was 200 with a 503 behind every request it made. */
  for (const failure of serverErrors) failures.push(`server error under the page: ${failure}`);

  await context.close();
  return {
    name: check.name,
    role: check.role,
    path: check.path,
    status,
    seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
    failures,
    consoleErrors: consoleErrors.slice(0, 5),
  };
}

async function waitForHeading(page, pattern) {
  const deadline = Date.now() + PAGE_TIMEOUT_MS;
  let seen = '';
  while (Date.now() < deadline) {
    const headings = await page.evaluate(() => Array.from(document.querySelectorAll('h1, h2, .hyt-ws-title'))
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      })
      .map((el) => el.textContent.replace(/\s+/g, ' ').trim()));
    seen = headings.slice(0, 4).join(' | ');
    if (headings.some((text) => pattern.test(text))) return { ok: true };
    await page.waitForTimeout(400);
  }
  return { ok: false, seen };
}

function bodySatisfies(check, text) {
  if (check.text && !check.text.test(text)) return false;
  for (const also of check.also || []) if (!also.test(text)) return false;
  if (check.nonzero) {
    const match = text.match(check.nonzero);
    if (!match || !(Number(match[1].replace(/,/g, '')) > 0)) return false;
  }
  return true;
}

async function waitForBody(page, satisfied) {
  const deadline = Date.now() + PAGE_TIMEOUT_MS;
  let text = '';
  while (Date.now() < deadline) {
    text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')).catch(() => '');
    if (satisfied(text)) return { ok: true, text };
    await page.waitForTimeout(400);
  }
  return { ok: false, text };
}

async function waitForChildren(page, selector, min) {
  const deadline = Date.now() + PAGE_TIMEOUT_MS;
  let count = 0;
  while (Date.now() < deadline) {
    count = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el ? el.childElementCount : 0;
    }, selector).catch(() => 0);
    if (count >= min) return { ok: true, count };
    await page.waitForTimeout(400);
  }
  return { ok: false, count };
}

(async () => {
  const startedAt = Date.now();
  const courses = await apiJson('/api/v1/courses?limit=1');
  const course = (courses.courses || [])[0];
  if (!course) throw new Error('/api/v1/courses answered no rows; the seed did not land');
  const providers = await apiJson('/api/v1/providers?limit=60');
  /* A provider with courses is the page worth checking: it has a course list under the name. */
  const rows = providers.providers || [];
  const provider = rows.find((row) => row.has_courses && row.website) || rows.find((row) => row.has_courses) || rows[0];
  if (!provider) throw new Error('/api/v1/providers answered no rows; the seed did not land');

  const list = checks({
    courseId: course.id,
    courseTitle: course.title,
    providerSlug: provider.slug,
    providerName: provider.name,
  });

  console.log(`[smoke] ${BASE}`);
  console.log(`[smoke] course ${course.id} (${course.title.slice(0, 50)}) · provider ${provider.slug} (${provider.name})`);

  const browser = await chromium.launch();
  const results = [];
  for (const check of list) {
    const result = await runCheck(browser, check);
    results.push(result);
    const verdict = result.failures.length ? 'FAIL' : 'ok  ';
    console.log(`${verdict} ${result.name.padEnd(18)} ${result.role.padEnd(8)} ${String(result.status).padEnd(4)} ${result.seconds}s  ${result.path}`);
    for (const failure of result.failures) console.log(`       - ${failure}`);
    if (result.consoleErrors.length) console.log(`       console: ${result.consoleErrors.join(' | ')}`);
  }
  await browser.close();

  const failed = results.filter((result) => result.failures.length);
  const seconds = Number(((Date.now() - startedAt) / 1000).toFixed(1));
  console.log(`[smoke] ${results.length - failed.length}/${results.length} pages passed in ${seconds}s`);

  const report = { base: BASE, seconds, passed: results.length - failed.length, total: results.length, results };
  if (REPORT) fs.writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`);

  if (failed.length) {
    console.error('');
    console.error(`[smoke] ${failed.length} page(s) failed:`);
    for (const result of failed) console.error(`  ${result.name} (${result.path}): ${result.failures.join('; ')}`);
    process.exit(1);
  }
})().catch((error) => {
  console.error('[smoke] could not run:', error && error.message ? error.message : error);
  process.exit(1);
});
