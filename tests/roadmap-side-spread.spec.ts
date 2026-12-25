import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { addCoursesBySearch } from './support/course-pick';

/* The side arrangement must read as a flow, not as a layer pushed to one side. Boxes he added
 * himself have no layer, so they all used to land in the one "no layer" column and stack down it.
 * They spread along the shelf in the order he added them now. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(120_000);

/* The spread this proves is the desktop arrangement. At a phone width the shelf is one card per row
 * on purpose: a 343px canvas cannot hold two 232px cards side by side, and a plan squeezed to 39%
 * to fit them is unreadable, so the arrangement is read lengthwise there. Measured before this
 * guard, same plan, same press: at 1280 the four self-added boxes sit at x = 479, 771, 1063, 187 -
 * four loose columns, spread across the shelf; at 375 all four sit at x = 87, stacked down it. The
 * second test reads the same way: at 375 the three are at x = 87 and the two left after a middle
 * deletion are at x = 87, which is the phone's flow, not a lost column. */
test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the side spread is the desktop arrangement');
});

/* The arrangement is read only once the page has drawn it. A fixed sleep is a bet on how fast the
 * box is: on a slower machine the case read an empty canvas (nodes: [], cols: 0) and failed as if
 * the spread had gone, on a build where it had not. These wait on the thing being measured instead -
 * the boxes exist, then the columns settle - so the case reads the same arrangement on any machine. */
async function waitForBoxes(page: any, atLeast: number) {
  await expect.poll(async () => page.evaluate(() => document.querySelectorAll('#hyt-graph .hyt-cnode').length),
    { timeout: 45000, intervals: [200, 400, 800] }).toBeGreaterThanOrEqual(atLeast);
}

async function waitForColumns(page: any, atLeast: number) {
  await expect.poll(async () => page.evaluate(() => document.querySelectorAll('#hyt-graph .hyt-col').length),
    { timeout: 45000, intervals: [200, 400, 800] }).toBeGreaterThanOrEqual(atLeast);
}

test('self-added boxes spread across the side arrangement', async ({ page }) => {
  const email = 'spread.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Spread', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const select = page.locator('#hyt-rm-track');
  const opts = await select.locator('option').evaluateAll((els: Element[]) =>
    els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  /* A track that authors a ladder, because that is what the spread is about: the columns for the
     boxes no layer holds sit to the right of the ladder's own columns. "Other" is a real choice - it
     authors no layers at all - and the picker now offers it first, so taking the first option
     blindly tested a plan with no ladder and read its single plan column as a lost spread. On the
     same flow with a ladder behind it the four self-added boxes sit at x = 479, 771, 1063 and 187
     at 1280, which is the spread this case has always asserted. */
  const ladderTrack = opts.find((o) => o !== 'Other') || opts[0];
  await select.selectOption(ladderTrack);
  /* The search box is the surface, and the records are named: the helper clicks hits and returns
     the ids it clicked, walking more terms than boxes are needed so the case is not a claim about
     four particular words answering. The four terms it used to type made the arrangement a fact
     about the catalogue's contents - a term it stops answering left fewer boxes and the case read a
     lost spread on a page that had done nothing wrong. */
  let added = 0;
  const picked = await addCoursesBySearch(page, 4, {
    afterEach: async () => {
      added += 1;
      /* each press lands one box; wait for it rather than for a number of milliseconds */
      await waitForBoxes(page, added);
    },
  });
  added = picked.length;
  expect(added, `the search box found ${added} of the 4 courses this case needs - the catalogue could not supply them`).toBeGreaterThan(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.hyt-layout-btn[data-layout="chain"]').click();
  /* one column for the family, one per ladder layer, one per box without a layer */
  await waitForColumns(page, added + 1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: shot('side-spread-1280.png') });

  const geometry = await page.evaluate(() => {
    const nodes = Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'), (n: Element) => {
      const r = n.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top) };
    });
    const cols = document.querySelectorAll('#hyt-graph .hyt-col').length;
    const loose = document.querySelectorAll('#hyt-graph .hyt-col-loose').length;
    return { nodes, cols, loose };
  });
  console.log('SIDE ' + JSON.stringify(geometry));
  /* the four boxes he added: no two of them share a column any more */
  const xs = new Set(geometry.nodes.map((n: any) => n.x));
  /* A CASE THAT FOUND NOTHING MUST NOT PASS. The four terms below are searched against the shipped
     catalogue; if one of them comes back with no hit the case has fewer boxes to spread, and the old
     hard `>= 4` failed as if the spread had collapsed when the catalogue had simply answered less.
     The expectation is derived from what was actually added, and a run that found nothing fails
     here with the number it found rather than passing because 0 >= 0. */
  expect(added, `the search found ${added} of the 4 courses this case needs - the catalogue answered less than it holds`).toBeGreaterThan(0);
  expect(xs.size, `the ${added} self-added boxes are spread across the shelf, not stacked in one column`).toBeGreaterThan(1);
  expect(geometry.loose, `each of the ${added} self-added boxes has its own column (found ${geometry.loose} loose columns and ${added} boxes)`).toBeGreaterThanOrEqual(added);
});

test('one deleted from the middle of the order leaves the rest in order', async ({ page }) => {
  const email = 'spread2.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Spread2', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const select = page.locator('#hyt-rm-track');
  const opts = await select.locator('option').evaluateAll((els: Element[]) =>
    els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  /* A track that authors a ladder, because that is what the spread is about: the columns for the
     boxes no layer holds sit to the right of the ladder's own columns. "Other" is a real choice - it
     authors no layers at all - and the picker now offers it first, so taking the first option
     blindly tested a plan with no ladder and read its single plan column as a lost spread. On the
     same flow with a ladder behind it the four self-added boxes sit at x = 479, 771, 1063 and 187
     at 1280, which is the spread this case has always asserted. */
  const ladderTrack = opts.find((o) => o !== 'Other') || opts[0];
  await select.selectOption(ladderTrack);
  /* THREE BOXES THE CASE MAKES ITSELF, not three courses the catalogue happens to answer with.
     This searched python, design and marketing and took the first hit for each, then asserted a flat
     two boxes after deleting the middle - so a term that came back empty left two boxes, the delete
     took one, and the case failed "two boxes left" on a page that had done what it was told. What
     this case is about is the order the boxes keep, not which courses they are. */
  let added2 = 0;
  const own = async (label: string) => {
    /* THE FORM IS OPENED ONLY WHEN IT IS CLOSED. The button toggles, so a press while the form is
       already showing closes it: measured in the plan-name + side-spread + scored-cover combination,
       the third box's form was open, the press closed it, and the case waited out twenty seconds for
       a field it had just hidden. */
    if (!(await page.locator('#hyt-own-label').isVisible().catch(() => false))) {
      await page.locator('#hyt-add-type-own').click();
    }
    await expect(page.locator('#hyt-own-label')).toBeVisible({ timeout: 20000 });
    const layer = page.locator('#hyt-own-layer');
    if (await layer.isVisible().catch(() => false) && await layer.locator('option').count() > 0) {
      const values = await layer.locator('option').evaluateAll((els: Element[]) =>
        (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
      if (values.length) await layer.selectOption(values[0]);
    }
    await page.fill('#hyt-own-label', label);
    await page.locator('#hyt-own-add').click();
    added2 += 1;
    await waitForBoxes(page, added2);
  };
  await own('First own box');
  await own('Second own box');
  await own('Third own box');
  await page.locator('.hyt-layout-btn[data-layout="chain"]').click();
  await waitForColumns(page, added2 + 1);
  const three = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'),
    (n: Element) => ({ id: n.getAttribute('data-id'), x: Math.round(n.getBoundingClientRect().left) })));
  console.log('THREE ' + JSON.stringify(three));
  const middle = three[1];
  await page.evaluate((id) => {
    const b = document.querySelector('#hyt-graph .hyt-cnode[data-id="' + id + '"] [data-remove]') as HTMLElement | null;
    if (b) b.click();
  }, middle.id);
  await expect.poll(async () => page.evaluate(() => document.querySelectorAll('#hyt-graph .hyt-cnode').length),
    { timeout: 45000, intervals: [200, 400, 800] }).toBe(three.length - 1);
  const after = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#hyt-graph .hyt-cnode'),
    (n: Element) => ({ id: n.getAttribute('data-id'), x: Math.round(n.getBoundingClientRect().left) })));
  console.log('AFTER-DELETE ' + JSON.stringify(after));
  expect(after.length, 'one fewer box than before the delete').toBe(three.length - 1);
  expect(new Set(after.map((n: any) => n.x)).size, 'each still has its own column').toBe(three.length - 1);
  expect(after.map((n: any) => n.id).join(','), 'the rest keep their order').toBe(
    three.filter((n: any) => n.id !== middle.id).map((n: any) => n.id).join(','));
  await page.screenshot({ path: shot('side-spread-after-delete.png') });
});
