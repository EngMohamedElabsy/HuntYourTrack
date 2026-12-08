import { defineConfig } from '@playwright/test';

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
      },
    },
  ],
  projects: [
    { name: 'mobile',  use: { viewport: { width: 375,  height: 812 } } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
