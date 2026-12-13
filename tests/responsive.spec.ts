import { test, expect, Page } from '@playwright/test';

// The portals live under /pages/ and they are account surfaces. A fabricated local
// session no longer opens them (nothing mints one any more), so the portal itself is
// measured against the lite server, signed in for real. The static host is measured
// where it is honest: the landing page, the door, and the gate the door shows.
const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

const staticPages = [
  { path: '/index.html' },
  { path: '/pages/auth.html' },
  { path: '/pages/admin.html' },
  { path: '/pages/student.html' },
];

/* The admin portal is measured with the administrator the lite server actually seeds. That seat is
 * youssef.kamal@example.com (LITE_ADMIN_EMAIL, else the default in backend/lite/routes.js);
 * admin@huntyourtrack.local has been a student seat since US236, and signing in as it produced no
 * token at all, so the failure read as a broken page rather than a wrong address. */
const LITE_ADMIN_EMAIL = 'youssef.kamal@example.com';

const portals = [
  { path: '/pages/admin.html', email: LITE_ADMIN_EMAIL },
  { path: '/pages/student.html', email: 'student@huntyourtrack.local' },
];

async function signIn(page: Page, email: string) {
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForFunction(
    () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
    null,
    { timeout: 15000 }
  );
}

/* What overflowed, named, when it did. "expected true to be false" tells the next reader
 * nothing: it cost a round trip to work out that a red on this spec could not have come from
 * the patch under test. This reports the page width against the viewport and the element that
 * reaches furthest right, so a failure points at the thing to look at. */
type OverflowReport = {
  overflowing: boolean;
  viewport: number;
  scrollWidth: number;
  widest: { selector: string; width: number; right: number };
};

async function overflowReport(page: Page): Promise<OverflowReport> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const viewport = doc.clientWidth;
    const scrollWidth = doc.scrollWidth;
    let widest = { selector: '', width: 0, right: 0 };
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width < 1) continue;
      const right = Math.round(r.right);
      if (right <= widest.right) continue;
      const id = el.id ? '#' + el.id : '';
      const cls = (el.className || '')
        .toString()
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((c) => '.' + c)
        .join('');
      widest = { selector: el.tagName.toLowerCase() + id + cls, width: Math.round(r.width), right };
    }
    return { overflowing: scrollWidth > viewport + 2, viewport, scrollWidth, widest };
  });
}

/* Why this wait exists, so nobody removes it later as an unnecessary delay.
 *
 * The guard clears hyt-auth-pending as soon as the page knows what it may show, which is
 * before admin.html has painted what it is made of: its eight KPI tiles and its chart panels
 * are inserted after its own data read. Measuring documentElement.scrollWidth at that instant
 * measures a page mid-layout, and the tiles and panels that will decide the width are not in
 * it yet. That is how this spec went red on branches that cannot touch admin.html - it loads
 * neither screens.css nor filter-rail.css - while main stayed green: the measurement was
 * correct and taken too early.
 *
 * So the portal is measured once it has settled, and settling is observed rather than slept
 * through: the eight cards present and laid out, the chart grid present with a panel in it,
 * and then two consecutive animation frames in which the page's scrollWidth did not change.
 * A sleep would be a guess about this machine; this is a fact about the page. If the settled
 * page really does overflow, the assertion below still fails, and it now says what overflowed.
 */
async function waitUntilSettled(page: Page, path: string) {
  if (path === '/pages/admin.html') {
    await page.waitForFunction(
      () => {
        const tiles = Array.from(document.querySelectorAll('#admin-kpis .hyt-kpi8-card'));
        if (tiles.length < 8) return false;
        if (tiles.some((t) => t.getBoundingClientRect().height < 1)) return false;
        /* The chart board is no longer on the overview: it has its own dock destination, so
           #admin-charts is not drawn here and waiting for it to have children would wait for
           something this page no longer does. The figures it draws come from the same pass as
           the KPI row, so the tiles being laid out is the evidence that the pass has landed. */
        return true;
      },
      null,
      { timeout: 20000 }
    );
  }
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = -1;
        let same = 0;
        const tick = () => {
          const width = document.documentElement.scrollWidth;
          same = width === last ? same + 1 : 0;
          last = width;
          if (same >= 2) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })
  );
}

async function expectNoOverflow(page: Page, where: string) {
  const report = await overflowReport(page);
  expect(
    report.overflowing,
    `horizontal overflow on ${where}: the page is ${report.scrollWidth}px wide against a ` +
      `${report.viewport}px viewport; the element reaching furthest right is ` +
      `${report.widest.selector || '(none found)'} at ${report.widest.width}px wide, ending at ` +
      `${report.widest.right}px`
  ).toBe(false);
}

for (const target of staticPages) {
  test(`no horizontal overflow on the static ${target.path}`, async ({ page }) => {
    await page.goto(target.path);
    // The guard reveals the page only after it has resolved what it can show.
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('hyt-auth-pending'),
      null,
      { timeout: 15000 }
    );
    await waitUntilSettled(page, target.path);
    await expectNoOverflow(page, `the static ${target.path}`);
  });
}

for (const target of portals) {
  test(`no horizontal overflow on the real ${target.path}`, async ({ page }) => {
    await signIn(page, target.email);
    await page.goto(`${LITE}${target.path}?api=${LITE}`);
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('hyt-auth-pending'),
      null,
      { timeout: 15000 }
    );

    // Still the portal, not a redirect to the door and not the gate.
    expect(new URL(page.url()).pathname).toBe(target.path);
    await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
    await waitUntilSettled(page, target.path);
    await expectNoOverflow(page, `the real ${target.path}`);
  });
}
