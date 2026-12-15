import { test, expect, Page } from '@playwright/test';

/* The course page's skills block, on the real page, in a browser.
 *
 * Two things are being proved, and they are different things:
 *
 *   1. THE SHIPPED BLOCK. The track the course belongs to is drawn as its own group and opens the
 *      catalogue filtered to it. The skills group is HELD: every skill word on a course row today
 *      is this project's keyword match over the title and description
 *      (scripts/ingestion/reverse-api-ingestion.js inferSkills, a fixed 26-word candidate list),
 *      not something the provider published, so the page draws no pill and no earned claim for it.
 *      That has to hold for a signed-in student too - the state a tick would lie in.
 *
 *   2. THE HELD PATH IS READY. With the switch forced open for the length of one check, the same
 *      page draws the skills group and marks it from the account's own verified completions: green
 *      with a tick for a skill a completed course teaches, the plain chip for one it does not. The
 *      colours and the tick are read off the rendered page (computed paint and a real box), not out
 *      of the markup.
 *
 * The pair of rows is chosen so one screen carries both states: OPEN_COURSE names "SQL" and
 * "Google Cloud"; COMPLETED teaches "Google Cloud" only. */

const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

const COMPLETED = 'coursera-l31la3mKEe-zFg7heHyXOQ';   // Generative AI, Google Cloud
const OPEN_COURSE = 'coursera-rrZX06kxEeyjPxJkzIUqCw'; // SQL, Google Cloud; track cloud-devops

test.beforeEach(async ({ page }) => {
  /* The switch api-config.js reads: a stored hytApiBase turns the API on for every page in this
     browser, which is what ?api= leaves behind on the first visit. */
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, LITE);
});

async function signIn(page: Page, email: string) {
  await page.goto(`${LITE}/pages/auth.html`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForURL(/student\.html/);
}

async function token(page: Page): Promise<string> {
  return page.evaluate(() => sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token') || '');
}

/* A completion the server decides on: the client sends the certificate address, and the verdict
   comes back from backend/lib/completion-verification.js. Nothing here can claim a pass. */
async function verifyCourse(page: Page, courseId: string) {
  const t = await token(page);
  return page.evaluate(async ({ base, id, token: bearer }) => {
    const res = await fetch(`${base}/courses/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + bearer },
      body: JSON.stringify({ verificationType: 'certificate_url', evidenceUrl: 'https://www.coursera.org/verify/ABC123xyz' }),
    });
    return { status: res.status, body: await res.json() };
  }, { base: `${LITE}/api/v1`, id: courseId, token: t });
}

async function openCourse(page: Page, id: string) {
  await page.goto(`${LITE}/pages/details.html?id=${encodeURIComponent(id)}&api=${LITE}`);
  await expect(page.locator('#details-root h1')).toBeVisible({ timeout: 45000 });
}

/* A computed colour -> its three channels, in 0-255.
 *
 * Two forms reach here and both are the browser's own answer: `rgb(14, 159, 110)` for a plain
 * colour, and `color(srgb 0.05 0.62 0.43)` when the paint came through color-mix(), which is how
 * every themed chip on this site is built. A colour is asserted by which channel wins, not by a
 * palette literal: the palette is a token and a theme may move it, but green is the channel that
 * makes a green. */
function channels(value: string): number[] {
  const text = String(value);
  const rgb = text.match(/rgba?\(([^)]+)\)/);
  if (rgb) return rgb[1].split(',').slice(0, 3).map((n) => Math.round(Number(n.trim())));
  const srgb = text.match(/color\(srgb\s+([^)]+)\)/);
  if (srgb) {
    return srgb[1].trim().split(/\s+/).slice(0, 3).map((n) => Math.round(Number(n) * 255));
  }
  throw new Error('not a colour: ' + text);
}

test('a job posting keeps the skills its board published', async ({ page }, testInfo) => {
  /* The hold is about course skills, which are our keyword match over the description. A posting's
     skills come from the board that published the role, so holding them would take away a fact to
     protect an inference. This is the guard for that line: the same block, a real posting, its own
     chips, and no earned state claimed on them. */
  const JOB = 'https://jobs.ashbyhq.com/algodriven/2b9e64ad-8860-478a-9394-94797bcec098';
  await page.goto(`${LITE}/pages/details.html?type=job&id=${encodeURIComponent(JOB)}&api=${LITE}`);
  await expect(page.locator('#details-root h1')).toBeVisible({ timeout: 45000 });

  const section = page.locator('[data-skills-block]');
  await expect(section).toBeVisible();
  await expect(section.locator('h2')).toHaveText('Skills This Role Asks For');
  const pills = section.locator('.skill-pill');
  expect(await pills.count()).toBeGreaterThan(0);
  await expect(pills.filter({ hasText: 'Python' }).first()).toBeVisible();
  /* the posting's chips carry no verdict about the reader */
  await expect(section.locator('[data-earned]')).toHaveCount(0);
  await expect(section.locator('.hyt-skill-tick')).toHaveCount(0);
  await section.screenshot({ path: `test-results/skills-block-job-${testInfo.project.name}.png` });
});

test('signed out: the block names the course\'s track and holds the skills', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await openCourse(page, OPEN_COURSE);

  const section = page.locator('[data-skills-block]');
  await expect(section).toBeVisible();
  /* one group, so the heading is its name - and it is the name of the thing that is in it */
  await expect(section.locator('h2')).toHaveText('Track');

  const group = section.locator('[data-skills-group="track"]');
  await expect(group).toHaveCount(1);
  const chip = group.locator('a');
  await expect(chip).toHaveCount(1);
  await expect(chip).toHaveText('Cloud & DevOps');
  await expect(chip).toHaveAttribute('href', 'courses.html?track=cloud-devops');

  /* the held half: nothing of ours is drawn as the course's skills, and nothing claims a state */
  await expect(section.locator('[data-skills-group="skills"]')).toHaveCount(0);
  await expect(section.locator('.skill-pill')).toHaveCount(0);
  await expect(section.locator('.hyt-skill-tick')).toHaveCount(0);
  await expect(section).not.toContainText('Skills You Will Gain');

  expect(errors).toEqual([]);
  await section.screenshot({ path: `test-results/skills-block-track-signed-out-${testInfo.project.name}.png` });
  await page.screenshot({ path: `test-results/skills-block-page-signed-out-${testInfo.project.name}.png`, fullPage: true });
});

test('signed in with a verified completion: the block still claims nothing about skills', async ({ page }, testInfo) => {
  await signIn(page, 'student@huntyourtrack.local');

  const verified = await verifyCourse(page, COMPLETED);
  expect(verified.status).toBe(200);
  expect(verified.body.verification.status).toBe('verified');

  /* The account now really holds the skill, through the route the page would read: this is the
     state in which a green tick would be available, and the state in which it must not appear. */
  const earned = await page.evaluate(async (base) => {
    const bearer = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/completions/skills', { headers: { Authorization: 'Bearer ' + bearer } });
    return { status: res.status, body: await res.json() };
  }, `${LITE}/api/v1`);
  expect(earned.status).toBe(200);
  expect(earned.body.skills).toContain('Google Cloud');
  expect(earned.body.skills).not.toContain('SQL');
  expect(earned.body.courses.map((c: any) => c.id)).toContain(COMPLETED);

  await openCourse(page, OPEN_COURSE);
  const section = page.locator('[data-skills-block]');
  await expect(section).toBeVisible();
  await expect(section.locator('h2')).toHaveText('Track');
  await expect(section.locator('.skill-pill')).toHaveCount(0);
  await expect(section.locator('[data-earned]')).toHaveCount(0);
  await expect(section.locator('.hyt-skill-tick')).toHaveCount(0);

  await section.screenshot({ path: `test-results/skills-block-track-signed-in-${testInfo.project.name}.png` });
});

test('the held group, opened for this check: earned is green with a tick, the rest stays plain', async ({ page }, testInfo) => {
  /* One word, at load: the same word the switch will say when the skills are a source's. The module
     assigns itself to the window while the page loads, so the assignment is what is intercepted. */
  await page.addInitScript(() => {
    let held: any;
    Object.defineProperty(window, 'HYT_COURSE_SKILLS', {
      configurable: true,
      get() { return held; },
      set(value) {
        if (value && typeof value.skillsGroupOpen === 'function') value.skillsGroupOpen = () => true;
        held = value;
      },
    });
  });

  await signIn(page, 'student@huntyourtrack.local');
  expect((await verifyCourse(page, COMPLETED)).body.verification.status).toBe('verified');

  await openCourse(page, OPEN_COURSE);

  const group = page.locator('[data-skills-group="skills"]');
  await expect(group).toBeVisible();
  await expect(group).toHaveAttribute('data-earned-state', 'signed-in');
  /* two groups, so both are named and the heading names both */
  await expect(page.locator('[data-skills-block] h2')).toHaveText('Track & Skills You Will Gain');

  const earnedPill = group.locator('.skill-pill', { hasText: 'Google Cloud' });
  const plainPill = group.locator('.skill-pill', { hasText: 'SQL' });

  await expect(earnedPill).toHaveAttribute('data-earned', 'true');
  await expect(plainPill).toHaveAttribute('data-earned', 'false');

  /* the tick is on the screen, with a box, not only in the markup */
  const tick = earnedPill.locator('.hyt-skill-tick');
  await expect(tick).toBeVisible();
  expect((await tick.innerText()).trim()).toBe('\u2713');
  const box = await tick.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);
  await expect(plainPill.locator('.hyt-skill-tick')).toHaveCount(0);

  /* the paint, read off the page: earned is the green (its green channel wins) and the plain chip
     is the blue (its blue channel wins). Asserted by channel, not by a palette literal. */
  const earnedRgb = channels(await earnedPill.evaluate((el) => getComputedStyle(el).color));
  const plainRgb = channels(await plainPill.evaluate((el) => getComputedStyle(el).color));
  expect(earnedRgb[1]).toBeGreaterThan(earnedRgb[0]);
  expect(earnedRgb[1]).toBeGreaterThan(earnedRgb[2]);
  expect(plainRgb[2]).toBeGreaterThan(plainRgb[0]);
  expect(plainRgb[2]).toBeGreaterThan(plainRgb[1]);
  expect(earnedRgb.join(',')).not.toBe(plainRgb.join(','));

  await group.screenshot({ path: `test-results/skills-block-earned-${testInfo.project.name}.png` });
  await page.locator('[data-skills-block]').screenshot({ path: `test-results/skills-block-open-${testInfo.project.name}.png` });
});
