import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(120_000);
test('walk the save-as-a-file flow as him', async ({ page }) => {
  const email = 'save.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'S', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const notes = () => page.evaluate(() => Array.prototype.map.call(
    document.querySelectorAll('.hyt-rm-status, .hyt-rm-lede, #hyt-rm-file-note, #hyt-project-missing li, .hyt-project-checks li, .hyt-save-state, #hyt-rm-plan-note'),
    (e: Element) => ({ cls: e.className || e.id, text: (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 140) }))
    .filter((n: any) => n.text));

  /* 1. name a project and press Create, as he did */
  await page.locator('#hyt-project-new').click();
  await page.locator('#hyt-project-name').fill('My saved plan');
  await page.locator('#hyt-project-create').click();
  await page.waitForTimeout(1200);
  console.log('AFTER CREATE ' + JSON.stringify(await notes()));

  /* 2. choose the track afterwards, which is when he said he ended up with two texts */
  const select = page.locator('#hyt-rm-track');
  const opts = await select.locator('option').evaluateAll((els: Element[]) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  await select.selectOption(opts[0]);
  await page.waitForTimeout(1500);
  console.log('AFTER TRACK ' + JSON.stringify(await notes()));
  await page.screenshot({ path: shot('save-flow-after-track.png') });

  /* 3. save the plan as a file: what does the page say afterwards */
  const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await page.locator('#hyt-rm-export').click();
  const got = await dl;
  await page.waitForTimeout(1200);
  console.log('AFTER EXPORT ' + JSON.stringify({ downloaded: !!got, name: got ? got.suggestedFilename() : null, notes: await notes() }));
  await page.screenshot({ path: shot('save-flow-after-export.png') });

  /* 4. reload: is it still asking to save */
  await page.reload();
  await page.waitForTimeout(2500);
  console.log('AFTER RELOAD ' + JSON.stringify(await notes()));
  await page.screenshot({ path: shot('save-flow-after-reload.png') });
});
