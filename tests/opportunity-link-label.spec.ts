import { test, expect } from '@playwright/test';

/* Six opportunity rows point at a site root - a careers portal or an institute's front page -
   and every card's button used to read "Apply Now", which promises an application form that is
   not there. The label now comes from the link: a URL with no path says where it goes, a URL
   with a path keeps the action. The rule is easy for a later refactor to drop, so it is pinned
   here in both directions. */

const CARD_ACTION = '.opp-footer-actions a.btn-primary, .hyt-card-actions a.btn-primary';
const ROOT = /^https?:\/\/[^/]+\/?$/i;

test('a card that links to a site root says where it goes, and a card with a page keeps the action', async ({ page }) => {
  await page.goto('/pages/internships.html');
  await expect(page.locator(CARD_ACTION).first()).toBeAttached({ timeout: 20000 });

  const rows = await page.$$eval(CARD_ACTION, (links) => links.map((a) => ({
    href: a.getAttribute('href') || '',
    label: (a.textContent || '').replace(/\s+/g, ' ').trim(),
  })));

  const roots = rows.filter((r) => ROOT.test(r.href));
  const pathed = rows.filter((r) => /^https?:\/\/[^/]+\/.+/i.test(r.href));

  expect(rows.length, 'the internships page renders cards').toBeGreaterThan(0);
  expect(roots.length, 'the page still carries rows that link to a site root').toBeGreaterThan(0);
  expect(pathed.length, 'and rows that link to a page of their own').toBeGreaterThan(0);

  for (const row of roots) expect(row.label, `${row.href} opens an organisation's site, not an application`).toBe('Visit their site →');
  for (const row of pathed) expect(row.label, `${row.href} opens a page, so the card keeps the action`).toBe('Apply Now →');
});
