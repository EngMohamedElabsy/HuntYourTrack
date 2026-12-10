import { test, expect } from '@playwright/test';

/* The static preview: every server-backed surface says what it needs, and no path
   mints a session, saves, applies or decides anything locally.
 *
 * The sentence is the one in frontend/js/api-required.js, written out here in full so
 * a change to the wording has to be a deliberate change in both places. */

const DOC = 'docs/run-locally.md';
const COMMAND = 'PORT=3000 npm start';
const HOW = 'and open the site from it at http://localhost:3000,'
  + ' or point this preview at a local API with ?api=http://localhost:3000.';

function message(what: string): string {
  return `${what} needs the API: this is the static preview, with no server behind it,`
    + ` so nothing was sent or saved. To use it, run the backend locally (${DOC}: ${COMMAND}) ${HOW}`;
}

/* The account surfaces used to be replaced by a whole-page card that said a server was
 * needed. That card was a dead gate: a reader could see nothing of what the product does.
 * They now render the rows that ship in frontend/data, and the contract is one quiet line
 * plus a disabled control with its reason in the page. */
const READ_ONLY_LINE = 'Read-only: shipped data, no server. Writes are off.';

const READ_ONLY = [
  { path: '/pages/student.html', surface: 'The student dashboard' },
  { path: '/pages/employer.html', surface: 'The employer workspace' },
  { path: '/pages/admin.html', surface: 'The admin console' },
];

test('no code path mints a session when the API is off', async ({ page }) => {
  await page.goto('/index.html');
  expect(await page.evaluate(() => (window as any).HYT_API_CONFIG.useServer)).toBe(false);

  const result = await page.evaluate(async () => {
    const out: Record<string, unknown> = {};
    const attempt = async (name: string, fn: () => Promise<unknown>) => {
      try {
        await fn();
        out[name] = 'resolved';
      } catch (e: any) {
        out[name] = (e && e.code) || ('status-' + (e && e.status));
      }
    };
    const api = (window as any).HYT_API;
    await attempt('login', () => api.login('student@huntyourtrack.local', 'HuntYourTrack2026!'));
    await attempt('register', () => api.register({
      name: 'Test Person', email: 'test.person@example.com', password: 'HuntYourTrack2026!', role: 'student',
    }));
    await attempt('me', () => api.me());
    await attempt('updateProfile', () => api.updateProfile({ name: 'Test Person' }));
    await attempt('provisionAdmin', () => api.provisionAdmin({
      name: 'Test Admin', email: 'test.admin@example.com', password: 'HuntYourTrack2026!',
    }));
    out.demoSession = typeof api.startDemoSession;
    out.token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    out.user = sessionStorage.getItem('hyt_mock_user') || localStorage.getItem('hyt_mock_user');
    const dump = (s: Storage) => Object.keys(s).map((k) => k + '=' + String(s.getItem(k)));
    out.storage = [...dump(localStorage), ...dump(sessionStorage)]
      .filter((row) => /simulated-token|"role"\s*:\s*"(student|employer|admin)"/i.test(row));
    return out;
  });

  for (const name of ['login', 'register', 'updateProfile', 'provisionAdmin']) {
    expect(result[name], `${name} must refuse with the API off`).toBe('api-required');
  }
  // No token is no session, and that is a 401 rather than a made-up user.
  expect(result.me, 'me must not resolve a user with the API off').toBe('status-401');
  expect(result.demoSession, 'the demo session launcher is gone').toBe('undefined');
  expect(result.token).toBeNull();
  expect(result.user).toBeNull();
  expect(result.storage, 'nothing in storage describes a session').toEqual([]);
});

test('no shipped script contains a fabricated session', async ({ page }) => {
  const scripts = [
    '/js/api.js', '/js/auth.js', '/js/api-required.js', '/js/guard.js', '/js/server-mode.js',
    '/js/catalog-store.js', '/js/components.js', '/js/jobs.js', '/js/hunter-canvas.js',
  ];
  for (const src of scripts) {
    const response = await page.request.get(src);
    expect(response.ok(), src).toBe(true);
    const body = await response.text();
    expect(body, src).not.toContain('simulated-token');
    expect(body, src).not.toContain('startDemoSession');
  }
});

for (const target of READ_ONLY) {
  test(`${target.path} renders the export and says it is read-only`, async ({ page }) => {
    await page.goto(target.path);

    // The page is the page: no gate, no empty shell.
    await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
    await expect(page.locator('.hyt-ws-section.active')).toBeVisible();

    // One line says what the reader is looking at.
    await expect(page.locator('#hyt-readonly-bar')).toHaveText(READ_ONLY_LINE);
    expect(await page.evaluate(() => (window as any).HYT_READ_ONLY)).toBe(true);

    // And nothing was stored to make the page look signed in.
    const stored = await page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token'));
    expect(stored).toBeNull();
  });
}

/* auth.html is not a gated surface any more: it renders the real card with no server behind it,
 * and the limitation arrives where the attempt happens, in the page's own status line. The old
 * contract was "explain that this cannot work and point at the real thing"; this one is "let the
 * person try, and answer them when they do". Both are honest; this one is better. */
test('the sign-in card is the page, and the limitation arrives when someone tries', async ({ page }) => {
  await page.goto('/pages/auth.html');

  const card = page.locator('#login-form');
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  expect(box && box.width > 0 && box.height > 0, 'the card has a box').toBe(true);
  await expect(page.locator('#hyt-api-gate')).toHaveCount(0);

  // The other tab is a real tab, not a decoration.
  await page.locator('#btn-signup').click();
  await expect(page.locator('#signup-form')).toBeVisible();
  await expect(page.locator('#signup-form input[type="password"]')).toBeVisible();
  await page.locator('#btn-login').click();

  // And the attempt is answered in the page, with the route out of the preview in the sentence.
  await page.locator('#login-email').fill('someone@example.com');
  await page.locator('#login-password').fill('Whatever123!');
  await page.locator('#login-submit-btn').click();
  const status = page.locator('#auth-status');
  await expect(status).toHaveText(message('Signing in'));
  await expect(status).toHaveClass(/error/);
  expect(await page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token'))).toBeNull();
});

test('a browsable page carries the notice and still works', async ({ page }) => {
  await page.goto('/pages/courses.html');

  const notice = page.locator('#hyt-api-notice');
  await expect(notice).toBeVisible();
  await expect(notice.locator('.hyt-api-notice-text')).toHaveText('Static preview - nothing is saved here.');
  await expect(notice.locator('.hyt-api-notice-details summary')).toHaveText('Details');
  await expect(notice.locator('.hyt-api-notice-full-text')).toHaveText(message('Saving a course'));
  await expect(notice.locator('.hyt-api-notice-details')).not.toHaveAttribute('open', '');
  const height = await notice.evaluate((el) => el.getBoundingClientRect().height);
  expect(height).toBeLessThanOrEqual(36);

  await notice.locator('summary').click();
  await expect(notice.locator('.hyt-api-notice-full-text')).toBeVisible();

  // The catalogue is still the catalogue.
  await expect(page.locator('#courses-results-grid .hyt-card-title').first()).toBeVisible();
  await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
});


test('the landing, courses, and jobs pages keep the notice to one compact line at desktop and mobile widths', async ({ page }) => {
  const pages = ['/index.html', '/pages/courses.html', '/pages/jobs.html'];
  for (const path of pages) {
    for (const width of [1440, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      if (path === '/index.html') await page.waitForTimeout(900);
      const notice = page.locator('#hyt-api-notice');
      await expect(notice).toBeVisible();
      if (path === '/index.html') await expect(page.locator('#hyt-boot-loader')).toHaveCount(0);
      if (path === '/index.html') await expect(page.getByRole('heading', { name: 'Stop collecting courses. Start building a track.' })).toBeVisible();
      else if (path === '/pages/courses.html') await expect(page.locator('#courses-results-grid .hyt-card-title').first()).toBeVisible();
      else await expect(page.locator('main h1').first()).toBeVisible();
      await expect(notice.locator('.hyt-api-notice-text')).toHaveText('Static preview - nothing is saved here.');
      const metrics = await notice.evaluate((el) => ({
        height: el.getBoundingClientRect().height,
        textHeight: el.querySelector('.hyt-api-notice-text')!.getBoundingClientRect().height,
        nextTop: el.nextElementSibling!.getBoundingClientRect().top,
      }));
      expect(metrics.height, `${path} at ${width}px`).toBeLessThanOrEqual(36);
      expect(metrics.textHeight, `${path} text at ${width}px`).toBeLessThanOrEqual(16);
      expect(metrics.nextTop, `${path} content starts directly below notice`).toBeLessThanOrEqual(metrics.height + 1);
      await page.screenshot({ path: `artifacts/static-preview-${path.split('/').pop()}-${width}.png`, fullPage: false });
      if (path === '/pages/courses.html' && width === 360) {
        await notice.locator('.hyt-api-notice-details').evaluate((el: HTMLDetailsElement) => { el.open = true; });
        await expect(notice.locator('.hyt-api-notice-full-text')).toBeVisible();
        await expect(notice.locator('.hyt-api-notice-full-text')).toBeInViewport();
        await page.screenshot({ path: 'artifacts/static-preview-details-open-360.png', fullPage: false });
      }
    }
  }
});

test('the notice is dismissible for the session and comes back next session', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await expect(page.locator('#hyt-api-notice')).toBeVisible();
  await page.locator('#hyt-api-notice .hyt-api-notice-close').click();
  await expect(page.locator('#hyt-api-notice')).toHaveCount(0);

  await page.goto('/pages/internships.html');
  await expect(page.locator('#hyt-api-notice')).toHaveCount(0);

  // A new session is a new visitor.
  await page.context().clearCookies();
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('/pages/internships.html');
  await expect(page.locator('#hyt-api-notice')).toBeVisible();
});

test('saving a course says what it needs and saves nothing', async ({ page }) => {
  await page.goto('/pages/courses.html');
  const save = page.locator('#courses-results-grid .hyt-fav-toggle').first();
  await expect(save).toBeVisible();
  await save.click();

  await expect(page.locator('#hyt-api-say')).toHaveText(message('Saving a course'));
  await expect(save).not.toHaveClass(/active/);
  const stored = await page.evaluate(() => {
    const keys = Object.keys(localStorage).filter((k) => /favou?rite|bookmark|hyt_saved/i.test(k));
    return keys.map((k) => k + '=' + String(localStorage.getItem(k)));
  });
  expect(stored).toEqual([]);
});

test('applying to an internship says what it needs and records nothing', async ({ page }) => {
  await page.goto('/pages/internships.html');
  await page.waitForFunction(() => !!(window as any).HYT_CATALOG && (window as any).HYT_CATALOG.getAllOpportunities().length > 0);

  const oppId = await page.evaluate(() => (window as any).HYT_CATALOG.getAllOpportunities()[0].id);
  await page.evaluate((id) => (window as any).openOpportunityApply(id), oppId);

  const off = page.locator('#apply-step-off');
  await expect(off).toBeVisible();
  await expect(off.locator('#apply-off-copy')).toHaveText(message('Applying to an opportunity'));
  await expect(page.locator('#apply-step-form')).toBeHidden();
  await expect(page.locator('#apply-step-success')).toBeHidden();

  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /application/i.test(k)));
  expect(stored).toEqual([]);
});

test('the account surfaces are the only thing that closes: browsing still works', async ({ page }) => {
  for (const path of ['/index.html', '/pages/courses.html', '/pages/internships.html', '/pages/jobs.html', '/pages/providers.html', '/pages/search.html']) {
    await page.goto(path);
    await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > (document.documentElement.clientWidth + 2)
    );
    expect(hasHorizontalOverflow, path).toBe(false);
  }
});
