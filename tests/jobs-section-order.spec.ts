import { test, expect } from '@playwright/test';

/* Two rules decide the order inside a section, and neither one removes a posting.
   1. No employer owns the first screen: at most two rows of the same company among the first
      twelve cards of a section, and everything the cap holds back follows in the order it had.
   2. A role the board itself calls Entry, Associate or Internship comes first, then newest
      posting first. Most rows state no level and keep the date order they had. */

test('no employer holds more than two of the first twelve cards in a section', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('.hyt-job-section').first()).toBeVisible({ timeout: 25000 });
  /* The board streams: one section is drawn when the first rows arrive and the next is created when
     the reader reaches it. So the page is scrolled the way a reader scrolls, until a second section
     exists - asserting "more than one section" at a fixed moment measured how fast the stream was,
     not whether the board has sections. */
  for (let i = 0; i < 10; i += 1) {
    if (await page.locator('.hyt-job-section').count() > 1) break;
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(700);
  }
  await expect(page.locator('.hyt-job-section').nth(1)).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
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
    /* The page's own total, from the All chip in the section bar. The board prints no count line any
       more - his words of 22 December took "Showing 16 of 2,467 postings in 11 sections" away, because
       it counted the page's own drawing rather than the board, and jobs.js's countLine() returns
       nothing - and the chip carries the number the line used to. Counting cards or section headings
       measured the drawn batch once the board began streaming, so the number the page claims is still
       the thing compared against the number the file holds. */
    const allChip = document.querySelector('#hyt-job-index [data-subbar-group=""]');
    const line = allChip ? (allChip.textContent || '').trim() : '';
    const chipMatch = line.match(/([\d,]+)/);
    const totalShown = chipMatch ? Number(chipMatch[1].replace(/,/g, '')) : null;
    const drawn = document.querySelectorAll('.hyt-job-card').length;
    const firstSection = document.querySelector('.hyt-job-section');
    const firstTitle = (firstSection.querySelector('.hyt-job-title') || {}).textContent || '';
    const firstCompany = (firstSection.querySelector('.hyt-job-co') || {}).textContent || '';
    const sectionRows = rows.filter((j) => (j.country === 'Egypt') || (!j.country && !/remote|distributed|worldwide|anywhere|global|emea|apac|latam|hybrid/i.test(String(j.location || '')) && false));
    return {
      rows: rows.length,
      totalShown,
      drawn,
      line,
      sections: heads.length,
      firstTitle: firstTitle.trim(),
      firstCompany: firstCompany.trim(),
      egyptTierRows: sectionRows.filter(stated).map((j) => j.title),
      firstIsTier: sectionRows.some((j) => stated(j) && j.title === firstTitle.trim()),
    };
  });
  // nothing was filtered out to build the sections: the page's own total is the file's row count
  expect(report.totalShown, `the page says: ${report.line}`).not.toBeNull();
  expect(report.totalShown, `the page says: ${report.line}`).toBe(report.rows);
  // and the drawn batch is a batch, not the whole board - the two numbers are not the same thing
  expect(report.drawn).toBeLessThanOrEqual(report.totalShown);
  // where the first section holds a role its board calls entry level, that role leads the section
  if (report.egyptTierRows.length) expect(report.firstIsTier).toBe(true);
});
