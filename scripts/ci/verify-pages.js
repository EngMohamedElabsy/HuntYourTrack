#!/usr/bin/env node
/* Verify every page the site ships, in a real browser, against the files as they ship.
 *
 *   npm run verify:pages                 all pages and their in-page routes
 *   npm run verify:pages -- --list       print what would be visited and exit
 *   npm run verify:pages -- --page admin only pages whose path contains "admin"
 *   npm run verify:pages -- --report page-verify-report.json
 *   npm run verify:pages -- --viewport 390x844 --strict-external --no-routes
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
 *   - /api/ requests. This harness runs the static site with no server behind it, which
 *     is exactly how it ships to Pages and how the nginx image serves it. A page that
 *     only fails because the API is absent is reported as SKIP, not as a pass.
 *   - third-party images and requests. Provider logos are hotlinked from the providers'
 *     own hosts, so their availability is not ours to guarantee; they are counted and
 *     listed as external, and --strict-external makes them fail.
 *
 * The server is the repository's own scripts/serve-frontend.js, which answers 404 for a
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
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve-frontend.js')], {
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
      throw new Error(`scripts/serve-frontend.js exited (${child.exitCode}): ${stderr.join('')}`);
    }
    try {
      const res = await fetch(base + '/index.html');
      if (res.ok) return { base, stop: () => child.kill() };
    } catch (e) { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`scripts/serve-frontend.js did not answer on ${base} within 15s`);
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
   * the page, so that is a failure and the rest of the checks wait for it to go. */
  const overlayGone = await page.waitForFunction(() => {
    const el = document.getElementById('hyt-boot-loader');
    if (!el) return true;
    const style = window.getComputedStyle(el);
    return style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0;
  }, null, { timeout: BOOT_OVERLAY_TIMEOUT_MS }).then(() => true).catch(() => false);
  if (!overlayGone) result.failures.push('the boot overlay (#hyt-boot-loader) never cleared, so the page stays covered');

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

  /* In-page routes: same page load, hash switch, the way the dock moves a visitor. */
  for (const id of discoverRoutes(pagePath)) {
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

  if (result.failures.length) {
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

  lines.push(`HuntYourTrack page check · static site, no database`);
  lines.push(meta.servedBy
    ? `serving ${path.relative(ROOT, FRONTEND)}/ with scripts/serve-frontend.js at ${meta.base}`
    : `checking the server already running at ${meta.base}`);
  lines.push(`browser: ${meta.browser} · viewport ${meta.viewport.width}x${meta.viewport.height} · ${results.length} pages · ${meta.routeCount} in-page routes`);
  lines.push('');

  for (const r of results) {
    counts[r.status] += 1;
    const badge = r.status === 'pass' ? 'PASS' : r.status === 'skip' ? 'SKIP' : 'FAIL';
    const bits = [`${r.images.total} images`];
    if (r.images.brokenExternal) bits.push(`${r.images.brokenExternal} external broken`);
    if (r.routes.length) bits.push(`${r.routes.length} routes`);
    if (r.redirected) bits.push(`redirects to ${r.finalPath}`);
    lines.push(`${badge.padEnd(4)}  ${r.page.padEnd(26)} ${bits.join(' · ')}`);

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
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--list') opts.list = true;
    else if (a === '--json') opts.json = true;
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
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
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
        if (!opts.routes) result.routes = [];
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
  const printed = printReport(results, meta);

  if (opts.report) {
    const payload = {
      generatedAt: new Date().toISOString(),
      base,
      browser: how,
      viewport: opts.viewport,
      summary: { ...printed.counts, failures: printed.failureCount, routes: meta.routeCount },
      pages: results,
    };
    fs.writeFileSync(path.resolve(ROOT, opts.report), JSON.stringify(payload, null, 2));
  }

  if (opts.json) console.log(JSON.stringify({ summary: printed.counts, failures: printed.failureCount, pages: results }, null, 2));
  else console.log(printed.text);

  const failed = printed.counts.fail > 0 || (opts.strictExternal && results.some((r) => r.external.length));
  return failed ? 1 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error('page check could not run: ' + ((e && e.stack) || e));
    process.exit(2);
  });
