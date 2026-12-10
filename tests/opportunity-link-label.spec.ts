import { test, expect } from '@playwright/test';

/* An opportunity card's button has to say where the click goes. The rule lives in
   js/opportunity-label.js and is three-way: a site root says "Visit their site", an authentication
   or enrolment gate says "Log in to view", a URL carrying an application token says "Apply on the
   employer's site", and everything else says "Program". This spec used to pin the older two-way
   version, where any URL with a path kept the action, which labelled MLH's /seasons/2026/events
   page "Apply Now" on a page that describes an event rather than taking an application.

   The rule is easy for a later refactor to drop, so it is pinned in all three directions below.
   The card no longer asks the rule about an internship, though: the details page carries the
   in-app apply ("Apply through HuntYourTrack") beside the employer's own link, and a visitor who
   leaves the site from the card never learns that application exists. So an internship card's one
   action opens the details page, and the second test holds every card on the internships page to
   that route. A course is enrolled from the provider, not applied to, so it keeps its own button
   and its own two routes to the details page - the third test holds that in place. */

const CARD_ACTION = '.opp-footer-actions a.btn-primary, .hyt-card-actions a.btn-primary';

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

test('a course card keeps its own button and both of its details routes', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await expect(page.locator(CARD_ACTION).first()).toBeAttached({ timeout: 20000 });

  const rows = await page.$$eval('.hyt-unified-card', (cards) => cards.slice(0, 6).map((card) => {
    const front = card.querySelector('.hyt-3d-front');
    const action = front ? front.querySelector('.hyt-card-actions a.btn-primary') : null;
    return {
      label: action ? (action.textContent || '').replace(/\s+/g, ' ').trim() : '',
      pill: !!(front && front.querySelector('.hyt-details-pill')),
      icon: !!(front && front.querySelector('.hyt-card-actions a.hyt-icon-sq-btn')),
    };
  }));

  expect(rows.length, 'the courses page renders cards').toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.label, 'a course names its provider route, never an application').not.toBe('View details & apply');
    expect(row.pill, 'a course keeps its Details pill').toBe(true);
    expect(row.icon, 'a course keeps its View Details icon').toBe(true);
  }
});
