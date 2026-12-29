import { test, expect, Locator, Page } from '@playwright/test';

/* A FACET LIST THAT IS STILL BEING COUNTED MUST NOT ANSWER A PRESS.
 *
 * Both catalogue boards are written with a sketch of their facets in the markup - the courses rail
 * with ten disciplines, twenty-three sub-tracks and four regions out of one hundred and forty-six;
 * the internships rail with six regions and two program types - and the real lists are built from
 * the data after it lands. Between those two moments the sketch was pressable, and a reader who
 * opened the rail early met it: pressing "AI & Deep Learning" at 2.7s filtered the catalogue to 2
 * rows where the real bucket holds 1,441, and when the counted list arrived the rebuild put the
 * select back on "all" and dropped the reader's choice without a word. The same shape sat on the
 * internships board, one page over.
 *
 * The fix is not a shorter window. The selects that are filled from data are `disabled` in the
 * markup - so the window is closed from the first byte of HTML, before any script runs - and the
 * one function that writes a counted list is the one that makes its select pressable
 * (courses.html's hydrateFacetSelects, internships.html's fillOppFilters). data-facet-pending is
 * the marker that ties the two: a facet still carrying it holds options that are not the reader's,
 * so it must not be pressable.
 *
 * This spec holds each page's own data read open so the window is as wide as the assertions need
 * rather than as wide as the machine happens to be, then asks the question a reader asks: can I
 * press this, and what do I get if I do.
 */

type Board = {
  path: string;
  /* the read whose arrival is what makes the facet lists real */
  held: string;
  /* the section that holds the rail, and the button that opens it */
  rail: string;
  toggle: string;
  /* every select in the rail that is filled from data */
  facets: string[];
  /* the ones whose trigger a reader can reach */
  pressable: string[];
  /* the facet used for the last step, and the address parameter it writes */
  pick: { facet: string; param: string };
};

const BOARDS: Board[] = [
  {
    path: '/pages/courses.html',
    held: '**/data/catalogue-index.json',
    rail: '#courses-filters',
    toggle: '#hyt-filter-toggle',
    facets: ['filter-discipline', 'filter-subtrack', 'filter-region', 'filter-language', 'filter-provider'],
    // the discipline row is hidden on this page by design: its one face is the chip row above the grid
    pressable: ['filter-subtrack', 'filter-region', 'filter-language', 'filter-provider'],
    pick: { facet: 'filter-subtrack', param: 'subtrack' },
  },
  {
    path: '/pages/internships.html',
    held: '**/data/opportunities.json',
    rail: '#opp-filters',
    toggle: '#opp-filters-toggle',
    facets: ['opp-region', 'opp-type', 'opp-org'],
    pressable: ['opp-region', 'opp-type', 'opp-org'],
    pick: { facet: 'opp-region', param: 'region' },
  },
];

const COUNTED = /\(\d[\d,]*\)\s*$/;

const railState = (page: Page, board: Board) => page.evaluate(({ facets }) => facets.map((id) => {
  const el = document.getElementById(id) as HTMLSelectElement | null;
  const trigger = document.getElementById(`${id}-trigger`) as HTMLButtonElement | null;
  return {
    id,
    exists: !!el,
    disabled: el ? el.disabled : null,
    pending: el ? el.hasAttribute('data-facet-pending') : null,
    options: el ? Array.prototype.map.call(el.options, (o: HTMLOptionElement) => (o.textContent || '').trim()) : [],
    trigger: !!trigger,
    triggerDisabled: trigger ? trigger.disabled : null,
  };
}), { facets: board.facets });

/* THE INVARIANT, WITHOUT KNOWING ANY OF THE IDS OR THE MARKERS.
   A press can only land on an option that is on the page at the moment of the press. So the question
   asked of every select in the rail is: was any option it offered while the data was still arriving
   an option that is not there afterwards, in the same words? If it was pressable and offered one, a
   reader could have chosen a filter that does not exist. That is the fault, stated without reference
   to how these pages happen to fix it, so a facet added later is covered by naming nothing. */
const railOptions = (page: Page, board: Board) => page.evaluate(({ rail }) => {
  const host = document.querySelector(rail);
  if (!host) return [] as { id: string, disabled: boolean, options: string[] }[];
  return Array.prototype.map.call(host.querySelectorAll('select'), (el: HTMLSelectElement) => ({
    id: el.id || '(a select with no id)',
    disabled: el.disabled,
    options: Array.prototype.map.call(el.options, (o: HTMLOptionElement) => (o.textContent || '').trim()),
  }));
}, { rail: board.rail });

/* A PRESS THAT NEEDS NO ACTIONABILITY CLOCK.
 *
 * The press used to be `click({ force: true, timeout: 2000 })`. Force skips the enabled check -
 * which is the point here, the control is disabled on purpose while its list is a sketch - but
 * Playwright still scrolls the control into view first, and that wait wants the element's box to
 * stop moving. On a busy runner the box keeps moving while the catalogue arrives: measured on
 * 2026-12-29 the call log stopped at "scrolling into view if needed" and the press never landed,
 * reported as a two-second click timeout naming the button's disabled state, which was never the
 * obstacle.
 *
 * A pointer at the control's own box is the press a reader makes, and it asks the page for
 * nothing: no scroll, no stability, no enabled check. What it needs is the control to be on the
 * page, which is a condition - the wait below ends when the control is there - rather than a
 * budget for how fast this machine should be. */
const press = async (page: Page, locator: Locator) => {
  await locator.waitFor({ state: 'visible' });
  /* Where the control is, not where the page thinks it should be once it has stopped moving:
     bringing it into view is a scroll, not a wait, and the box is read after it. */
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  const box = await locator.boundingBox();
  if (!box) throw new Error('the control has no box to press');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

/* Options a press could have landed on that the finished list does not hold. */
const phantomsPressed = (
  during: { id: string, disabled: boolean, options: string[] }[],
  after: { id: string, disabled: boolean, options: string[] }[],
) => during.flatMap((facet) => {
  if (facet.disabled) return [];
  const finished = (after.find((f) => f.id === facet.id) || { options: [] as string[] }).options;
  return facet.options
    .filter((label) => !finished.includes(label))
    .map((label) => `${facet.id}: "${label}"`);
});

for (const board of BOARDS) {
  test(`${board.path}: the rail cannot be filtered with an option that is not the real one`, async ({ page }) => {
    /* Hold the page's own data read. Everything else - the page, its stylesheets, its first rows -
       lands normally, so what is held is exactly the moment the facet lists are counted from. */
    let release = () => {};
    const released = new Promise<void>((resolve) => { release = resolve; });
    let asked = false;
    await page.route(board.held, async (route) => {
      asked = true;
      await released;
      await route.continue();
    });

    await page.goto(board.path);

    /* The rail opens on load at 1100 and above now, which is the filter default he asked for, so the
       press is only for the widths where it still arrives folded: pressing an open rail closed it. */
    const fold = page.locator(board.toggle);
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');

    /* Every trigger exists, because the menu is attached at DOMContentLoaded; none of them answers. */
    for (const id of board.pressable) await page.waitForSelector(`#${id}-trigger`, { state: 'attached' });

    const pending = await railState(page, board);
    for (const facet of pending) {
      expect(facet.exists, `${facet.id} is on the page`).toBe(true);
      expect(facet.disabled, `${facet.id} holds placeholder options, so its select is disabled`).toBe(true);
      expect(facet.pending, `${facet.id} still declares itself pending`).toBe(true);
      if (board.pressable.includes(facet.id)) {
        expect(facet.trigger, `${facet.id} has a menu trigger`).toBe(true);
        expect(facet.triggerDisabled, `${facet.id}'s trigger cannot answer a press`).toBe(true);
      }
    }
    /* The rail says it is not finished rather than looking finished and refusing. */
    await expect(page.locator(board.rail)).toHaveAttribute('aria-busy', 'true');
    const duringWindow = await railOptions(page, board);

    /* A press, made the way a reader makes one: on the control, while it is showing the sketch. A
       disabled button swallows the click, so nothing opens and nothing is applied. */
    for (const id of board.pressable) {
      const trigger = page.locator(`#${id}-trigger`);
      await press(page, trigger);
      await expect(trigger, `${id} does not open while its list is a sketch`).toHaveAttribute('aria-expanded', 'false');
      const panel = page.locator(`#${await trigger.getAttribute('aria-controls')}`);
      await expect(panel, `${id}'s panel stayed shut`).not.toBeVisible();
    }
    expect(await page.evaluate(() => location.search), 'no press wrote a filter into the address')
      .not.toContain(`${board.pick.param}=`);
    expect(await page.evaluate((id) => (document.getElementById(id) as HTMLSelectElement).value, board.pick.facet),
      'no press changed the facet').toBe('all');

    /* Now the data arrives, which is the only thing that was missing. */
    expect(asked, `the held read was ${board.held}`).toBe(true);
    release();

    await expect(page.locator(`${board.rail} select[data-facet-pending]`)).toHaveCount(0, { timeout: 45000 });
    await expect(page.locator(board.rail)).not.toHaveAttribute('aria-busy', 'true');

    const real = await railState(page, board);
    /* THE WORDS DO NOT CHANGE WHEN THE COUNTS ARRIVE. The "all" row is the facet's default and it is
       on screen the whole time, so a reader watching the rail settle must not see it reworded: the
       sketch was written in one case and the counted list in another, and a default that renames
       itself mid-load is the rail telling the reader something changed when only a number did. */
    for (const facet of real) {
      const before = pending.find((f) => f.id === facet.id);
      expect(before && before.options[0], `${facet.id}'s default row reads the same before and after`)
        .toBe(facet.options[0]);
    }
    for (const facet of real) {
      expect(facet.disabled, `${facet.id} is pressable once its list is real`).toBe(false);
      if (board.pressable.includes(facet.id)) {
        expect(facet.triggerDisabled, `${facet.id}'s trigger is pressable once its list is real`).toBe(false);
        /* The list is the counted one: every row but the facet's own "all" says what it returns. */
        const uncounted = facet.options.slice(1).filter((t) => !COUNTED.test(t));
        expect(uncounted, `${facet.id} prints a count beside every option`).toEqual([]);
      }
    }
    /* Nothing a press could have landed on while the data was arriving is missing from the finished
       rail. This is the assertion that fails if a facet goes back to being pressable over its
       sketch: the sketch's twenty-three sub-tracks are not the finished list's one hundred and ten,
       and four regions are not one hundred and forty-six. */
    expect(phantomsPressed(duringWindow, await railOptions(page, board)),
      'a facet offered an option that is not in its finished list').toEqual([]);

    /* And a press now does what it says: the option is applied, and it is still applied after the
       list has had its chance to be rebuilt under the reader's hand. */
    const trigger = page.locator(`#${board.pick.facet}-trigger`);
    await press(page, trigger);
    const rows = page.locator('.hyt-menu-item');
    await expect(rows.first()).toBeVisible();
    const labels = await rows.allTextContents();
    const which = labels.findIndex((text) => !/^all/i.test(text.trim()));
    expect(which, 'the real list offers a bucket to pick').toBeGreaterThan(0);
    const promised = labels[which].trim();
    await rows.nth(which).click();
    await expect(trigger).toContainText(promised.replace(COUNTED, '').trim());

    /* Read the address the way the page writes it: a value with a space in it arrives encoded, so
       the comparison is between the parameter's value and the control's value, not two strings. */
    const read = () => page.evaluate(({ id, param }) => {
      const el = document.getElementById(id) as HTMLSelectElement;
      return { value: el.value, param: new URLSearchParams(location.search).get(param) };
    }, { id: board.pick.facet, param: board.pick.param });

    const applied = await read();
    expect(applied.value).not.toBe('all');
    expect(applied.param, 'the choice is in the address bar').toBe(applied.value);

    await page.waitForTimeout(1500);
    const later = await read();
    expect(later.value, 'the filter is not dropped by a rebuild after the press').toBe(applied.value);
    expect(later.param).toBe(applied.value);
  });
}
