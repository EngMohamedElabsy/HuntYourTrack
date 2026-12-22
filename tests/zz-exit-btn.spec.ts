import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(90_000);
test('the way out of full screen is whole on a phone', async ({ page }) => {
  const email = 'exit.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'E', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
  await page.locator('#hyt-full').click();
  await page.waitForTimeout(800);
  const m = await page.evaluate(() => {
    const b = document.getElementById('hyt-full') as HTMLElement;
    const bar = document.querySelector('#hyt-plan-panel .hyt-tools-bar') as HTMLElement;
    const label = b.querySelector('.hyt-full-label') as HTMLElement | null;
    const br = b.getBoundingClientRect(), barr = bar.getBoundingClientRect();
    const lr = label ? label.getBoundingClientRect() : null;
    return {
      vw: innerWidth, barRows: Math.round(barr.height), barScroll: Math.round(bar.scrollLeft),
      btn: [Math.round(br.left), Math.round(br.right), Math.round(br.width), Math.round(br.height)],
      clipped: br.right > innerWidth + 1 || br.left < -1,
      overflows: b.scrollWidth > b.clientWidth + 1,
      labelShown: label ? getComputedStyle(label).display !== 'none' : false,
      labelFits: lr ? (lr.right <= br.right + 1 && lr.bottom <= br.bottom + 1 && lr.height < br.height) : null,
      aria: b.getAttribute('aria-label'),
    };
  });
  console.log('EXIT ' + JSON.stringify(m));
  expect(m.clipped, 'the way out is on the screen').toBe(false);
  expect(m.overflows, 'the label is not cut').toBe(false);
  if (m.labelShown) expect(m.labelFits, 'the label sits inside the button').toBe(true);
  expect(m.aria).toContain('Leave full screen');
  const bar = page.locator('#hyt-plan-panel .hyt-tools-bar');
  await bar.screenshot({ path: shot('fullscreen-toolbar-375.png') });
});
