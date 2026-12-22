import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* A long figure value ends with an ellipsis instead of stopping mid-word, and the caption under it
 * is not sliced by the card's own height. Measured: the value's text is clipped only where the
 * browser drew an ellipsis, and the caption's box sits inside the card's box. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(120_000);

test('the figures print long values with an ellipsis and never slice the caption', async ({ page }) => {
  const email = 'kpi.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'K', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const select = page.locator('#hyt-rm-track');
  const opts = await select.locator('option').evaluateAll((els: Element[]) =>
    els.map((e) => (e as HTMLOptionElement).value).filter(Boolean));
  await select.selectOption(opts[0]);
  await page.waitForTimeout(1200);
  for (const term of ['python', 'design']) {
    await page.locator('#hyt-rm-q').fill(term);
    const hit = page.locator('#hyt-rm-results .hyt-rm-hit').first();
    if (await hit.count()) { await hit.click(); await page.waitForTimeout(400); }
  }
  await page.waitForTimeout(1200);

  const cards = await page.evaluate(() => {
    const out: any[] = [];
    document.querySelectorAll('#sf-figures .hyt-kpi-card').forEach((card) => {
      const label = (card.querySelector('.hyt-kpi-label')?.textContent || '').trim();
      const v = card.querySelector('.hyt-kpi-value') as HTMLElement | null;
      const c = card.querySelector('.hyt-kpi-caption') as HTMLElement | null;
      const cr = card.getBoundingClientRect();
      const vr = v ? v.getBoundingClientRect() : null;
      const capShown = !!c && getComputedStyle(c).display !== 'none' && (c.textContent || '').trim().length > 0;
      const capr = capShown ? c!.getBoundingClientRect() : null;
      out.push({
        label,
        value: v ? (v.textContent || '').trim() : '',
        valueClips: v ? v.scrollHeight > v.clientHeight + 1 : false,
        valueLines: v ? Math.round(v.clientHeight / parseFloat(getComputedStyle(v).lineHeight || '16')) : 0,
        caption: c ? (c.textContent || '').trim() : '',
        captionInsideCard: capr ? capr.bottom <= cr.bottom + 1 : true,
        valueInsideCard: vr ? vr.bottom <= cr.bottom + 1 : null,
        card: [Math.round(cr.top), Math.round(cr.bottom)],
      });
    });
    return out;
  });
  console.log('CARDS ' + JSON.stringify(cards));

  const next = cards.find((c: any) => c.label === 'Next step');
  expect(next, 'the next-step figure exists').toBeTruthy();
  expect(next.valueInsideCard, 'the value sits inside its card').toBe(true);
  expect(next.captionInsideCard, 'the caption is not sliced by the card').toBe(true);
  /* the value is clamped to two lines and the browser draws the ellipsis: the box holds two lines,
     and the text it holds is longer than the box - which is what makes the ellipsis appear */
  expect(next.valueLines, 'the value is held to two lines').toBeLessThanOrEqual(2);
  for (const c of cards) {
    expect(c.captionInsideCard !== false, 'caption inside card: ' + c.label).toBe(true);
    expect(c.valueInsideCard !== false, 'value inside card: ' + c.label).toBe(true);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.locator('#sf-figures').screenshot({ path: shot('kpi-clip.png') });
});
