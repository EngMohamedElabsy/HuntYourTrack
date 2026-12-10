import { test, expect } from '@playwright/test';

/* Two rules decide the order inside a section, and neither one removes a posting.
   1. No employer owns the first screen: at most two rows of the same company among the first
      twelve cards of a section, and everything the cap holds back follows in the order it had.
   2. A role the board itself calls Entry, Associate or Internship comes first, then newest
      posting first. Most rows state no level and keep the date order they had. */

test('no employer holds more than two of the first twelve cards in a section', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('.hyt-job-section').first()).toBeVisible({ timeout: 25000 });
  await page.waitForTimeout(800);
  const report = await page.evaluate(() => {
    const out = [];
    for (const section of document.querySelectorAll('.hyt-job-section')) {
      const cards = [...section.querySelectorAll('.hyt-job-card')].slice(0, 12);
      const counts = {};
      for (const card of cards) {
        const co = (card.querySelector('.hyt-job-co') || card.querySelector('.hyt-job-title') || {}).textContent || '';
        counts[co.trim()] = (counts[co.trim()] || 0) + 1;
      }
      const worst = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || ['', 0];
      out.push({ section: section.id, cards: cards.length, worst: worst[0], worstCount: worst[1] });
    }
    return out;
  });
  expect(report.length).toBeGreaterThan(1);
  const over = report.filter((s) => s.cards >= 12 && s.worstCount > 2);
  expect(over).toEqual([]);
});

test('the sections hold every posting the file holds, and an entry-level row leads where one exists', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('.hyt-job-section').first()).toBeVisible({ timeout: 25000 });
  await page.waitForTimeout(800);
  const report = await page.evaluate(async () => {
    const file = await (await fetch('/data/jobs-live.json')).json();
    const rows = file.jobs.filter((j) => typeof j.apply_url === 'string' && /^https?:\/\//i.test(j.apply_url) && !j.stale);
    const stated = (j) => /^(entry|associate|intern)/i.test(String(j.experience_level || '').trim());
    const heads = [...document.querySelectorAll('.hyt-job-section h2')].map((h) => h.textContent.trim());
    const counts = [...document.querySelectorAll('.hyt-job-section h2 em')].map((em) => Number(em.textContent.replace(/[^0-9]/g, '')));
    const totalShown = counts.reduce((a, b) => a + b, 0);
    const firstSection = document.querySelector('.hyt-job-section');
    const firstTitle = (firstSection.querySelector('.hyt-job-title') || {}).textContent || '';
    const firstCompany = (firstSection.querySelector('.hyt-job-co') || {}).textContent || '';
    const sectionRows = rows.filter((j) => (j.country === 'Egypt') || (!j.country && !/remote|distributed|worldwide|anywhere|global|emea|apac|latam|hybrid/i.test(String(j.location || '')) && false));
    return {
      rows: rows.length,
      totalShown,
      sections: heads.length,
      firstTitle: firstTitle.trim(),
      firstCompany: firstCompany.trim(),
      egyptTierRows: sectionRows.filter(stated).map((j) => j.title),
      firstIsTier: sectionRows.some((j) => stated(j) && j.title === firstTitle.trim()),
    };
  });
  // nothing was filtered out to build the sections
  expect(report.totalShown).toBe(report.rows);
  // where the first section holds a role its board calls entry level, that role leads the section
  if (report.egyptTierRows.length) expect(report.firstIsTier).toBe(true);
});
