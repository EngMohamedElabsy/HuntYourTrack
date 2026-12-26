import { test, expect } from '@playwright/test';

/* An element carrying the hidden attribute must not be on screen.
 *
 * That sounds like a tautology and it was not: .hyt-facet-check draws itself with display: grid and
 * the student directory's controls with display: flex, and either one beats the browser's own rule
 * for [hidden]. Setting the attribute hid nothing, the box stayed painted, and every count of
 * hidden things agreed with itself. Both were found by reading a screenshot, which is a poor way to
 * find a fault that a single assertion can hold.
 *
 * So the base stylesheet states that the attribute wins, and this spec asks the only question that
 * matters on every page: is anything carrying hidden actually painted. It runs at both projects and
 * drives the toggles that hide things, because a page that is clean at rest can go wrong the moment
 * something is hidden for real.
 */

const PAGES = [
  '/index.html',
  '/pages/courses.html',
  '/pages/internships.html',
  '/pages/jobs.html',
  '/pages/providers.html',
  '/pages/search.html',
  '/pages/students.html',
  '/pages/details.html',
];

/* painted-but-hidden, read from the frame rather than from the attribute */
const offenders = (page: any) => page.evaluate(() => {
  const out: any[] = [];
  for (const el of Array.from(document.querySelectorAll('[hidden]'))) {
    const cs = getComputedStyle(el as Element);
    if (cs.display === 'none') continue;
    const r = (el as Element).getBoundingClientRect();
    if (r.height < 1 || r.width < 1) continue;
    out.push({ tag: el.tagName.toLowerCase(), id: (el as HTMLElement).id || '', cls: String((el as HTMLElement).className).slice(0, 40), display: cs.display });
  }
  return out;
});

for (const path of PAGES) {
  test(`${path}: nothing carrying hidden is painted`, async ({ page }) => {
    await page.goto(path);
    await page.waitForTimeout(2500);
    expect(await offenders(page), `${path} at rest`).toEqual([]);

    /* drive the controls that hide things: the rail at phone width, a chip, and any find box */
    await page.getByRole('button', { name: /^filters$/i }).first().click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(300);
    await page.locator('.hyt-subbar-chip').nth(1).click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(800);
    /* the provider section is one row until it is opened, and its body carries hidden while it is
       shut - so the find box is reachable only after the press, and the press is worth making here:
       it is the control that hides the most on this page */
    const head = page.locator('button.hyt-facet-head[aria-controls="search-facet-body-provider"]');
    if (await head.isVisible().catch(() => false)) await head.click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(300);
    const find = page.locator('[data-facet-find="provider"] input');
    if (await find.count() && await find.first().isVisible().catch(() => false)) {
      await find.fill('harvard');
      await page.waitForTimeout(400);
    }
    expect(await offenders(page), `${path} after driving`).toEqual([]);
  });
}
