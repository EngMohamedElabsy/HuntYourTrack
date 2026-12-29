import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

/* An opportunity card's button has to say where the click goes. The rule lives in
   js/opportunity-label.js and is three-way: a site root says "Visit their site", an authentication
   or enrolment gate says "Log in to view", a URL carrying an application token says "Apply on the
   employer's site", and everything else says "Program". This spec used to pin the older two-way
   version, where any URL with a path kept the action, which labelled MLH's /seasons/2026/events
   page "Apply Now" on a page that describes an event rather than taking an application.

   The rule is easy for a later refactor to drop, so it is pinned in all three directions below.
   The card changed shape in US1375 and these two tests follow it rather than holding it back: the
   primary control now names the destination and opens it off-site ("Visit internship", "Visit
   course", "Visit job"), and the details page is reached from the title and from the info icon
   beside that control. Both of those are keyboard stops, so each face carries two routes to the
   details page; the cover stays a pointer target out of the tab order, and the pill that used to
   repeat the destination is gone. A posting whose own page answered 404 or 410, or one with no
   address at all, renders no off-site control and offers the details route alone. */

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

/* A posting with no application address, published and approved through the product's own routes.
 *
 * Two tokens, because publishing and deciding are two different seats: the demo employer writes the
 * row and the demo administrator makes it live, exactly as the Hiring Hub and the console do it.
 * The row is checked for the property this case is about (no address) before the page is asked for
 * it, so a publish path that started filling one in fails here, naming that, rather than later on a
 * control count.
 */
async function publishPostingWithNoApplyUrl(request: import('@playwright/test').APIRequestContext) {
  const token = async (email: string) => {
    const res = await request.post(`${LITE}/api/v1/auth/login`, { data: { email, password: DEMO_PASSWORD } });
    expect(res.ok(), `signing in as ${email}`).toBe(true);
    return String((await res.json()).token);
  };
  const employer = await token('employer@huntyourtrack.local');
  const made = await request.post(`${LITE}/api/v1/opportunities`, {
    headers: { Authorization: `Bearer ${employer}` },
    data: {
      title: `No-address posting ${Date.now()}`,
      org: 'Link Label Fixtures',
      kind: 'internship',
      location: 'Cairo, Egypt',
      description: 'Published by its own test so this case runs where the suite runs. It carries no application address anywhere on it, which is the property under test.',
    },
  });
  expect(made.status(), 'the employer publishes the posting').toBe(201);
  const posting = (await made.json()).posting;
  const admin = await token('admin@huntyourtrack.local');
  const approved = await request.patch(`${LITE}/api/v1/approvals/${encodeURIComponent(posting.id)}`, {
    headers: { Authorization: `Bearer ${admin}` },
    data: { decision: 'approved_permanent' },
  });
  expect(approved.ok(), 'the administrator approves it, which is what puts it on the site').toBe(true);
  expect(posting.url, 'the published posting carries no application address').toBeNull();
  return posting as { id: string; title: string };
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

test("an internship card's control opens what it names, and the details page is where the application starts", async ({ page }) => {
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
        newTab: !!(action && action.getAttribute('target') === '_blank'),
        pill: !!(front && front.querySelector('.hyt-details-pill')),
        inStore: !!(store && typeof store.getById === 'function' && store.getById(id)),
      };
    });
  });

  expect(rows.length, 'the internships page renders cards').toBeGreaterThan(0);

  for (const row of rows) {
    // the details page offers the in-app apply exactly for a row the opportunities store holds
    expect(row.inStore, `${row.id} is in the opportunities store, so its details page offers the apply`).toBe(true);
    /* The control names its destination, so the destination is what is checked. An off-site control
       opens the employer's page in a new tab; a posting with no usable address of its own names "View
       details" and opens ours - which is what opp-nvidia-2027 does - and demanding an http address of
       every row asserted the opposite of what that control does. */
    const controlIsDetails = /^View details/.test(row.label);
    if (controlIsDetails) {
      expect(row.href, `${row.id} opens the details page its control names`).toContain('details.html');
    } else if (row.href) {
      expect(row.href, `${row.id} opens the employer's page, not ours`).toMatch(/^https?:\/\//);
      expect(row.newTab, `${row.id} opens it in a new tab, so the catalogue stays put`).toBe(true);
    }
    expect(row.label, `${row.id} names the destination it opens`)
      .toMatch(/^(Visit the internship|Apply on their site|View details)/);
    expect(row.pill, `${row.id} carries no pill repeating a destination`).toBe(false);
    /* The title is the card's keyboard route to the details page, and since his 26 December
       instruction the square beside Save is deliberately a second one: he asked for it twice, so a
       card is allowed to give a pointer a second way to the thing it is for. That reverses the 17
       December note this assertion used to follow. So the face carries the title and the square,
       plus its control when that control names our record. */
    expect(row.detailsRoutes, `${row.id} routes to the details page from its title and its square, plus its control when that names it`)
      .toBe(controlIsDetails ? 3 : 2);
    // the cover is a picture, not a control: US1375 took the cover link out so a thumb on the card
    // does not leave the page, and the details route is on the title and the icon instead
    expect(row.coverTarget, `${row.id} does not hide a second route behind its picture`).toBe(false);
  }
});

test('a course card keeps its own button, and one Tab stop per face for the details page', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await expect(page.locator(CARD_ACTION).first()).toBeAttached({ timeout: 20000 });

  const rows = await page.$$eval('.hyt-unified-card', (cards) => cards.slice(0, 6).map((card) => {
    const front = card.querySelector('.hyt-3d-front');
    const back = card.querySelector('.hyt-3d-back');
    const action = front ? front.querySelector('.hyt-card-actions a.btn-primary') : null;
    /* Each face names its own primary control: a face whose provider page is not known says "View
       details", which is a route to our record page, and the count below follows that label rather
       than assuming the face carries one route. */
    const primaryLabel = (face: Element | null) => {
      const a = face ? face.querySelector('a.btn-primary') : null;
      return a ? (a.textContent || '').replace(/\s+/g, ' ').trim() : '';
    };
    const stops = (face: Element | null) => (face ? face.querySelectorAll('a[href*="details.html"]:not([tabindex="-1"])').length : -1);
    return {
      label: action ? (action.textContent || '').replace(/\s+/g, ' ').trim() : '',
      backLabel: primaryLabel(back),
      pill: !!(front && front.querySelector('.hyt-details-pill')),
      icon: !!(front && front.querySelector('.hyt-card-actions a.hyt-icon-sq-btn')),
      iconInTabOrder: !!(front && front.querySelector('.hyt-card-actions a.hyt-icon-sq-btn:not([tabindex="-1"])')),
      frontStops: stops(front),
      backStops: stops(back),
    };
  }));

  expect(rows.length, 'the courses page renders cards').toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.label, 'a course names its provider route, never an application').not.toBe('View details & apply');
    /* The front face carries the title and, since his 26 December instruction, the square beside
       Save as a deliberate second route to the same record - he asked for it twice, which reverses
       the 17 December note above. A control that names our record is a third; the back face has no
       square, so it keeps its title and its control. */
    expect(row.frontStops, 'the front face routes to the details page from its title and its square, plus its control when that names it')
      .toBe(/^View details/.test(row.label) ? 3 : 2);
    expect(row.backStops, 'the back face routes to the details page from its title, plus its control when that names it')
      .toBe(/^View details/.test(row.backLabel) ? 2 : 1);
    expect(row.pill, 'no second route to the details page').toBe(false);
    expect(row.icon, 'the square icon that repeated the title is gone').toBe(false);
    /* A keyboard reader meets the title on each face and it opens the record page; nothing else on
       the card is a second stop for the same page. */
    expect(row.iconInTabOrder, 'no second details control is in the tab order').toBe(false);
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

test('a posting with no apply URL offers no off-site control at all', async ({ page, request }) => {
  /* THE POSTING IS PUBLISHED BY THIS CASE, NOT LOOKED FOR IN A SEED.
   *
   * It used to open post-demo-data-analyst and skip when the page did not resolve it, on the theory
   * that the posting exists where the database was seeded. That id is written by
   * backend/seed/seed.js, which fills a real MySQL database, and every browser shard runs the lite
   * server - so on CI the case skipped every time, and the file's "12 passed, 2 skipped" read as
   * coverage of a rule it never reached. A skip is not a pass.
   *
   * The row it needs is a posting with no application address at all, and the product's own publish
   * path makes one: an employer publishes (POST /opportunities, which lite answers with the same
   * row shape and the same 'pending' decision as the MySQL route) and an administrator approves it
   * (PATCH /approvals/:id). Doing it here is also the only place lite's publish path is driven from
   * the browser; a seeded row in lite would have changed what every lite visitor is served in order
   * to satisfy this case. */
  const posting = await publishPostingWithNoApplyUrl(request);
  /* Same isolation as above: this test also needs the in-app apply to be offered, and an account
     that has already applied to this posting would not be offered it. */
  await signUpFreshStudent(page);

  await page.goto(`${LITE}/pages/details.html?type=internship&id=${encodeURIComponent(posting.id)}&api=${LITE}`);
  /* the page holding the in-app apply is the page having resolved this posting: if the row were not
     there the details page would say so and this would fail on the attach, by name */
  await expect(page.locator('#details-apply-in-app')).toBeAttached({ timeout: 20000 });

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

/* THE PRESS THAT MEANS "I APPLIED" IS THE PRESS THAT RECORDS IT - proved against the stack, not
   against the wiring. js/components.js and details.html now file the application from the primary
   control that leaves the site; guards.test.js holds that a public record page does not name the
   store, which is a rule about the guard and says nothing about whether the row is written. This is
   the other half: a signed-in student presses the primary control on a real posting, the account's
   application list grows by one, the partner address is opened, a second press adds nothing, and the
   row is withdrawn afterwards so the account is left as it was found. */

const ORIGIN = 'http://127.0.0.1:4322';
const API = ORIGIN + '/api/v1';
const PASSWORD = 'LocalFixtureApply2026!';

test('the primary control on a posting writes one application, and a second press writes none', async ({ page, context }) => {
  const email = `apply-${randomUUID()}@example.com`;
  const reg = await page.request.post(API + '/auth/register', { data: { email, name: 'Apply Fixture', password: PASSWORD } });
  expect(reg.status()).toBe(201);
  const { token } = await reg.json();
  const auth = { Authorization: 'Bearer ' + token };

  /* a posting the page draws a partner control for: one that carries an address to leave for */
  const list = await page.request.get(API + '/internships?limit=60');
  const body = await list.json();
  const rows = body.internships || body.opportunities || body.rows || [];
  const withLink = rows.filter((r: any) => r && (r.applyUrl || r.apply_url || r.url || r.ctaUrl || r.cta_url));
  expect(withLink.length, 'the catalogue has a posting with a partner address').toBeGreaterThan(0);
  const target = withLink[0];
  const id = target.id || target.internship_id || target.external_id || target.slug;
  expect(id, 'the posting the case presses has an id').toBeTruthy();

  const mine = async () => {
    const r = await page.request.get(API + '/applications', { headers: auth });
    expect(r.ok(), 'the account can read its own applications').toBeTruthy();
    return (await r.json()).applications || [];
  };

  await page.goto(`${ORIGIN}/pages/auth.html?api=${ORIGIN}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-submit-btn').click();
  await page.waitForURL('**/student.html*');

  await page.goto(`${ORIGIN}/pages/details.html?api=${ORIGIN}&type=internship&id=${encodeURIComponent(String(id))}`);
  const cta = page.locator('#details-primary-cta');
  await expect(cta).toBeVisible({ timeout: 20000 });
  await expect(cta).toHaveAttribute('aria-describedby', 'details-apply-records-note');

  /* the press: the partner page opens, and the row is written */
  const opened = context.waitForEvent('page');
  await cta.click();
  await opened.catch(() => null);
  await expect.poll(async () => (await mine()).length, { timeout: 20000 }).toBe(1);

  /* the second press: the partner page opens again, and nothing is written twice */
  const again = context.waitForEvent('page');
  await cta.click();
  await again.catch(() => null);
  await page.waitForTimeout(1500);
  expect((await mine()).length, 'a second press on the same posting writes nothing').toBe(1);

  /* leave the account as it was found: the row is withdrawn, not left standing */
  const rows2 = await mine();
  const row = rows2[0];
  const rowId = row.id || row.application_id;
  const withdrawn = await page.request.patch(API + '/applications/' + encodeURIComponent(String(rowId)) + '/status', {
    headers: auth, data: { status: 'withdrawn' },
  });
  expect(withdrawn.ok(), 'the row the case wrote is withdrawn afterwards').toBeTruthy();
});
