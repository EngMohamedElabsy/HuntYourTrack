import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* Item 2: the arrange control lays the boxes out to fit the whole screen. This holds the fill -
 * after arranging, the plan occupies its board and the cards keep their size - and prints the
 * geometry the layout has to work with, because the first three attempts laid out against the
 * wrong rectangle.
 *
 * The zoom assertion is the point of it: Arrange repositions, it does not scale. On a phone the
 * arrangement is already one card per row, so there is nothing a zoom could add - the board grows
 * and the page scrolls instead. Measured at 375 before the fix: the column was placed with a side
 * pad that pushed it 35px past the board, the width fit scaled the plan to 83%, and the card's own
 * text came out smaller than every other label on the page. It now measures 1.0 and the cards keep
 * their 288px width. At 1280 the same rule holds: only a card genuinely wider than the board is
 * allowed to shrink the view. */

const SITE = process.env.ROADMAP_ARRANGE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const TRACK = 'data-ai';
const STEPS = ['step:data-ai:1:1', 'step:data-ai:1:2', 'step:data-ai:2:1'];

test.setTimeout(90_000);

for (const viewport of [{ width: 1280, height: 900, tag: '1280' }, { width: 375, height: 812, tag: '375' }]) {
  test('arrange fills the board at ' + viewport.tag, async ({ browser }) => {
    const email = 'fill.' + viewport.tag + '.' + Date.now() + '@example.com';
    const reg = await fetch(API + '/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name: 'Fill Student', role: 'student', password: DEMO_PASSWORD }),
    });
    expect(reg.ok).toBe(true);
    const token = (await reg.json()).token as string;
    const created = await fetch(API + '/roadmap/projects', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Fill plan', track: TRACK,
        roadmap: {
          ids: STEPS, track: TRACK, layout: 'canvas',
          pos: { [STEPS[0]]: { x: 40, y: 40 }, [STEPS[1]]: { x: 640, y: 420 }, [STEPS[2]]: { x: 260, y: 700 } },
          edges: [{ id: 'e1', from: STEPS[0], to: STEPS[1], rel: '', chain: true }],
        },
      }),
    });
    expect(created.status).toBe(201);

    const ctx = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.text().indexOf('GEOM') === 0) console.log(m.text()); });
    await signIn(page, email, { origin: SITE });
    await page.goto(SITE + '/pages/roadmap.html');
    for (const id of STEPS) await expect(page.locator('.hyt-cnode[data-id="' + id + '"]')).toBeVisible({ timeout: 25000 });

    const spread = () => page.evaluate((ids: string[]) => {
      const cv = document.getElementById('hyt-graph');
      if (!cv) return null;
      const box = cv.getBoundingClientRect();
      const rects = ids.map((id) => {
        const el = document.querySelector('.hyt-cnode[data-id="' + id + '"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { l: r.left - box.left, t: r.top - box.top, r: r.right - box.left, b: r.bottom - box.top };
      }).filter(Boolean) as any[];
      return {
        w: box.width, h: box.height, rects,
        width: Math.max(...rects.map((x) => x.r)) - Math.min(...rects.map((x) => x.l)),
        height: Math.max(...rects.map((x) => x.b)) - Math.min(...rects.map((x) => x.t)),
      };
    }, STEPS);

    const before = await spread();
    expect(before, 'the board is drawn').toBeTruthy();
    await page.locator('#hyt-tidy').click();
    /* pressed three times on the same plan: the same fraction three times, or it does not land */
    const runs: string[] = [];
    for (let i = 0; i < 3; i++) {
      await page.locator('#hyt-tidy').click();
      await page.waitForTimeout(300);
      const s3 = await spread();
      runs.push((s3!.width / s3!.w).toFixed(3) + '/' + (s3!.height / s3!.h).toFixed(3));
    }
    console.log('RUNS ' + viewport.tag + ' ' + runs.join(' '));
    expect(new Set(runs).size, 'the same plan arranges to the same fraction every time').toBe(1);
    await expect.poll(async () => JSON.stringify((await spread())!.rects.map((r: any) => [Math.round(r.l), Math.round(r.t)])), { timeout: 15000 })
      .not.toBe(JSON.stringify(before!.rects.map((r: any) => [Math.round(r.l), Math.round(r.t)])));
    const after = await spread();
    const zoom = await page.evaluate(() => (window as any).HYT_ROADMAP.state.view.k);
    const fillX = after!.width / after!.w, fillY = after!.height / after!.h;
    console.log('FILL ' + viewport.tag + ' x=' + fillX.toFixed(3) + ' y=' + fillY.toFixed(3) + ' k=' + zoom);
    /* the phone is the half that is fixed: one card per row at 100%, filling the height */
    expect(zoom, 'the cards are not shrunk to fit').toBeGreaterThanOrEqual(0.99);
    expect(Math.max(fillX, fillY), 'the plan occupies its board').toBeGreaterThan(0.85);
    for (const r of after!.rects) {
      expect(r.l, 'a box starts inside the board').toBeGreaterThanOrEqual(-2);
      expect(r.t, 'a box starts inside the board').toBeGreaterThanOrEqual(-2);
      expect(r.r, 'a box ends inside the board').toBeLessThanOrEqual(after!.w + 2);
      expect(r.b, 'a box ends inside the board').toBeLessThanOrEqual(after!.h + 2);
    }
    await page.locator('#hyt-graph').screenshot({ path: shot('fill-' + viewport.tag + '.png') });
    await ctx.close();
  });
}
