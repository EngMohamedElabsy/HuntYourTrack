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

/* Where the count belongs depends on the width, and this test pins both sides of that line.

   At 1100px and up the rail is a column beside the list and #courses-results-count already sits
   beside the view switch, so the head was repeating a sentence the reader had just read - in a
   239px head inside a 260px rail, which is why that copy wrapped to three lines. At that width the
   head's job is to label the panel and the count belongs next to the results it counts.

   Below 1100 the rail folds and the real line sits below nine facets, so the head keeps the mirror:
   an open panel that covers the count line is a control with no feedback.

   Both halves are asserted, so this test fails if either copy disappears at the width where it is
   supposed to be there - which is stronger than the version it replaces, not a relaxation of it. */

const headShape = (page: Page) => page.evaluate(() => {
  const label = document.querySelector('.hyt-filter-head-label');
  const count = document.querySelector('.hyt-filter-head-count');
  const line = document.getElementById('courses-results-count');
  const visible = (el: Element | null) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  const l = label ? label.getBoundingClientRect() : null;
  const c = count ? count.getBoundingClientRect() : null;
  const lh = count ? (parseFloat(getComputedStyle(count).lineHeight) || 16) : 16;
  return {
    labelText: label ? (label.textContent || '').trim() : null,
    countText: count ? (count.textContent || '').trim() : null,
    countVisible: visible(count),
    lineVisible: visible(line),
    lineText: line ? (line.textContent || '').trim() : null,
    labelBottom: l ? l.bottom : 0,
    labelLeft: l ? l.left : 0,
    countTop: c ? c.top : 0,
    countLeft: c ? c.left : 0,
    countLines: c && c.height ? Math.round(c.height / lh) : 0,
  };
});

test('the head gives its label a line of its own and the count wraps under it', async ({ page }) => {
  // below 1100: the rail folds, the mirror is the reader's only count while the panel is open
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('/pages/courses.html');
  await page.waitForTimeout(3000);
  await openRail(page);
  await page.waitForTimeout(400);

  const narrow = await headShape(page);
  // eslint-disable-next-line no-console
  console.log('HEAD-SHAPE-NARROW ' + JSON.stringify(narrow));

  expect(narrow.labelText, 'the label is the word Filters').toBe('Filters');
  expect(narrow.countVisible, 'below 1100 the head keeps its mirror').toBe(true);
  expect(narrow.countText, 'the count carries the results sentence').toMatch(/Showing \d/);
  expect(
    narrow.countTop,
    `the count starts on its own line below the label: label ends ${narrow.labelBottom.toFixed(1)}, count starts ${narrow.countTop.toFixed(1)}`,
  ).toBeGreaterThanOrEqual(narrow.labelBottom);
  expect(
    Math.abs(narrow.countLeft - narrow.labelLeft),
    `and it is aligned with the label, not beside it: label left ${narrow.labelLeft.toFixed(1)}, count left ${narrow.countLeft.toFixed(1)}`,
  ).toBeLessThan(2);
  expect(narrow.lineVisible, 'and the line the panel covers is still on the page').toBe(true);
});

test('at 1100 and up the head labels the panel and the count sits beside the view switch', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/pages/courses.html');
  await page.waitForTimeout(3000);

  const wide = await headShape(page);
  // eslint-disable-next-line no-console
  console.log('HEAD-SHAPE-WIDE ' + JSON.stringify(wide));

  expect(wide.labelText, 'the label is still the word Filters').toBe('Filters');
  expect(wide.countVisible, 'at 1100 and up the head does not repeat the count').toBe(false);
  expect(wide.lineVisible, 'the count is beside the view switch instead').toBe(true);
  expect(wide.lineText, 'and it is the results sentence').toMatch(/Showing \d/);
});
