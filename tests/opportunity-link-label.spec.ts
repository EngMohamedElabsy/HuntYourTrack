import { test, expect } from '@playwright/test';

/* An opportunity card's button has to say where the click goes. The rule lives in
   js/opportunity-label.js and is three-way: a site root says "Visit their site", an authentication
   or enrolment gate says "Log in to view", a URL carrying an application token says "Apply on the
   employer's site", and everything else says "Program". This spec used to pin the older two-way
   version, where any URL with a path kept the action, which labelled MLH's /seasons/2026/events
   page "Apply Now" on a page that describes an event rather than taking an application.

   The rule is easy for a later refactor to drop, so it is pinned in all three directions below.
   The cards no longer ask the rule at all, though: every card's one action now opens this site's
   details page (tests/card-first-press.spec.ts holds that), so the label on a card is chosen by
   what the card opens, not by where the record's own address points. What the rule still answers,
   and what these tests keep, is the label on the control that does leave the site - the details
   page's primary. The second test holds every internship card to the details route, and the third
   holds a course card to its own details page and to one Tab stop per face. */

const CARD_ACTION = '.opp-footer-actions a.btn-primary, .hyt-card-actions a.btn-primary';

/* Application state is per account and it outlives a page: the specs below sign in and apply, and
 * the lite server keeps those rows for the whole run. So the two tests that open a details page and
 * expect the in-app apply to still be there start from an account that has applied to nothing.
 *
 * The first attempt at this fix failed for that reason, and the failure is worth writing down: the
 * in-app apply really does disappear once a student has applied to that posting (that is the
 * product behaving correctly), so a run in which an earlier spec had already applied to
 * opp-microsoft-2027 left no node for this file to find. Isolation is the fix, not a dead node put
 * back for the test to click - an instrument that needs the product to lie is measuring the wrong
 * thing.
 *
 * A fresh address per run, because the state file survives between runs on a machine that has one:
 * a fixed address would collide with itself the second time the suite ran here.
 */
function freshStudentEmail(): string {
  return `apply-label-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
}

async function signUpFreshStudent(page: import('@playwright/test').Page): Promise<string> {
  const email = freshStudentEmail();
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}&redirect=student`);
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('Apply Label Student');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill(DEMO_PASSWORD);
  await page.locator('#signup-password-confirm').fill(DEMO_PASSWORD);
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  return email;
}

test('the label rule still says where a link goes, in all three directions', async ({ page }) => {
  await page.goto('/pages/internships.html');
  await expect(page.locator('.hyt-unified-card').first()).toBeAttached({ timeout: 20000 });

  const labels = await page.evaluate(() => {
    const rule = (window as any).HYT_OPP_LABEL;
    return {
      root: rule.labelFor({}, 'https://mlh.io/'),
      gate: rule.labelFor({}, 'https://maharatech.gov.eg/login/index.php'),
      apply: rule.labelFor({}, 'https://jobs.lever.co/soum/51677add-c96f-43fa-b3f7-cb2064cdb7e5'),
      program: rule.labelFor({}, 'https://www.nti.sci.eg/programs/summer-training/'),
      internal: rule.labelFor({}, 'details.html?type=internship&id=opp-ibm-2027'),
    };
  });

  expect(labels.root, "an organisation's front page is not an application").toBe('Visit their site →');
  expect(labels.gate, 'a wall is not a door').toBe('Log in to view →');
  expect(labels.apply, 'a real application route says where the application happens').toBe("Apply on the employer's site");
  expect(labels.program, 'a page that describes a programme keeps the neutral label').toBe('Program →');
  expect(labels.internal, 'our own details page is not somebody else’s application').toBe('View details →');
});

test('an internship card opens the details page, where the application starts', async ({ page }) => {
  await page.goto('/pages/internships.html');
  await expect(page.locator(CARD_ACTION).first()).toBeAttached({ timeout: 20000 });

  const rows = await page.$$eval('.hyt-unified-card', (cards) => {
    const store = (window as any).hytOpportunities;
    return cards.map((card) => {
      const id = card.getAttribute('data-id') || '';
      const front = card.querySelector('.hyt-3d-front');
      const action = front ? front.querySelector('.hyt-card-actions a.btn-primary') : null;
      return {
        id,
        href: action ? action.getAttribute('href') || '' : '',
        label: action ? (action.textContent || '').replace(/\s+/g, ' ').trim() : '',
        // tab stops that lead to the details page: the cover's anchor is deliberately out of the
        // tab order, so it is a pointer target and not a third stop for the same page
        detailsRoutes: front ? front.querySelectorAll('a[href*="details.html"]:not([tabindex="-1"])').length : -1,
        coverTarget: !!(front && front.querySelector('.hyt-card-media a.hyt-card-media-link[href*="details.html"]')),
        pill: !!(front && front.querySelector('.hyt-details-pill')),
        inStore: !!(store && typeof store.getById === 'function' && store.getById(id)),
      };
    });
  });

  expect(rows.length, 'the internships page renders cards').toBeGreaterThan(0);

  for (const row of rows) {
    // the details page offers the in-app apply exactly for a row the opportunities store holds
    expect(row.inStore, `${row.id} is in the opportunities store, so its details page offers the apply`).toBe(true);
    expect(row.href, `${row.id} sends its one action to the details page`)
      .toBe(`details.html?type=internship&id=${encodeURIComponent(row.id)}`);
    expect(row.label, `${row.id} names what the click does`).toBe('View details & apply');
    expect(row.pill, `${row.id} carries one route to the details page, not two`).toBe(false);
    // the title and the button are the two keyboard routes in; the cover is a third way for a
    // pointer, and it is out of the tab order so a keyboard user still meets the page twice
    expect(row.detailsRoutes, `${row.id} routes to the details page from the title and the button`).toBe(2);
    expect(row.coverTarget, `${row.id} lets a thumb tap its cover`).toBe(true);
  }
});

test('a course card opens its own page, and offers one Tab stop per face to it', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await expect(page.locator(CARD_ACTION).first()).toBeAttached({ timeout: 20000 });

  const rows = await page.$$eval('.hyt-unified-card', (cards) => cards.slice(0, 6).map((card) => {
    const front = card.querySelector('.hyt-3d-front');
    const back = card.querySelector('.hyt-3d-back');
    const action = front ? front.querySelector('.hyt-card-actions a.btn-primary') : null;
    const stops = (face: Element | null) => (face ? face.querySelectorAll('a[href*="details.html"]:not([tabindex="-1"])').length : -1);
    return {
      id: card.getAttribute('data-id') || '',
      label: action ? (action.textContent || '').replace(/\s+/g, ' ').trim() : '',
      href: action ? action.getAttribute('href') || '' : '',
      target: action ? action.getAttribute('target') : null,
      pill: !!(front && front.querySelector('.hyt-details-pill')),
      icon: !!(front && front.querySelector('.hyt-card-actions a.hyt-icon-sq-btn')),
      frontStops: stops(front),
      backStops: stops(back),
    };
  }));

  expect(rows.length, 'the courses page renders cards').toBeGreaterThan(0);
  for (const row of rows) {
    /* A course is enrolled from the provider, not applied to, so the label names a page rather
       than an application - and the page it names is this site's, since the card's press no longer
       leaves for the provider (tests/card-first-press.spec.ts holds that across every list). */
    expect(row.label, 'a course names a page, never an application').toBe('View details →');
    expect(row.href, 'a course card opens its own details page').toBe(`details.html?type=course&id=${encodeURIComponent(row.id)}`);
    expect(row.target, 'and not in a new tab').toBeNull();
    // one destination is one Tab stop: the title and the button carry it on each face, and the
    // icon and the pill that used to repeat it are gone
    expect(row.frontStops, 'the front face has two Tab stops for the details page').toBe(2);
    expect(row.backStops, 'the back face has two Tab stops for the details page').toBe(2);
    expect(row.pill, 'no third route to the details page').toBe(false);
    expect(row.icon, 'the icon that repeated the button is gone').toBe(false);
  }
});

/* The details page's action column had a control that looked like the way to apply and went
   nowhere: the seeded posting post-demo-data-analyst has no apply URL, and the page rendered
   `<a href="#">Apply on partner site →` because the label was chosen by record type and the href
   fell back to "#". Every check that clicked "the apply control" clicked that one and saw no
   change, which is how it stayed invisible. These two tests hold the rule that replaced it: a
   control is a real link or a real action, and never a link to nowhere. */
const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

test('no control on a details page is a link to nowhere', async ({ page }) => {
  await page.goto('/pages/details.html?type=course&id=course-eng-civil-01');
  await expect(page.locator('#details-primary-cta')).toBeAttached({ timeout: 20000 });

  const dead = await page.$$eval('aside a, aside button', (els) => els
    .map((el) => ({ text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), href: el.getAttribute('href') }))
    .filter((c) => c.href !== null && (c.href === '#' || c.href === '')));

  expect(dead, 'a control with an empty href is a promise the page cannot keep').toEqual([]);
});

test('a catalogue listing offers tracking, while the off-site control is a real link', async ({ page }) => {
  /* An account that has applied to nothing, so this posting still offers the apply it is here to
     measure. See signUpFreshStudent above for why the demo student cannot be used. */
  await signUpFreshStudent(page);

  await page.goto(`${LITE}/pages/details.html?type=internship&id=opp-microsoft-2027&api=${LITE}`);
  await expect(page.locator('#details-apply-in-app')).toBeAttached({ timeout: 20000 });

  const controls = await page.$$eval('aside a, aside button', (els) => els
    .map((el) => ({ id: el.id || null, text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), href: el.getAttribute('href') }))
    .filter((c) => /apply/i.test(c.text) || c.id === 'details-apply-in-app'));

  expect(controls.length, 'the posting has apply controls').toBeGreaterThan(0);
  for (const c of controls) {
    if (c.href !== null) {
      expect(c.href, `${c.text} must be a real address`).toMatch(/^https?:\/\//);
    }
  }
  await expect(page.locator('#details-apply-in-app')).toHaveText('Mark as applied');
  await expect(page.locator('#details-apply-tracking-note')).toContainText('HuntYourTrack sends nothing.');

  const before = await page.screenshot();
  await page.click('#details-apply-in-app');
  await expect(page.locator('#hyt-opp-apply-modal')).toBeVisible({ timeout: 5000 });
  await expect(page.locator('#confirm-apply-btn')).toHaveText('Mark as applied');
  expect(Buffer.compare(before, await page.screenshot()), 'the in-app apply changes the page').not.toBe(0);
});

test('signed out, the posting sends the visitor to sign in and brings them back', async ({ page }) => {
  // the form behind the in-app apply asks for a candidate and an email, and a visitor with no
  // session has neither: it read "Candidate: Not signed in" and still offered Confirm & Submit.
  // So the page offers sign-in instead, with this posting as the place to come back to.
  await page.goto(`${LITE}/pages/details.html?type=internship&id=opp-microsoft-2027&api=${LITE}`);
  await expect(page.locator('#details-apply-signin')).toBeAttached({ timeout: 20000 });

  /* Signed out, the offer is a sentence with the sign-in link inline rather than a second
     full-width button beside the apply button - two primary actions on one posting read as two
     ways to apply, and only one of them applied. What the old assertion was for still holds: the
     control must name what it does, and it must carry a real address back to this posting. So the
     anchor inside the sentence is what is measured, not the paragraph's own text. */
  const state = await page.evaluate(() => {
    const host = document.getElementById('details-apply-signin');
    const link = host ? host.querySelector('a[href]') as HTMLAnchorElement | null : null;
    return {
      inApp: !!document.getElementById('details-apply-in-app'),
      modal: !!document.getElementById('hyt-opp-apply-modal'),
      host: host ? host.tagName : '',
      href: link ? link.getAttribute('href') || '' : '',
      text: link ? (link.textContent || '').replace(/\s+/g, ' ').trim() : '',
    };
  });

  expect(state.inApp, 'no form behind a button a stranger cannot submit').toBe(false);
  expect(state.modal, 'and no dialog is built for them').toBe(false);
  expect(state.host, 'the sign-in offer is a sentence, not a second button').toBe('P');
  expect(state.text, 'the link names what it does').toBe('Sign in');

  const target = new URL(state.href, `${LITE}/pages/details.html`);
  expect(target.pathname, 'the control goes to the site sign-in page').toContain('/pages/auth.html');
  const redirect = target.searchParams.get('redirect') || '';
  expect(redirect, 'carrying this posting as the return path').toContain('details.html?type=internship&id=opp-microsoft-2027');

  // the sign-in page's own resolver is what decides whether that return path survives, so ask it
  await page.goto(state.href.startsWith('http') ? state.href : `${LITE}/pages/${state.href}`);
  await expect(page.locator('#login-form')).toBeVisible({ timeout: 20000 });
  const resolved = await page.evaluate(() => (window as any).getSafeRedirectTarget('student.html', 'student'));
  expect(resolved, 'signing in returns to the posting, not the dashboard').toContain('details.html?type=internship&id=opp-microsoft-2027');
});

test('a posting with no apply URL offers no off-site control at all', async ({ page }) => {
  /* Same isolation as above: this test also needs the in-app apply to be offered, and an account
     that has already applied to this posting would not be offered it. */
  await signUpFreshStudent(page);

  await page.goto(`${LITE}/pages/details.html?type=internship&id=post-demo-data-analyst&api=${LITE}`);
  await page.waitForTimeout(2000);
  const resolved = await page.evaluate(() => !/not in the catalog/i.test(document.title + ' ' + (document.querySelector('h1') || {}).textContent));
  // the seeded posting only exists where the database was seeded; the assertion runs there and
  // is skipped on a bare lite server, so CI stays honest instead of quietly passing
  test.skip(!resolved, 'the seeded demo posting is not in this database');

  const controls = await page.$$eval('aside a, aside button', (els) => els
    .map((el) => ({ id: el.id || null, text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), href: el.getAttribute('href'), cls: el.className }))
    .filter((c) => /apply/i.test(c.text) || c.id === 'details-apply-in-app'));

  expect(controls.length, 'a posting with no URL still offers the in-app apply').toBe(1);
  expect(controls[0].id, 'and it is the in-app one').toBe('details-apply-in-app');
  expect(controls[0].cls, 'in the primary slot the off-site control would have had').toContain('btn-primary');

  const before = await page.screenshot();
  await page.click('#details-apply-in-app');
  await expect(page.locator('#hyt-opp-apply-modal')).toBeVisible({ timeout: 5000 });
  expect(Buffer.compare(before, await page.screenshot()), 'the one apply control changes the page').not.toBe(0);
});
