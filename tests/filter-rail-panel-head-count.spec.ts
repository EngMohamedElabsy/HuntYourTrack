import { test, expect, Page } from '@playwright/test';

/* An open filter panel on a phone covers the count line, because that line lives below the rail.
   A filter whose number is out of sight is a control with no feedback: you pick a discipline and
   the page gives you nothing until you close the panel. The count is mirrored into the head of the
   open panel, and it must agree with the line it mirrors - two numbers that disagree are worse than
   one that is hidden. */

const openRail = async (page: Page) => {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  if (await fold.isVisible().catch(() => false)) {
    await fold.click({ force: true });
    await page.waitForTimeout(400);
  }
};

const numbers = (page: Page) => page.evaluate(() => {
  const head = document.querySelector('.hyt-filter-head');
  const headCount = document.querySelector('.hyt-filter-head-count');
  const line = document.getElementById('courses-results-count');
  const rest = document.getElementById('hyt-filter-rest');
  const fold = document.querySelector('.hyt-filter-toggle, .hyt-filters-toggle');
  const r = head ? head.getBoundingClientRect() : null;
  return {
    headInPanel: !!head && !!rest && rest.contains(head),
    headVisible: !!r && r.height > 0,
    headCountText: headCount ? (headCount.textContent || '').trim() : null,
    lineText: line ? (line.textContent || '').trim() : null,
    headIsFirstChild: !!(head && rest && rest.firstElementChild === head),
  };
});

test('the open panel head shows the count, and it agrees with the line', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await page.waitForTimeout(2500);

  const before = await numbers(page);
  expect(before.headInPanel, 'the head is built inside the panel it belongs to').toBe(true);
  expect(before.headIsFirstChild, 'and it sits at the top of the panel').toBe(true);

  await openRail(page);
  await page.waitForTimeout(300);

  await page.selectOption('#filter-discipline', { index: 1 });
  await page.waitForTimeout(800);

  const after = await numbers(page);
  // eslint-disable-next-line no-console
  console.log('PANEL-HEAD ' + JSON.stringify(after));

  expect(after.headVisible, 'open, the head is on screen').toBe(true);
  expect(after.headCountText, 'it carries a number').toMatch(/\d/);
  expect(after.lineText, 'the line below the rail is still there').toMatch(/Showing/);

  // the head mirrors the line: the same "Showing 1-24 of N" sentence
  const headPart = after.headCountText!.replace(/\s+/g, ' ');
  const linePart = after.lineText!.replace(/\s+/g, ' ');
  expect(linePart.startsWith(headPart), `the head mirrors the line: head "${headPart}" / line "${linePart.slice(0, headPart.length + 12)}"`).toBe(true);
});
