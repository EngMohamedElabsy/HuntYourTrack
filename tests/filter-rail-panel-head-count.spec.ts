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

/* The head is a label span followed by a count span with nothing between them, so the only thing
   that can keep them apart is CSS. At 1440 those rules sat inside the phone media query and never
   applied: the head fell back to block layout and drew "FiltersShowing 1-24 of 10,526 records" as
   one word, with the count running to four lines in a 268px rail. Measured on 577ea071, label and
   count shared their first line at both widths. The label owns a line, the count starts below it,
   and the sentence fits in two lines at the width the rail actually gives it. */

test('the head gives its label a line of its own and the count wraps under it', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await page.waitForTimeout(3000);
  await openRail(page);
  await page.waitForTimeout(400);

  const shape = await page.evaluate(() => {
    const label = document.querySelector('.hyt-filter-head-label');
    const count = document.querySelector('.hyt-filter-head-count');
    if (!label || !count) return null;
    const l = label.getBoundingClientRect();
    const c = count.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(count).lineHeight) || 16;
    return {
      labelBottom: l.bottom, labelLeft: l.left, countTop: c.top, countLeft: c.left,
      countLines: Math.round(c.height / lh), countText: (count.textContent || '').trim(),
      labelText: (label.textContent || '').trim(),
    };
  });

  // eslint-disable-next-line no-console
  console.log('HEAD-SHAPE ' + JSON.stringify(shape));

  expect(shape, 'the head has both spans').not.toBeNull();
  expect(shape!.labelText, 'the label is the word Filters').toBe('Filters');
  expect(shape!.countText, 'the count carries the results sentence').toMatch(/Showing \d/);
  expect(
    shape!.countTop,
    `the count starts on its own line below the label: label ends ${shape!.labelBottom.toFixed(1)}, count starts ${shape!.countTop.toFixed(1)}`,
  ).toBeGreaterThanOrEqual(shape!.labelBottom);
  expect(
    Math.abs(shape!.countLeft - shape!.labelLeft),
    `and it is aligned with the label, not beside it: label left ${shape!.labelLeft.toFixed(1)}, count left ${shape!.countLeft.toFixed(1)}`,
  ).toBeLessThan(2);
  expect(
    shape!.countLines,
    `the sentence fits in two lines at this width, not three or four: "${shape!.countText}" took ${shape!.countLines}`,
  ).toBeLessThanOrEqual(2);
});
