import { test, expect } from '@playwright/test';

/* An opportunity card's button has to say where the link goes. The rule lives in
   js/opportunity-label.js and is three-way: a site root says "Visit their site", an authentication
   or enrolment gate says "Log in to view", a URL carrying an application token says "Apply Now",
   and everything else says "Programme". This spec used to pin the older two-way version,
   where any URL with a path kept the action, which labelled MLH's /seasons/2026/events page
   "Apply Now" on a page that describes an event rather than taking an application.

   The rule is easy for a later refactor to drop, so it is pinned in all three directions here, and
   each card's label is also held to the rule's own answer for its own href - so a page that stops
   loading the module fails rather than quietly falling back. */

const CARD_ACTION = '.opp-footer-actions a.btn-primary, .hyt-card-actions a.btn-primary';
const ROOT = /^https?:\/\/[^/]+\/?$/i;

test('a card button says where its link goes, in all three directions', async ({ page }) => {
  await page.goto('/pages/internships.html');
  await expect(page.locator(CARD_ACTION).first()).toBeAttached({ timeout: 20000 });

  const rows = await page.$$eval(CARD_ACTION, (links) => links.map((a) => ({
    href: a.getAttribute('href') || '',
    label: (a.textContent || '').replace(/\s+/g, ' ').trim(),
  })));

  expect(rows.length, 'the internships page renders cards').toBeGreaterThan(0);

  const fromRule = await page.evaluate(
    (hrefs) => hrefs.map((h) => (window as any).HYT_OPP_LABEL.labelFor({}, h)),
    rows.map((r) => r.href)
  );
  rows.forEach((row, i) => {
    expect(row.label, `${row.href} does not carry the rule's own label`).toBe(fromRule[i]);
  });

  const roots = rows.filter((r) => ROOT.test(r.href));
  expect(roots.length, 'the page still carries rows that link to a site root').toBeGreaterThan(0);
  for (const row of roots) {
    expect(row.label, `${row.href} opens an organisation's site, not an application`).toBe('Visit their site →');
  }

  const labels = rows.map((r) => r.label);
  expect(labels, 'a page that describes a programme keeps the neutral label').toContain('Program →');
  expect(labels, 'a real application route says where the application happens').toContain("Apply on the employer's site");
});
