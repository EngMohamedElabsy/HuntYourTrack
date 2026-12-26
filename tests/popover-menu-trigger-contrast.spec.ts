import { test, expect, Page } from '@playwright/test';

/* An open menu dims its trigger, because the trigger and the open list both show the current value
   and dimming settles which of the two is live. Dimming is still text, so it still has to hold the
   4.5:1 body minimum: an earlier cut of this dimming used 0.55, which composited to 3.99:1 on white
   and was under it. This spec pins both halves - that the trigger is dimmed at all, and that the
   value it still shows is readable.

   Measured, not asserted from a token: the trigger's painted colour is composited over its own
   background at the opacity the browser reports, and the WCAG ratio is computed from that. */

const ratio = (page: Page) => page.evaluate(() => {
  const trigger = document.querySelector('.hyt-menu-trigger[aria-expanded="true"]');
  if (!trigger) return null;
  const cs = getComputedStyle(trigger);
  const parse = (s: string) => (s.match(/[\d.]+/g) || []).map(Number);
  const [r, g, b] = parse(cs.color);
  const alpha = parseFloat(cs.opacity);
  // the nearest opaque background behind the trigger
  let el: Element | null = trigger;
  let bg = [255, 255, 255];
  while (el) {
    const c = getComputedStyle(el).backgroundColor;
    const nums = parse(c);
    const a = nums.length > 3 ? nums[3] : 1;
    if (a > 0.95) { bg = nums.slice(0, 3); break; }
    el = el.parentElement;
  }
  // paint the text at its opacity over that background, then measure
  const comp = [r, g, b].map((v, i) => v * alpha + bg[i] * (1 - alpha));
  const lum = (c: number[]) => {
    const f = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  };
  const L1 = lum(comp), L2 = lum(bg);
  const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
  return { opacity: alpha, text: comp.map((v) => Math.round(v)), bg, ratio: Math.round(ratio * 100) / 100 };
});

for (const theme of ['light', 'dark']) {
  test(`an open menu trigger holds the 4.5:1 minimum (${theme})`, async ({ page }) => {
    await page.goto('/pages/courses.html');
    await page.waitForTimeout(2500);
    if (theme === 'dark') {
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.waitForTimeout(400);
    }

    const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
    /* Press only when the button says the rail is shut: the rail opens on load at 1100 and above now, which is the filter default he asked for, so a
     press here closed it and this step then waited for an open the press had taken away. */
    if (await fold.isVisible().catch(() => false) && (await fold.getAttribute('aria-expanded')) !== 'true') {
      await fold.click({ force: true });
      await page.waitForTimeout(400);
    }

    const trigger = page.locator('.hyt-menu-trigger').filter({ hasText: /Region/i }).first();
    await trigger.click({ force: true });
    await page.waitForTimeout(500);

    const m = await ratio(page);
    // eslint-disable-next-line no-console
    console.log(`CONTRAST ${theme} ${JSON.stringify(m)}`);
    expect(m, 'a trigger is open, so one is dimmed').not.toBeNull();
    expect(m!.opacity, `the open trigger is dimmed, so the live value reads as one of the two: ${JSON.stringify(m)}`).toBeLessThan(1);
    expect(m!.ratio, `and it still holds the 4.5:1 body minimum: ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(4.5);
  });
}
