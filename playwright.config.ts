import { defineConfig } from '@playwright/test';

// The port is the suite's own and it is never reused. With reuseExistingServer
// the suite silently attached to whatever already answered on 8080 and ran every
// spec against a 404 page: 14 tests "passed" by measuring an empty document and
// 8 failed for a reason that had nothing to do with the site.
const PORT = 4321;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'on-first-retry',
  },
  webServer: {
    command: `python3 -m http.server ${PORT} --directory frontend`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 10000,
  },
  projects: [
    { name: 'mobile',  use: { viewport: { width: 375,  height: 812 } } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
