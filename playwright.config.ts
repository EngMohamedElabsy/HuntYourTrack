import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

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

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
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
      command: `node backend/server.js`,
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
        LITE_STATE_FILE: path.join(os.tmpdir(), `hyt-playwright-lite-${process.pid}.json`),
      },
    },
  ],
  projects: [
    { name: 'mobile',  use: { viewport: { width: 375,  height: 812 } } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
