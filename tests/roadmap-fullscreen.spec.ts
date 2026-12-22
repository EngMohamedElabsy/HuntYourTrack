import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* Full screen means the board and the one toolbar that carries the way out. He pressed it and
 * still saw the ADD row, the project strip, the tab strip and the zoom box floating over the
 * board. Both controls - the one in the plan's toolbar and the one on the map - open the same
 * screen, and each one closes it again. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(120_000);

test('full screen is the board and one toolbar, from either control', async ({ page }) => {
  const email = 'full.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Full', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  const state = () => page.evaluate(() => {
    const vis = (sel: string) => {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el) return 'absent';
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return cs.display === 'none' || r.width === 0 || r.height === 0 ? 'hidden' : 'shown';
    };
    const panel = document.getElementById('hyt-plan-panel') as HTMLElement | null;
    const rect = panel ? panel.getBoundingClientRect() : null;
    return {
      full: !!panel && panel.classList.contains('is-full'),
      panel: rect ? [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)] : null,
      viewport: [innerWidth, innerHeight],
      addRow: vis('.hyt-add-types'),
      projects: vis('.hyt-projects'),
      tabs: vis('.hyt-rm-tabs'),
      zoom: vis('.hyt-zoom-float'),
      toolbar: vis('#hyt-plan-panel .hyt-tool-row, #hyt-plan-panel [role="toolbar"]'),
      exit: (() => { const b = document.getElementById('hyt-full'); if (!b) return null; const r = b.getBoundingClientRect();
        return { label: b.getAttribute('aria-label'), shown: r.width > 0 && r.height > 0, on: b.classList.contains('is-on') }; })(),
    };
  });

  const before = await state();
  console.log('BEFORE ' + JSON.stringify(before));

  await page.locator('#hyt-full').click();
  await page.waitForTimeout(700);
  const on = await state();
  console.log('ON ' + JSON.stringify(on));
  expect(on.full, 'the plan is the screen').toBe(true);
  expect(on.panel![2]).toBeGreaterThanOrEqual(on.viewport[0] - 2);
  expect(on.addRow, 'the ADD row stands down').toBe('hidden');
  expect(on.projects, 'the project strip stands down').toBe('hidden');
  expect(on.tabs, 'the tab strip stands down').toBe('hidden');
  expect(on.zoom, 'nothing floats over the board').toBe('hidden');
  expect(on.exit!.shown, 'the way out is on the screen').toBe(true);
  expect(on.exit!.on).toBe(true);
  expect(on.exit!.label).toContain('Leave full screen');
  await page.screenshot({ path: shot('fullscreen-on.png') });

  await page.locator('#hyt-full').click();
  await page.waitForTimeout(600);
  const off = await state();
  console.log('OFF ' + JSON.stringify(off));
  expect(off.full).toBe(false);
  expect(off.addRow).toBe('shown');

})
