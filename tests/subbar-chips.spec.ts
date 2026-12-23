import { test, expect } from '@playwright/test';

/* The chip row is the page's discipline face on courses and internships: the rail row it replaces
   is hidden, so the chip is the only control that carries this facet. These tests are what the
   menus spec used to cover for that facet - a control that renders, names every group, marks the
   one in view, and filters when pressed by mouse or by keyboard. It is a row of buttons, not a
   menu: there is nothing to open or close, so the state it must prove is the current mark. */
const PAGES = [
  { path: '/pages/courses.html', host: '#courses-subbar', count: '#courses-count-line', name: 'Course groups', urlParam: 'discipline', rowPersists: false },
  { path: '/pages/internships.html', host: '#opp-subbar', count: '#opp-results-count', name: 'Internship groups', urlParam: null, rowPersists: true },
];

const barOf = (page: any, host: string) => page.locator(host);
const chipsOf = (page: any, host: string) => page.locator(host).locator('button[data-subbar-group]');

for (const { path, host, count, name, urlParam, rowPersists } of PAGES) {
  test(`${path}: the chip row names every group with its count and marks one as current`, async ({ page }) => {
    await page.goto(path);
    const bar = barOf(page, host);
    const chips = chipsOf(page, host);
    await expect(chips.first()).toBeVisible({ timeout: 20000 });

    /* the row announces itself as one control with a name, not a loose set of buttons */
    await expect(bar).toHaveAttribute('aria-label', name);

    const count = await chips.count();
    expect(count, 'the row holds the All chip and at least one group').toBeGreaterThan(1);

    /* the All chip carries the whole list, every group chip carries its own count, and the group
       counts add up to the total - a chip whose number did not add up would be a second answer to
       the question the count line already answers, and a group that silently dropped out of the
       row is what this assertion catches */
    const nums = await chips.evaluateAll((els: Element[]) => els.map((el) => {
      const em = el.querySelector('em');
      return Number(String(em ? em.textContent : '').replace(/[^\d]/g, ''));
    }));
    expect(nums[0], 'the All chip carries a number').toBeGreaterThan(0);
    const sum = nums.slice(1).reduce((a, b) => a + b, 0);
    expect(sum, 'the group counts add up to the All total').toBe(nums[0]);

    /* exactly one chip is current, and on arrival it is All */
    await expect(chips.first()).toHaveAttribute('aria-current', 'true');
    await expect(chips.first()).toHaveAttribute('data-subbar-group', '');
    expect(await bar.locator('button[aria-current="true"]').count()).toBe(1);
  });

  test(`${path}: a chip press filters to its group, marks itself current, and All comes back`, async ({ page }) => {
    await page.goto(path);
    const bar = barOf(page, host);
    const chips = chipsOf(page, host);
    await expect(chips.first()).toBeVisible({ timeout: 20000 });

    const all = chips.first();
    const group = chips.nth(1);
    const label = String(await group.evaluate((el) => {
      const first = el.childNodes[0];
      return (first && first.textContent ? first.textContent : '').trim();
    }));
    expect(label.length, 'the chip names its group').toBeGreaterThan(0);
    const allCount = Number(String(await all.locator('em').textContent()).replace(/[^\d]/g, ''));
    const groupCount = Number(String(await group.locator('em').textContent()).replace(/[^\d]/g, ''));
    expect(groupCount).toBeLessThan(allCount);

    await group.click();
    await expect(group).toHaveAttribute('aria-current', 'true');
    await expect(all).not.toHaveAttribute('aria-current', 'true');
    expect(await bar.locator('button[aria-current="true"]').count(), 'one current chip after a press').toBe(1);

    /* the list the reader is looking at is that group. On courses the line carries figures rather
       than a sentence naming the group - his words of 22 December - so the proof there is the
       number itself: the list holds exactly the rows the chip says it holds. Everywhere else the
       line still names the group. Read the line itself rather than the whole page - the stream is
       still drawing rows, so the page's own text is a moving target and this assertion hung on it. */
    if (path === '/pages/courses.html') {
      await expect.poll(async () => Number(
        String(await page.locator(`${count} .hyt-count-fig:nth-child(2) .hyt-count-fig-value`).textContent())
          .replace(/[^\d]/g, ''),
      ), { timeout: 30000 }).toBe(groupCount);
    } else {
      await expect(page.locator(count)).toContainText(label, { timeout: 30000 });
    }

    /* The chip is the only face this facet has on the page, so the address has to follow it. This
       is the defect the row change exposed: the filter worked and the address did not, so a
       filtered view could not be copied or reloaded. */
    if (urlParam) {
      const key = await group.getAttribute('data-subbar-group');
      expect(new URL(page.url()).searchParams.get(urlParam)).toBe(key);
    }
    /* Internships writes no URL state for any filter yet - a chip press there leaves
       location.search empty - so this assertion is skipped for that page rather than weakened for
       both. It turns on when the internships URL-state work lands (todo-01MA0JM49VFHESAXEY45J4CQ1C,
       "A filtered internships list can be linked to, like courses"), which is the outcome that owns
       making it assertable. */

    /* All means the list the row divides, so its number does not move when a group is pressed, and
       no group chip repeats it - a row showing "All 3,850" beside "General 3,850" leaves the reader
       unable to tell how far they narrowed. Two groups may legitimately hold the same count, so the
       uniqueness here is between All and the groups, not among the groups. */
    const numsAfter = await chips.evaluateAll((els: Element[]) => els.map((el) => {
      const em = el.querySelector('em');
      return Number(String(em ? em.textContent : '').replace(/[^\d]/g, ''));
    }));
    expect(numsAfter[0], 'the All chip still carries the whole number').toBe(allCount);
    expect(numsAfter.slice(1).filter((n) => n === numsAfter[0]).length,
      'no group chip repeats the All total').toBe(0);

    /* The rail shows its Reset whenever a filter is on. This is attribute-level, so it holds at
       every width whether or not the drawer is open: the chip writes the select from script, and a
       script write fires no change event for the rail to learn from, so this is the wire that has
       to hold or a filtered list has no Reset at all. */
    expect(await page.locator('.hyt-filter-reset-btn').evaluate((el) => el.hasAttribute('hidden')),
      'the rail shows its Reset while a filter is on').toBe(false);

    /* Getting back to the whole list differs by page, and both ways are the page's own.
       Internships keeps every group in the row, so the All chip is still there to press. Courses
       narrows the list to the group, which leaves one group - the row stays anyway, carrying the
       group that is on, because that is where the reader pressed, and a second press on it puts
       the whole list back. The way out is where the filter was made, not in a drawer. */
    if (rowPersists) {
      await all.click();
      await expect(all).toHaveAttribute('aria-current', 'true');
      await expect(group).not.toHaveAttribute('aria-current', 'true');
    } else {
      await expect(chips.first()).toHaveAttribute('data-subbar-group', '');
      await group.click();
      await expect(chips.first()).toHaveAttribute('aria-current', 'true');
      expect(await chips.count(), 'the whole row is back').toBeGreaterThan(1);
      expect(new URL(page.url()).searchParams.get(urlParam as string)).toBeNull();
    }
  });

  test(`${path}: the chip row is keyboard-operable and its press filters`, async ({ page }) => {
    await page.goto(path);
    const bar = barOf(page, host);
    const chips = chipsOf(page, host);
    await expect(chips.first()).toBeVisible({ timeout: 20000 });

    const group = chips.nth(1);
    await group.focus();
    await expect(group).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(group).toHaveAttribute('aria-current', 'true');
    expect(await bar.locator('button[aria-current="true"]').count()).toBe(1);
  });
}
