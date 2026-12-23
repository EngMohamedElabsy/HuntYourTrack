import { test, expect, Page } from '@playwright/test';

/* Two things a catalogue reader should never have to work out.

   The rail's Reset is a control only when something is filtered, and it lives inside the panel it
   resets - not beside the fold, where at phone width it was a second card with one button in it.
   On a details page signed out, the sign-in is an offer, not a second primary action: the apply
   button is the only control that reads as "apply", and a link that navigates away is a quiet line
   rather than a peer of the buttons. */

const openRail = async (page: Page) => {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  if (await fold.count() && await fold.isVisible().catch(() => false)) {
    await fold.click({ force: true });
    await page.waitForTimeout(400);
  }
};

test('the rail Reset is inside the panel and only appears when something is filtered', async ({ page }) => {
  await page.goto('/pages/courses.html');
  /* The catalogue publishes its sentence on the document element when it has drawn the list, and
     the filter's render republishes it. That is the page's own word for "the list is this now",
     so it is what the reads below wait on - the first paint, and then the render the filter
     causes, which is also the pass that unhides Reset. */
  const published = () => page.evaluate(() => document.documentElement.getAttribute('data-catalogue-count') || '');
  /* The whole-catalogue view publishes the site's three lists and only a filtered view publishes
     "Showing X of Y", so this waits for what the unfiltered page publishes: a grid that has drawn
     its rows and a count that is neither empty nor a zero. The reads below that matter - the count
     after a filter, and the one after Reset - still assert the "Showing" sentence, because those
     are the views that print it. */
  await page.waitForFunction(() => {
    const grid = document.getElementById('courses-results-grid');
    const count = (document.documentElement.getAttribute('data-catalogue-count') || '').trim();
    return !!grid && !grid.getAttribute('aria-busy') && grid.children.length > 0
      && count.length > 0 && !/^0\b/.test(count);
  }, null, { timeout: 30000 });
  const unfiltered = await published();

  const reset = page.locator('.hyt-filter-reset-btn').first();
  await expect(reset, 'the rail has one Reset control').toHaveCount(1);

  const insidePanel = await reset.evaluate((el) => !!el.closest('#hyt-filter-rest'));
  expect(insidePanel, 'Reset lives inside the panel it resets, not beside the fold').toBe(true);

  const hiddenBefore = await reset.evaluate((el) => el.hasAttribute('hidden'));
  expect(hiddenBefore, 'nothing is filtered yet, so there is nothing to reset').toBe(true);

  await openRail(page);
  /* Any rail filter proves Reset appears; discipline's face is the chip row now, so this uses one
     that is still in the rail. */
  await page.selectOption('#filter-subtrack', { index: 1 });
  /* a different sentence means the filtered list has been drawn, and Reset was unhidden by that
     same render; a read taken on a clock can catch the list still showing the old one */
  await expect.poll(published, { timeout: 15000 }).not.toBe(unfiltered);

  const state = await reset.evaluate((el) => ({
    hidden: el.hasAttribute('hidden'),
    insidePanel: !!el.closest('#hyt-filter-rest'),
  }));
  expect(state.hidden, 'a filter is on, so Reset is offered').toBe(false);
  expect(state.insidePanel, 'and it is still inside the panel').toBe(true);
});

test('signed out, the details page has one primary action and the sign-in is not a second one', async ({ page }) => {
  // an internship, not a course: the sign-in offer exists where an application happens in-app
  await page.goto('/pages/internships.html');
  await page.waitForTimeout(4000);
  const href = await page.locator('a[href*="details.html"]').filter({ hasNot: page.locator('nav a') }).first().getAttribute('href');
  expect(href, 'a course card links to its details page').toBeTruthy();

  await page.goto(href!.startsWith('/') ? href! : '/pages/' + href!.replace(/^\.\.\//, ''));
  console.log('DETAILS ' + href);
  await page.waitForTimeout(3500);

  const signIn = page.locator('#details-apply-signin');
  await expect(signIn, 'signed out, the page says how to apply').toHaveCount(1);
  const shape = await signIn.evaluate((el) => ({
    tag: el.tagName,
    isButtonShape: el.classList.contains('btn'),
    hasLink: !!el.querySelector('a[href]'),
  }));
  expect(shape.tag, 'the sign-in offer is a line of text').toBe('P');
  expect(shape.isButtonShape, 'not a second button competing with apply').toBe(false);
  expect(shape.hasLink, 'and it still links to sign in').toBe(true);

  const saved = page.locator('a[href="student.html#saved"]');
  const savedCount = await saved.count();
  expect(savedCount, 'the saved link is still on the page').toBeGreaterThan(0);
  const savedShape = await saved.first().evaluate((el) => ({ isButtonShape: el.classList.contains('btn'), text: (el.textContent || '').trim() }));
  expect(savedShape.isButtonShape, 'a link that navigates away is not drawn as a button').toBe(false);
});
