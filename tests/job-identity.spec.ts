import { test, expect } from '@playwright/test';

/* A posting used to be named by its position in a filtered list, and the four consumers
   filtered differently: the jobs page dropped rows the collector marked stale, the details
   page did not, and only two merged hand-added rows. With one stale row at index 155, every
   posting after it opened its neighbour. The identity is now the posting's landing URL. */

test('the details page opens the posting the card named, past the stale row and at the tail', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('#hyt-job-q')).toBeAttached({ timeout: 20000 });

  const data = await page.evaluate(async () => {
    const file = await (await fetch('/data/jobs-live.json')).json();
    const rows = file.jobs;
    const taken = new Set();
    const usable = rows.filter(window.HYT_CATALOG.usableJob)
      .map((j) => ({ title: j.title, id: window.HYT_CATALOG.jobIdentity(j, taken) }));
    const stale = rows.filter((j) => j.stale).map((j) => ({ title: j.title, id: window.HYT_CATALOG.jobIdentity(j) }));
    return { usable, stale, total: rows.length };
  });

  expect(data.stale.length).toBeGreaterThan(0);
  expect(data.usable.length).toBe(data.total - data.stale.length);

  // past the stale row (it sits at raw index 155) and at the very tail, past the hand-added merge
  for (const i of [160, 300, data.usable.length - 2]) {
    const row = data.usable[i];
    const details = await page.context().newPage();
    await details.goto('/pages/details.html?type=job&id=' + encodeURIComponent(row.id));
    await expect(details.locator('#details-root h1')).toHaveText(row.title, { timeout: 25000 });
    await details.close();
  }

  for (const row of data.stale) {
    const details = await page.context().newPage();
    await details.goto('/pages/details.html?type=job&id=' + encodeURIComponent(row.id));
    await expect(details.locator('#details-root')).toContainText('not in the catalogue', { timeout: 25000 });
    await details.close();
  }
});
