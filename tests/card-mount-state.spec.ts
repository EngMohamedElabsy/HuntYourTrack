import { test, expect } from '@playwright/test';

/* A card mounts front-side-up, and only a press turns it.
 *
 * He reported courses opening already flipped. It is not a state the renderer sets: on a fresh
 * load, after a filter change and after a page change, every card is on its front (measured, 24
 * cards at 1280 and at 390). The one path that does hand back a turned card is the back-forward
 * cache: flip a card, press into the details page, press Back, and the browser restores the same
 * DOM - the is-flipped class with it - so the list returns with a card already showing its back.
 * The fix is in catalog-store.js: every card is put back on its front on pageshow and on
 * DOMContentLoaded, so a restored list can only come back front-side-up.
 *
 * These four checks hold that rule. The last one is the path he hit. */

const CARDS = '.hyt-3d-card';

async function turnedCards(page: import('@playwright/test').Page) {
  return page.$$eval(CARDS, (cards) => cards
    .filter((c) => c.classList.contains('is-flipped') || Number((c as HTMLElement).dataset.flipAngle || 0) !== 0)
    .map((c) => (c as HTMLElement).dataset.id || '(no id)'));
}

test('every card mounts front-side-up, on a load, a filter change and a batch of more rows', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await expect(page.locator(CARDS).first()).toBeAttached({ timeout: 20000 });
  await page.waitForTimeout(1500);
  expect((await page.locator(CARDS).count()), 'the list renders cards').toBeGreaterThan(0);
  expect(await turnedCards(page), 'a fresh load is front-side-up').toEqual([]);

  const filter = page.locator('.hyt-filter-chip, .hyt-chip').first();
  if (await filter.count()) {
    await filter.click({ force: true });
    /* A fixed wait is a guess at how long a loaded runner takes. Poll the state instead: same
       predicate, same failure message, and it fails at the ceiling rather than at 1.2s. */
    await expect.poll(() => turnedCards(page), {
      message: 'a filter change leaves every card front-side-up',
      timeout: 10000,
      intervals: [250],
    }).toEqual([]);
  }

  /* The list has no pages now: it grows a batch at a time. The rule this leg holds is the same
     one - a re-render of the grid cannot leave a card on its back - so it asks the foot of the
     list for the next batch instead of a page number. */
  const more = page.locator('.hyt-continuous-more').first();
  if (await more.count()) {
    await more.click({ force: true });
    await expect.poll(() => turnedCards(page), {
      message: 'a batch of more rows leaves every card front-side-up',
      timeout: 10000,
      intervals: [250],
    }).toEqual([]);
  }
});

test('a card flipped, taken into the details page and restored with Back is front-side-up again', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await expect(page.locator(CARDS).first()).toBeAttached({ timeout: 20000 });
  await page.waitForTimeout(1500);

  const card = page.locator(CARDS).first();
  await card.locator('.hyt-flip-trigger').first().click({ force: true });
  await page.waitForTimeout(700);
  expect(await turnedCards(page), 'the press turned the card').not.toEqual([]);

  // the front is inert while the card shows its back, so the route out is the back's own link
  await card.locator('.hyt-3d-back a[href*="details.html"]').first().click();
  await page.waitForTimeout(1500);
  await page.goBack();
  await expect(page.locator(CARDS).first()).toBeAttached({ timeout: 20000 });
  await page.waitForTimeout(1200);
  expect(await turnedCards(page), 'a restored list comes back front-side-up').toEqual([]);
});
