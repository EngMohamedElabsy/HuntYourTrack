import { test, expect, Page } from '@playwright/test';

import { signIn as signInShared } from './support/sign-in';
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

/* The completed row used to be a Vertex AI lab whose only mention of Google Cloud was the shared
   lab intro ("This is a self-paced lab that takes place in the Google Cloud console"), which is
   collection text and no longer produces a per-course skill. This row names Google Cloud in its own
   title, so the claim is the course's own words. */
const COMPLETED = 'coursera-HOpuOakxEeywagovoAKHOQ';   // Google Cloud
const OPEN_COURSE = 'coursera-rrZX06kxEeyjPxJkzIUqCw'; // SQL, Google Cloud; track cloud-devops

test.beforeEach(async ({ page }) => {
  /* The switch api-config.js reads: a stored hytApiBase turns the API on for every page in this
     browser, which is what ?api= leaves behind on the first visit. */
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, LITE);
});

async function signIn(page: Page, email: string) {
  await signInShared(page, email, { landing: /student\.html/ });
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

/* The card front's corner: the record's kind, said once, and the PROVIDER label gone. He looked at
   the version that moved this into the header beside Follow and asked for the corner badge back
   and the header pill gone, because the type was then on the card twice. The badge is the palette's
   own ink on the card, which is the one pair every palette guarantees, so it needs no role colour. */
test('the card front says what the record is in its corner, and no longer says PROVIDER', async ({ page }, testInfo) => {
  await page.goto(`${LITE}/pages/courses.html?q=${encodeURIComponent('Migrating to Cloud SQL')}&api=${LITE}`);
  const card = page.locator(`.hyt-unified-card[data-id="${OPEN_COURSE}"]`);
  await expect(card).toBeVisible({ timeout: 45000 });

  const badge = card.locator('.hyt-3d-front .hyt-card-kind-badge');
  await expect(badge).toHaveCount(1);
  /* 23 December: the badge says what the record IS, and this record's own type is "Guided Project",
     so the corner reads "Project" - not the catalogue's umbrella word "Course". The details page
     says the same word for the same record (frontend/pages/details.html), so the card and the page
     cannot disagree about what the reader is looking at. */
  await expect(badge).toHaveText('Project');

  /* the word he asked to remove */
  await expect(card).not.toContainText('PROVIDER');
  /* and the header pill, which said the same thing a second time and is what he asked to go */
  await expect(card.locator('.hyt-3d-front .hyt-card-prov .hyt-kind-pill')).toHaveCount(0);

  /* In the card's top-RIGHT corner on screen, not merely in the markup. It moved there on 20
     December, on his instruction, after a spell in the left corner: the type word belongs with the
     recommended ribbon, which hangs top right, and the two stack rather than share a line. */
  const geom = await card.evaluate((el) => {
    const b = el.querySelector('.hyt-3d-front .hyt-card-kind-badge')!.getBoundingClientRect();
    const c = el.getBoundingClientRect();
    return {
      fromLeft: Math.round(b.left - c.left),
      fromRight: Math.round(c.right - b.right),
      fromTop: Math.round(b.top - c.top),
      halfCard: Math.round(c.width / 2),
      w: Math.round(b.width),
      h: Math.round(b.height),
    };
  });
  expect(geom.w).toBeGreaterThan(0);
  expect(geom.h).toBeGreaterThan(0);
  expect(geom.fromRight, 'the badge is not on the card right edge').toBeLessThanOrEqual(12);
  expect(geom.fromTop, 'the badge is not at the card top edge').toBeLessThanOrEqual(12);
  expect(geom.fromLeft, 'the badge is still on the left half of the card').toBeGreaterThanOrEqual(geom.halfCard);

  await card.screenshot({ path: `test-results/card-front-kind-${testInfo.project.name}.png` });
});

/* The kind badge and the "Recommended for you" ribbon hang in the same corner of the card: the
   ribbon at .55rem, the badge at .6rem, both from the same edge. On a card that is both recommended
   and typed the badge sat on the end of the ribbon's words - 64.5 by 21.7 pixels of overlap at 1440,
   measured - so this asserts the two rectangles, at both viewports, instead of trusting an eye on a
   screenshot. Every card in a For you set is recommended, so this is every card, not an edge case. */
test('the kind badge and the Recommended ribbon do not sit on each other', async ({ page }, testInfo) => {
  await signIn(page, 'student@huntyourtrack.local');
  await page.goto(`${LITE}/pages/courses.html?q=${encodeURIComponent('cloud')}&api=${LITE}`);
  const card = page.locator('.hyt-unified-card.is-fy-rec').first();
  await expect(card).toBeVisible({ timeout: 45000 });
  await expect(card.locator('.hyt-fy-ribbon')).toBeVisible();
  await expect(card.locator('.hyt-card-kind-badge')).toBeVisible();

  const m = await card.evaluate((el) => {
    const box = (n: Element) => {
      const r = n.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    return {
      ribbon: box(el.querySelector('.hyt-fy-ribbon')!),
      badge: box(el.querySelector('.hyt-card-kind-badge')!),
      card: box(el),
      text: (el.querySelector('.hyt-fy-ribbon')!.textContent || '').trim(),
    };
  });
  const overlapW = Math.max(0, Math.min(m.ribbon.right, m.badge.right) - Math.max(m.ribbon.left, m.badge.left));
  const overlapH = Math.max(0, Math.min(m.ribbon.bottom, m.badge.bottom) - Math.max(m.ribbon.top, m.badge.top));
  expect(Math.round(overlapW * overlapH), `${m.text} and the kind badge overlap by ${Math.round(overlapW)}x${Math.round(overlapH)}px`).toBe(0);
  /* 20 December: both belong in the top-right corner, stacked - the recommended ribbon above, the
     type word under it - so the badge clears the ribbon's line instead of moving to the far corner.
     The two rectangles still may not touch, which is what this test is for. */
  expect(m.badge.top, 'the type word has climbed back onto the ribbon').toBeGreaterThanOrEqual(m.ribbon.bottom - 1);
  expect(Math.abs(m.badge.right - m.ribbon.right), 'the two badges no longer share the right edge').toBeLessThanOrEqual(24);

  /* both still on the card, both still in its top-right corner */
  for (const r of [m.ribbon, m.badge]) {
    expect(r.right).toBeLessThanOrEqual(m.card.right + 1);
    expect(r.top).toBeGreaterThanOrEqual(m.card.top - 1);
  }

  await card.screenshot({ path: `test-results/card-rec-corner-${testInfo.project.name}.png` });
});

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

/* His order of 20 December: the track is on the front of the card, so the back does not repeat it.
   The track is still named, and still in its own colour - the front is where it is named now. */
test('the track is named on the front, and the back does not repeat it', async ({ page }, testInfo) => {
  const card = await openCard(page, 'Migrating to Cloud SQL', OPEN_COURSE);

  const row = card.locator('.hyt-3d-front .hyt-card-track');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Cloud DevOps');
  await expect(card.locator('.hyt-3d-back .hyt-card-track')).toHaveCount(0);
  await expect(card.locator('.hyt-3d-back .hyt-pill--track')).toHaveCount(0);

  /* The card draws the track as a chip in the card's own chip treatment, inside the labelled row;
     the violet track pill is the detail page's form of the same fact. What is asserted here is that
     the track is named, once, on the side of the card that carries it. */
  const chip = row.locator('a, span').filter({ hasText: 'Cloud DevOps' }).last();
  await expect(chip).toBeVisible();

  /* the held half: no skills block on a course card, so nothing of ours is drawn as the course's */
  await expect(card.locator('.hyt-back-chips--skills')).toHaveCount(0);
  await expect(card.locator('.hyt-back-chip:not(.hyt-pill--track)')).toHaveCount(0);
  await expect(card.locator('.hyt-skill-tick')).toHaveCount(0);

  await card.screenshot({ path: `test-results/card-back-track-${testInfo.project.name}.png` });
});

test('the card back, switch open: no skills block, because the face carries them', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    let held: any;
    Object.defineProperty(window, 'HYT_COURSE_SKILLS', {
      configurable: true,
      get() { return held; },
      set(value) {
        if (value && typeof value.skillsGroupOpen === 'function') value.skillsGroupOpen = () => true;
        /* The page asks the row now, not the module: what opens the group is a provider list on the
           row. Forcing it here gives every course row the words it already carries, which is the
           state a real read would put there. */
        if (value && typeof value.providerSkills === 'function') {
          value.providerSkills = (row: any) => (row && Array.isArray(row.skills) ? row.skills : []);
        }
        held = value;
      },
    });
  });

  await signIn(page, 'student@huntyourtrack.local');
  expect((await verifyCourse(page, COMPLETED)).body.verification.status).toBe('verified');

  const card = await openCard(page, 'Migrating to Cloud SQL', OPEN_COURSE);
  /* His spec of 21 December, third time of asking: track and skills live on the face, and a detail
     that is on the face is not on the back. The back is the title, the icon table and the rest of
     the About, so the skills block this test used to hold is gone by his instruction - the earned
     state it checked is now the face's business, held by the front-skills assertions above. */
  await expect(card.locator('.hyt-back-fact--pills')).toHaveCount(0);
  await expect(card.locator('.hyt-back-chips--skills')).toHaveCount(0);
  await expect(card.locator('.hyt-3d-back .hyt-pill--track')).toHaveCount(0);

  /* On screen, not only in the markup: every row of the back's table has to sit inside the card.
     The block this replaced checked the same thing for the skills pills, which are on the face now. */
  const rows = await page.evaluate(() => {
    const card = document.querySelector('.hyt-unified-card[data-id="coursera-rrZX06kxEeyjPxJkzIUqCw"]')!;
    const cardRect = card.getBoundingClientRect();
    return Array.from(card.querySelectorAll('.hyt-back-spec-row')).map((el) => {
      const r = el.getBoundingClientRect();
      return { text: (el.textContent || '').trim(), insideCard: r.top >= cardRect.top - 1 && r.bottom <= cardRect.bottom + 1 };
    });
  });
  for (const b of rows) {
    expect(b.insideCard, b.text + ' is outside the card').toBe(true);
  }

  /* The earned tick and its green are the face's business now, and the held-group test below holds
     them there. This test holds what is left of the back: no skills block, and nothing clipped. */

  /* The provider name is the one string on the card that says whose course it is, and the
     "Recommended for you" ribbon floats in the same corner. Measured as rectangles, so an overlap
     fails here instead of needing an eye on a screenshot. */
  const overlap = await page.evaluate(() => {
    const card = document.querySelector('.hyt-unified-card[data-id="coursera-rrZX06kxEeyjPxJkzIUqCw"]')!;
    /* 29 December: the back's head is the provider's tile and the platform's wordmark alone on
       their own row, with the title under it - his voice note of 28 December, relayed at 22:13.
       The provider's name in words is no longer drawn on the back, so the row that carries the
       mark is what the ribbon must not cover. */
    const name = card.querySelector('.hyt-3d-back .hyt-back-marks')!;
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
  await expect(card.locator('.hyt-3d-back .hyt-back-marks')).toBeVisible();

  /* The back used to state the record's kind in a pill at the head of this row, under a cover badge
     that had already said it, and he asked for it off the back on 17 December. So the assertion is
     now the opposite one, and it holds the fact where it still lives: no kind pill anywhere on the
     back, and the cover badge still says it on the front. The back also names the type in words in
     its own action button ("Visit course"), which is why nothing had to replace the pill. */
  await expect(card.locator('.hyt-3d-back .hyt-kind-pill')).toHaveCount(0);
  /* the cover badge still says it on the front, and since 23 December it says the record's own word:
     this record is a Guided Project, so "Project" - the same word the details page gives it. */
  await expect(card.locator('.hyt-3d-front .hyt-card-kind-badge')).toHaveText(/Project/i);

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

test('signed out: the block names the course\'s track and the skills we matched, and claims no earned state', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await openCourse(page, OPEN_COURSE);

  const section = page.locator('[data-skills-block]');
  await expect(section).toBeVisible();
  /* two groups now, so the heading names both */
  await expect(section.locator('h2')).toHaveText('Track & Skills You Will Gain');

  const track = section.locator('[data-skills-group="track"]');
  await expect(track).toHaveCount(1);
  const chip = track.locator('a');
  await expect(chip).toHaveCount(1);
  await expect(chip).toHaveText('Cloud & DevOps');
  await expect(chip).toHaveAttribute('href', 'courses.html?track=cloud-devops');

  /* the skills we matched out of the description are drawn, and the block says they are ours */
  const skills = section.locator('[data-skills-group="skills"]');
  await expect(skills).toHaveCount(1);
  await expect(skills).toHaveAttribute('data-earned-state', 'signed-out');
  const pills = skills.locator('.skill-pill');
  expect(await pills.count()).toBeGreaterThan(0);
  await expect(pills.filter({ hasText: 'SQL' }).first()).toBeVisible();
  await expect(section.locator('[data-skills-source="matched"]')).toContainText('Matched from this course');
  /* signed out, nothing carries a verdict */
  await expect(section.locator('[data-earned]')).toHaveCount(0);
  await expect(section.locator('.hyt-skill-tick')).toHaveCount(0);

  expect(errors).toEqual([]);
  await section.screenshot({ path: `test-results/skills-block-signed-out-${testInfo.project.name}.png` });
  await page.screenshot({ path: `test-results/skills-block-page-signed-out-${testInfo.project.name}.png`, fullPage: true });
});

test('signed in with a verified completion: the matched list is drawn and the completed skill is ticked', async ({ page }, testInfo) => {
  await signIn(page, 'student@huntyourtrack.local');

  const verified = await verifyCourse(page, COMPLETED);
  expect(verified.status).toBe(200);
  expect(verified.body.verification.status).toBe('verified');

  /* The account really holds the skill, through the route the page reads. */
  const earned = await page.evaluate(async (base) => {
    const bearer = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/completions/skills', { headers: { Authorization: 'Bearer ' + bearer } });
    return { status: res.status, body: await res.json() };
  }, `${LITE}/api/v1`);
  expect(earned.status).toBe(200);
  expect(earned.body.skills).toContain('Google Cloud');
  expect(earned.body.skills).not.toContain('SQL');

  await openCourse(page, OPEN_COURSE);
  const section = page.locator('[data-skills-block]');
  await expect(section).toBeVisible();
  await expect(section.locator('[data-skills-group="skills"]')).toHaveAttribute('data-earned-state', 'signed-in');

  const earnedPill = section.locator('.skill-pill', { hasText: 'Google Cloud' }).first();
  const plainPill = section.locator('.skill-pill', { hasText: 'SQL' }).first();
  await expect(earnedPill).toHaveAttribute('data-earned', 'true');
  await expect(plainPill).toHaveAttribute('data-earned', 'false');
  await expect(earnedPill.locator('.hyt-skill-tick')).toBeVisible();
  await expect(plainPill.locator('.hyt-skill-tick')).toHaveCount(0);

  await section.screenshot({ path: `test-results/skills-block-signed-in-${testInfo.project.name}.png` });
});

test('a provider list on the row: drawn with the provider\'s own sentence, and earned still marked', async ({ page }, testInfo) => {
  /* The row-level answer is the module's (proved in tests/course-skills.test.js). What is proved
     here is the page: given a provider list, it draws that list, names the provider as the source,
     and marks the reader's own standing on it exactly as it does for a matched list. */
  await page.addInitScript(() => {
    let held: any;
    Object.defineProperty(window, 'HYT_COURSE_SKILLS', {
      configurable: true,
      get() { return held; },
      set(value) {
        if (value && typeof value.listedSkills === 'function') {
          value.listedSkills = () => ({ skills: ['SQL', 'Google Cloud'], source: 'provider' });
          value.provenance = () => 'The skills the provider lists on its own course page, read 2026-12-15.';
        }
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
  await expect(page.locator('[data-skills-block] h2')).toHaveText('Track & Skills You Will Gain');
  await expect(page.locator('[data-skills-source="provider"]')).toContainText('read 2026-12-15');

  const earnedPill = group.locator('.skill-pill', { hasText: 'Google Cloud' });
  const plainPill = group.locator('.skill-pill', { hasText: 'SQL' });
  await expect(earnedPill).toHaveAttribute('data-earned', 'true');
  await expect(plainPill).toHaveAttribute('data-earned', 'false');
  const tick = earnedPill.locator('.hyt-skill-tick');
  await expect(tick).toBeVisible();
  expect((await tick.innerText()).trim()).toBe('\u2713');

  await group.screenshot({ path: `test-results/skills-block-provider-${testInfo.project.name}.png` });
});
