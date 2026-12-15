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

/* ── the card back ─────────────────────────────────────────────────────────────────────────────
   The same three pills, on the card. The card is turned over by adding the class the flip control
   adds, which is what a press does, so the face being measured is the one a reader sees. */

async function openCard(page: Page, query: string, id: string) {
  await page.goto(`${LITE}/pages/courses.html?q=${encodeURIComponent(query)}&api=${LITE}`);
  const card = page.locator(`.hyt-unified-card[data-id="${id}"]`);
  await expect(card).toBeVisible({ timeout: 45000 });
  await card.evaluate((el) => el.classList.add('is-flipped'));
  /* the turn is a transform, so the face is not where it will settle until it has finished */
  await page.waitForTimeout(700);
  return card;
}

test('the card back names the track, and holds the skills while the switch is closed', async ({ page }, testInfo) => {
  const card = await openCard(page, 'Migrating to Cloud SQL', OPEN_COURSE);

  const row = card.locator('.hyt-back-fact--pills');
  await expect(row).toBeVisible();
  const pill = row.locator('.hyt-pill--track');
  await expect(pill).toHaveCount(1);
  await expect(pill).toHaveText('Cloud & DevOps');

  /* the track's own colour, read off the page: the violet, so blue wins and red beats green */
  const rgb = channels(await pill.evaluate((el) => getComputedStyle(el).color));
  expect(rgb[2]).toBeGreaterThan(rgb[0]);
  expect(rgb[0]).toBeGreaterThan(rgb[1]);

  /* the held half: no skills block on a course card, so nothing of ours is drawn as the course's */
  await expect(card.locator('.hyt-back-chips--skills')).toHaveCount(0);
  await expect(card.locator('.hyt-back-chip:not(.hyt-pill--track)')).toHaveCount(0);
  await expect(card.locator('.hyt-skill-tick')).toHaveCount(0);

  await card.screenshot({ path: `test-results/card-back-track-${testInfo.project.name}.png` });
});

test('the card back, switch open: skills blue, the earned one green with a tick', async ({ page }, testInfo) => {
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

  const card = await openCard(page, 'Migrating to Cloud SQL', OPEN_COURSE);
  const block = card.locator('.hyt-back-fact--pills');
  await expect(block).toBeVisible();
  await expect(block).toHaveAttribute('data-earned-state', 'signed-in');

  const earned = block.locator('.hyt-back-chip', { hasText: 'Google Cloud' });
  const plain = block.locator('.hyt-back-chip', { hasText: 'SQL' });
  await expect(earned).toHaveAttribute('data-earned', 'true');
  await expect(plain).toHaveAttribute('data-earned', 'false');
  /* the track keeps its own colour in the same row */
  const trackPill = block.locator('.hyt-pill--track');
  await expect(trackPill).toHaveCount(1);

  /* On screen, not only in the markup: the facts box clips its overflow, and a pill row that sat at
     the bottom of it had a box and a class and was cut off. Every pill has to be inside the box that
     holds it and inside the card. */
  const boxes = await page.evaluate(() => {
    const card = document.querySelector('.hyt-unified-card[data-id="coursera-rrZX06kxEeyjPxJkzIUqCw"]')!;
    const facts = card.querySelector('.hyt-back-facts')!.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    return Array.from(card.querySelectorAll('.hyt-back-fact--pills .hyt-back-chip')).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        text: (el.textContent || '').trim(),
        insideFacts: r.top >= facts.top - 1 && r.bottom <= facts.bottom + 1,
        insideCard: r.top >= cardRect.top - 1 && r.bottom <= cardRect.bottom + 1,
      };
    });
  });
  expect(boxes.length).toBeGreaterThan(1);
  for (const b of boxes) {
    expect(b.insideFacts, b.text + ' is clipped by the facts box').toBe(true);
    expect(b.insideCard, b.text + ' is outside the card').toBe(true);
  }

  const tick = earned.locator('.hyt-skill-tick');
  await expect(tick).toBeVisible();
  const box = await tick.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(0);

  const earnedRgb = channels(await earned.evaluate((el) => getComputedStyle(el).color));
  const plainRgb = channels(await plain.evaluate((el) => getComputedStyle(el).color));
  expect(earnedRgb[1]).toBeGreaterThan(earnedRgb[0]);
  expect(earnedRgb[1]).toBeGreaterThan(earnedRgb[2]);
  expect(plainRgb[2]).toBeGreaterThan(plainRgb[0]);
  expect(plainRgb[2]).toBeGreaterThan(plainRgb[1]);

  /* The provider name is the one string on the card that says whose course it is, and the
     "Recommended for you" ribbon floats in the same corner. Measured as rectangles, so an overlap
     fails here instead of needing an eye on a screenshot. */
  const overlap = await page.evaluate(() => {
    const card = document.querySelector('.hyt-unified-card[data-id="coursera-rrZX06kxEeyjPxJkzIUqCw"]')!;
    const name = card.querySelector('.hyt-3d-back .hyt-card-org-name')!;
    const n = name.getBoundingClientRect();
    const cover = Array.from(card.querySelectorAll('.hyt-fy-ribbon')).filter((el) => {
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden';
    });
    return cover.map((el) => {
      const r = el.getBoundingClientRect();
      const w = Math.max(0, Math.min(n.right, r.right) - Math.max(n.left, r.left));
      const h = Math.max(0, Math.min(n.bottom, r.bottom) - Math.max(n.top, r.top));
      return { w: Math.round(w), h: Math.round(h), text: (el.textContent || '').trim() };
    });
  });
  for (const o of overlap) {
    expect(o.w * o.h, `${o.text} covers the provider name by ${o.w}x${o.h}px`).toBe(0);
  }
  await expect(card.locator('.hyt-3d-back .hyt-card-org-name')).toBeVisible();

  await card.screenshot({ path: `test-results/card-back-skills-${testInfo.project.name}.png` });
});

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
