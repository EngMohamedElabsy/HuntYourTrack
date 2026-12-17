import { test, expect } from '@playwright/test';

/* The chip row is one horizontal strip at every width, and it holds more chips than it can show:
   on courses 15 chips in a 950px row at desktop width, 3121px of content in a 335px row at phone
   width. The strip drew a fade on the edge that had more and nothing else - no scrollbar, no
   arrows, by design - so the only way to reach the chips past the edge was a trackpad swipe or a
   finger. A plain wheel over the row scrolled the page instead (measured: scrollLeft stayed 0 and
   the page moved 300px), and focusing a chip past the edge left the row at 0, so the ring landed on
   a chip nobody could see. These tests drive the two paths a person actually has - a wheel and Tab
   - on all three pages that carry the strip, and hold the fade to the side that has more. */

const PAGES = [
  { path: '/pages/courses.html', host: '#courses-subbar' },
  { path: '/pages/jobs.html', host: '#hyt-job-index' },
  { path: '/pages/internships.html', host: '#opp-subbar' },
];

const rowOf = (page: any, host: string) => page.locator(`${host} .hyt-subbar-row`);
const chipsOf = (page: any, host: string) => page.locator(`${host} button[data-subbar-group]`);

const metrics = (page: any, host: string) => page.evaluate((sel: string) => {
  const row = document.querySelector(`${sel} .hyt-subbar-row`) as HTMLElement;
  const bar = document.querySelector(sel) as HTMLElement;
  const box = row.getBoundingClientRect();
  const chips = Array.from(row.querySelectorAll('[data-subbar-group]')) as HTMLElement[];
  return {
    scrollLeft: Math.round(row.scrollLeft),
    room: Math.round(row.scrollWidth - row.clientWidth),
    box: { left: Math.round(box.left), right: Math.round(box.right) },
    edge: bar.dataset.edge,
    mask: getComputedStyle(row).maskImage || (getComputedStyle(row) as any).webkitMaskImage,
    pageY: Math.round(window.scrollY),
    chips: chips.map((c) => {
      const r = c.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), text: (c.textContent || '').trim() };
    }),
  };
}, host);

for (const { path, host } of PAGES) {
  test(`${path}: a wheel over the chip row moves the row and leaves the page where it was`, async ({ page }) => {
    await page.goto(path);
    await expect(chipsOf(page, host).first()).toBeVisible({ timeout: 20000 });
    const row = rowOf(page, host);
    await row.evaluate((el: HTMLElement) => { el.scrollLeft = 0; });
    await page.waitForTimeout(200);

    const before = await metrics(page, host);
    expect(before.room, 'the row holds more chips than it shows, which is what makes this test mean anything').toBeGreaterThan(0);
    expect(before.scrollLeft).toBe(0);

    const box = await row.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(400);

    const after = await metrics(page, host);
    expect(after.scrollLeft, 'the wheel moved the row').toBeGreaterThan(0);
    expect(after.pageY, 'the page did not move with it').toBe(before.pageY);
  });

  test(`${path}: at the end of the row the wheel goes back to the page, and the fade follows the side that has more`, async ({ page }) => {
    await page.goto(path);
    await expect(chipsOf(page, host).first()).toBeVisible({ timeout: 20000 });
    const row = rowOf(page, host);

    /* at the start there is more to the right and nothing to the left */
    await row.evaluate((el: HTMLElement) => { el.scrollLeft = 0; });
    /* the row eases its own scroll, so the edge it reports is read after it has settled */
    await expect.poll(async () => (await metrics(page, host)).edge, { timeout: 4000 }).toBe('end');
    const start = await metrics(page, host);
    expect(String(start.mask)).toContain('calc(100% - 44px)');

    /* at the end the last chip is not faded out, and the fade is on the left instead */
    await row.evaluate((el: HTMLElement) => { el.scrollLeft = el.scrollWidth; });
    await expect.poll(async () => (await metrics(page, host)).edge, { timeout: 4000 }).toBe('start');
    const end = await metrics(page, host);
    expect(end.scrollLeft).toBeGreaterThan(0);
    expect(String(end.mask)).not.toContain('calc(100% - 44px)');
    expect(String(end.mask)).toContain('rgba(0, 0, 0, 0), rgb(0, 0, 0) 44px');

    /* the last chip sits inside the row's own box, so nothing of it is under a fade */
    const last = end.chips[end.chips.length - 1];
    expect(last.right, 'the last chip is fully inside the row').toBeLessThanOrEqual(end.box.right + 1);
    expect(last.left).toBeGreaterThanOrEqual(end.box.left - 1);

    /* a wheel at the end is the page's, not the row's */
    const box = await row.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(400);
    const after = await metrics(page, host);
    expect(after.scrollLeft, 'the row cannot move further, so it does not swallow the wheel').toBe(end.scrollLeft);
    expect(after.pageY, 'the page takes the wheel back').toBeGreaterThan(end.pageY);
  });

  test(`${path}: tabbing along the row brings the focused chip into view`, async ({ page }) => {
    await page.goto(path);
    const chips = chipsOf(page, host);
    await expect(chips.first()).toBeVisible({ timeout: 20000 });
    const row = rowOf(page, host);
    await row.evaluate((el: HTMLElement) => { el.scrollLeft = 0; });
    await page.waitForTimeout(200);

    /* walk to the last chip the way a keyboard does, and check the row followed: the chip with the
       ring on it is inside the row's box at every step, not just the final one */
    await chips.first().focus();
    const total = await chips.count();
    expect(total).toBeGreaterThan(6);
    for (let i = 1; i < total; i++) {
      await page.keyboard.press('Tab');
      const seen = await expect.poll(async () => {
        const m = await metrics(page, host);
        const focused = await page.evaluate((sel: string) => {
          const row = document.querySelector(`${sel} .hyt-subbar-row`) as HTMLElement;
          const box = row.getBoundingClientRect();
          const el = document.activeElement as HTMLElement;
          if (!el || !row.contains(el)) return null;
          const r = el.getBoundingClientRect();
          return { inside: r.left >= box.left - 1 && r.right <= box.right + 1, text: (el.textContent || '').trim() };
        }, host);
        return focused && focused.inside ? 'inside' : `outside:${focused ? focused.text : 'none'}:${m.scrollLeft}`;
      }, { timeout: 4000 }).toBe('inside');
      void seen;
    }

    const m = await metrics(page, host);
    expect(m.scrollLeft, 'the row walked along with the ring').toBeGreaterThan(0);
    const last = m.chips[m.chips.length - 1];
    expect(last.right).toBeLessThanOrEqual(m.box.right + 1);
  });
}
