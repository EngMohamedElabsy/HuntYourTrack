
import { test, expect, Page, Download } from '@playwright/test';
import fs from 'node:fs';

/* The plan is a file a student can keep.
 *
 * His words: a drawing must export to a JSON file he can keep, saving must need no account, and a
 * change or a conversion must travel with it. This spec is that sentence made checkable, and it is
 * deliberately signed OUT: the whole round trip runs in a browser with no account behind it, so a
 * regression that starts depending on the server shows up here instead of in a demo.
 */

const PLAN_KEY = 'hyt_roadmap_v2';

type Snapshot = { ids: string[]; pos: Record<string, { x: number; y: number }>; layout: string };

async function snapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP;
    const s = g.state;
    const pos: Record<string, { x: number; y: number }> = {};
    Object.keys(s.pos || {}).forEach((k) => { pos[k] = { x: Math.round(s.pos[k].x), y: Math.round(s.pos[k].y) }; });
    return { ids: s.ids.slice(), pos, layout: s.layout };
  });
}

async function addCourse(page: Page, query: string) {
  await page.fill('#hyt-rm-q', query);
  await page.waitForTimeout(1200);
  await expect(page.locator('#hyt-rm-results .hyt-rm-hit').first()).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => {
    const hit = document.querySelector('#hyt-rm-results .hyt-rm-hit') as HTMLElement | null;
    if (hit) hit.click();
  });
  await page.waitForTimeout(900);
}

test('a plan exported signed out comes back with its boxes where they were', async ({ page }) => {
  await page.goto('/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-export')).toBeVisible({ timeout: 20000 });
  expect(await page.evaluate(() => !!localStorage.getItem('hyt_token'))).toBe(false);
  await addCourse(page, 'python');
  await addCourse(page, 'statistics');
  const before = await snapshot(page);
  expect(before.ids.length).toBe(2);

  const downloadP = page.waitForEvent('download', { timeout: 20000 });
  await page.evaluate(() => (document.getElementById('hyt-rm-export') as HTMLElement).click());
  const download: Download = await downloadP;
  expect(download.suggestedFilename()).toMatch(/^hyt-roadmap-.*\.json$/);
  const file = await download.path();
  const text = fs.readFileSync(file, 'utf8');
  const parsed = JSON.parse(text);
  expect(parsed.format).toBe('hyt_roadmap');
  expect(typeof parsed.version).toBe('number');
  expect(parsed.plan.ids.length).toBe(before.ids.length);
  expect(text.split('\n').length).toBeGreaterThan(10);

  await page.evaluate((key) => {
    Object.keys(localStorage).filter((k) => k.indexOf(key) === 0).forEach((k) => localStorage.removeItem(k));
  }, PLAN_KEY);
  await page.reload();
  await expect(page.locator('#hyt-rm-export')).toBeVisible({ timeout: 20000 });
  expect((await snapshot(page)).ids.length).toBe(0);
  await page.setInputFiles('#hyt-rm-import-file', file);
  await page.waitForTimeout(1500);
  const after = await snapshot(page);
  expect(after.ids).toEqual(before.ids);
  expect(after.pos).toEqual(before.pos);
  expect(after.layout).toBe(before.layout);
});
