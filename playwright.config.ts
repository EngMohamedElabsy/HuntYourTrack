import path from 'node:path';
import { defineConfig } from '@playwright/test';
import os from 'node:os';
import fs from 'node:fs';

/* The browser the gate runs is part of the surface under test, not a detail behind it.
 *
 * Both Playwright packages are pinned to an exact version on purpose. @playwright/test
 * 1.65.2 bundles Chromium 159, and that build crashes the renderer while it paints the
 * sign-in card inside the overlay frame at phone width: tests/auth-overlay-redirect.spec.ts
 * died at the overlay assertion with "Target crashed" on the mobile project and nothing in
 * the site was at fault. Measured on 85a8f98a, one variable at a time, on a quiet machine:
 *
 *   Chromium 159 (1.65.2), 375x812, overlay opened from pages/provider.html: 6 of 6 crashed
 *   Chromium 159, 1440x900:                                                    0 of 6
 *   Google Chrome 157, same page, same click, 375x812:                          0 of 8
 *   auth.html opened directly at 375x812 (not framed):                          0 of 6
 *   the overlay framing a trivial page instead of the card:                     0 of 6
 *
 * The renderer died by SIGTRAP with no CHECK line printed, and total browser memory was
 * 480 MB of 2 GB, so it was neither an out-of-memory kill nor a JS exception. No single
 * product file was the trigger: removing the ocean canvas, auth.js, the boot loader,
 * auth.css, or every filter and blend mode in the frame left the crash in place.
 *
 * So when you bump either Playwright package, run this spec on the mobile project first.
 * A mobile-width renderer crash after a bump is the bump, not the product, and the way to
 * tell the two apart is to run the same click in a browser that is not the bundled one.
 * 1.64.1 bundles Chromium 156, which is clean here.
 */

// The port is the suite's own and it is never reused. With reuseExistingServer
// the suite silently attached to whatever already answered on 8080 and ran every
// spec against a 404 page: 14 tests "passed" by measuring an empty document and
// 8 failed for a reason that had nothing to do with the site.
const PORT = 4321;

// The real flow runs against the same Express app the site ships with, in lite
// mode (no database, no MySQL, no MongoDB). The static suite never calls it; the
// on-path spec opens the site from this origin with ?api=, which is how a page
// turns the API on (frontend/js/api-config.js).
const LITE_PORT = 4322;

// The lite server keeps everything a spec writes - an account, a save, a follow, an application, a
// posting - in one JSON file and reads it back on the next boot (backend/config/env.js,
// liteStateFile). That file is the suite's only shared state: one server answers every spec in a
// run, and the file survives the process, so a run that started on a machine which had already run
// the suite began with rows no spec in it had created. CI never showed it - each of its four shards
// is a fresh machine with no state file at all - so the same commit could answer differently here
// and in CI, and the local answer was a fact about the previous run.
//
// So the suite keeps a file of its own, named here, and tests/support/lite-server.js removes it
// before the server reads it: every run begins where a fresh CI runner begins. It is deliberately
// NOT .data/lite-state.json, because that file belongs to a lite demo somebody is running on this
// machine (README.md's `npm run start:lite`, scripts/local/demo-up.sh) and clearing it would take their
// demo seats, their seeded posting and their saves with it. Nothing outside this suite reads the
// file named here. tests/lite-state-reset.test.js holds all three of those properties.
/* Every run gets its own lite state file, so a run cannot inherit the last one. .data/lite-state.json
   belongs to a demo on this machine - README's no-database path and scripts/local/demo-up.sh both point a
   server at it - so the suite names a file of its own and hands that to its own server. */
const LITE_STATE_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-lite-')), 'lite-state.test.json');

/* INSTRUMENTATION, not a fix. tests/support/stamp-suite-start.ts prints the moment the suite starts
 * running tests; the server prints the moment it first answered health. Two clock readings in one
 * log, and any later failure is on one side of them or the other. */
export default defineConfig({
  globalSetup: './tests/support/stamp-suite-start.ts',
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  /* The full-stack lane refuses to pass without a served app to test (tests/roadmap-plan-full-stack.spec.ts),
     which is the point of it: a lane that quietly does nothing is the failure it was written to end. It
     runs under `npm run test:full` with HYT_APP_ORIGIN named; leaving it in the default projects would turn
     every default run red on a box with no app, which is noise, not a finding. */
  testIgnore: '**/roadmap-plan-full-stack.spec.ts',
  /* THIRTY SECONDS IS THE PLAYWRIGHT DEFAULT AND IT IS TOO TIGHT HERE. search-facets.spec.ts
   * measures about 34 seconds of work per project - it walks five facet lists, two tabs, a sort and
   * a reload - so it passed on a quiet runner and failed the moment four specs shared a machine: on
   * 2026-12-16 run 49777503898 answered `Test timeout of 30000ms exceeded` at
   * search-facets.spec.ts:77, with the facet checkbox "not found" because the test had two seconds
   * of clock left and the locator was the last thing it was doing. That is a test running out of
   * time, not a page doing something wrong, and the answer is not a smaller suite: it is enough
   * clock for the assertions the spec already makes. No assertion is relaxed, nothing is skipped,
   * and the expect timeout stays at its five-second default - a control that never appears still
   * fails in five seconds, by name. */
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command: `python3 -m http.server ${PORT} --directory frontend`,
      port: PORT,
      reuseExistingServer: false,
      timeout: 10000,
    },
    {
      // The wrapper, not the bare entry point: it clears LITE_STATE_FILE and then starts this same
      // server. The order inside it matters - the lite layer seeds and reads the state file while
      // it is being required - and the wrapper says why.
      command: `node tests/support/lite-server.js`,
      url: `http://127.0.0.1:${LITE_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60000,
      env: {
        DATABASE_MODE: 'lite',
        PORT: String(LITE_PORT),
        // lite mode creates no administrator unless the run asks for one, and the
        // specs sign in as the admin; this password is a test constant, not a
        // deployment default
        SEED_DEMO_ADMIN: 'true',
        LITE_ADMIN_PASSWORD: 'HuntYourTrack2026!',
        /* Every run gets its own lite state file, so a run cannot inherit the last one.
         *
         * The default is .data/lite-state.json in the checkout, and it survives: the applications,
         * saves and follows one spec writes are still there for the next run, which made this suite
         * order-dependent and cost two evenings. Measured on 2026-12-13: the seeded account had
         * accumulated 6 applications, the internships page's first wave of opportunities held the 5
         * demo rows it had already applied to, and tests/lite-on-path.spec.ts opened an application
         * the account already had. The server answered alreadyApplied, the page correctly said
         * nothing new was recorded, and the success title kept the markup it was rendered with - so
         * a copy assertion failed on a page that was right. A bisect over that looks random, because
         * each run added or did not add a row.
         *
         * A fresh file per run also means the seats, the catalogue and the applications start where
         * the seed puts them, which is what the specs assume. */
        LITE_STATE_FILE,
        /* THE RATE LIMITER IS OFF FOR THIS SUITE, AND THIS IS WHY.
         *
         * backend/middleware/api-rate-limit.js spends from a 120-a-minute bucket keyed by the
         * account, the session token, or - for a request that carries neither - the client address.
         * Every request in this suite comes from the loopback address, so every request that goes
         * out before a token is attached spends the same bucket as every other spec in the worker.
         * One write-heavy spec drains it and the next spec is refused: measured on 2026-12-25 at
         * --workers=1, achievement-plan-tick-live followed by pin-one-save-control, the profile save
         * answered "Not saved: Too many requests. Wait 1 second, then try again." and the spec that
         * passes alone in 28.8s failed in sequence. roadmap-project-files.spec.ts already carries a
         * fetchOnceMoreOn429 retry for the same ceiling, which is that workaround in one place.
         *
         * The limiter's behaviour is asserted in its own tests, each of which runs its own server:
         * tests/api-rate-limit.test.js, tests/rate-limit.test.js and tests/signin-limiter-spend.test.js.
         * Nothing in this browser suite asserts a 429 as behaviour.
         *
         * WHAT THIS SUITE THEREFORE NO LONGER CATCHES: a page that fires enough requests to trip
         * the ceiling in real use - the admin console was loading in 142 requests not long ago, and
         * that is inside this bucket's minute. Request-count regressions are guarded by the
         * page-weight work, not by this suite. A switch that turns a check off has to say what
         * covers the thing it stopped checking. */
        RATE_LIMIT_OFF: '1',
      },
    },
  ],
  projects: [
    { name: 'mobile',  use: { viewport: { width: 375,  height: 812 } } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
