import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { namePlanIfAsked } from './support/roadmap-plan';

/* The other two controls that offer the first box: the band's "Add your first box" in Layers and
 * the one in the horizontal chain. Both had the dead-press shape the empty canvas had - they
 * focused a field inside a hidden panel - and both are held here the way a person presses them:
 * press, type, Add box, and read the request, the row and the card in one session. */

const SITE = process.env.ROADMAP_BAND_CTA_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(90_000);

for (const shape of ['layers', 'chain']) {
  test('the ' + shape + ' band creates the first box from its own button', async ({ page }) => {
    const email = 'band.' + shape + '.' + Date.now() + '@example.com';
    const reg = await fetch(API + '/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name: 'Band Student', role: 'student', password: DEMO_PASSWORD }),
    });
    expect(reg.ok).toBe(true);
    const token = (await reg.json()).token as string;

    /* An empty plan. In Layers a track WITH a ladder offers the ladder instead of a first box, so
       the band's own "Add your first box" is the notice band a ladderless track draws; the chain
       draws its band for the ladder track. Both are exercised. */
    const track = shape === 'layers' ? 'layer-1' : 'data-ai';
    const created = await fetch(API + '/roadmap/projects', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Empty ' + shape, track: track, roadmap: { ids: [], track: track, layout: shape } }),
    });
    expect(created.status).toBe(201);

    await signIn(page, email, { origin: SITE });
    await page.goto(SITE + '/pages/roadmap.html');
    const cta = page.locator('#hyt-graph').getByRole('button', { name: 'Add your first box' }).first();
    await expect(cta).toBeVisible({ timeout: 25000 });
    await cta.click();

    const label = page.locator('#hyt-own-label');
    await expect(label).toBeVisible();
    await expect(label).toBeFocused();
    /* Armed before the press, because the two bands reach the write by different routes: a plan
       the page is holding with no name keeps the box and opens the naming form, and the write is
       the one Create sends; a plan that already has a name writes on the press itself. Either way
       one PUT has to reach the account. */
    const pushed = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/roadmap'), { timeout: 20000 });
    await label.fill('First box from the ' + shape + ' band');
    await page.locator('#hyt-own-add').click();
    await namePlanIfAsked(page, 'Band ' + shape + ' plan');
    expect((await pushed).ok(), 'the save reached the account').toBe(true);

    await expect.poll(async () => page.locator('#hyt-graph .hyt-cnode').count(), { timeout: 15000 }).toBe(1);
    const row = await (await fetch(API + '/roadmap', { headers: { Authorization: 'Bearer ' + token } })).json();
    expect(row.roadmap.ids.length, 'the plan holds the box').toBe(1);
    await page.screenshot({ path: shot('band-cta-' + shape + '.png') });
  });
}
