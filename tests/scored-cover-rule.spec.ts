import { test, expect } from '@playwright/test';

/* A Coursera poster prints the course's rating and student count inside the picture. The build
   removes that line from the copies we serve and marks a copy `masked` only when the fill was
   verified clean; the card paints a scored cover only from a masked copy and falls to the plate
   when there is none.

   scripts/ci/verify-client-map.js proves the client map agrees with the data it copies. It cannot
   prove the renderer honours it, which is the failure this whole change exists to fix: the guard
   was in the file for two days and the next line undid it. These tests read the rendered card, not
   the map, so a renderer that ignores `masked` fails here. */

const XDP = /meta_images\/generated\/XDP\//i;

test.describe('a Coursera poster on a card', () => {
  test('is never painted, on any card in a grid', async ({ page }) => {
    await page.goto('/pages/courses.html?q=Cloud');
    await expect(page.locator('#courses-results-grid article.hyt-unified-card').first()).toBeVisible({ timeout: 30000 });
    const painted = await page.evaluate(() => [...document.querySelectorAll('#courses-results-grid article.hyt-unified-card img')]
      .map((img) => img.getAttribute('src') || ''));
    expect(painted.length).toBeGreaterThan(0);
    expect(painted.filter((src) => /meta_images\/generated\/XDP\//i.test(src))).toEqual([]);
  });

  test('with a masked copy paints our stored file, not the provider URL', async ({ page }) => {
    await page.goto('/pages/courses.html?q=C%2B%2B%20Programming%20Fundamentals');
    const card = page.locator('article.hyt-unified-card[data-id="course-microsoft-c723d0"]').first();
    await expect(card).toBeVisible({ timeout: 30000 });
    const src = await card.locator('img.hyt-card-thumb').first().getAttribute('src');
    expect(src).toBeTruthy();
    expect(XDP.test(src as string)).toBe(false);
    expect(src as string).toContain('card-images');
  });

  test('with no masked copy draws the plate: no picture at all', async ({ page }) => {
    await page.goto('/pages/courses.html?q=Alibaba%20Cloud');
    const card = page.locator('article.hyt-unified-card[data-id="course-alibaba-cloud-academy-148486"]');
    await expect(card).toBeVisible({ timeout: 30000 });
    // the record's own picture is the Coursera poster and the mask could not clean it, so the card
    // must draw the plate rather than the poster with its printed rating.
    expect(await card.locator('img.hyt-card-thumb').count()).toBe(0);
    await expect(card).toBeVisible();
  });

  test('masked is only claimed for a copy we store, and never for the provider URL', async ({ page }) => {
    await page.goto('/pages/courses.html');
    await expect(page.locator('#courses-results-grid article.hyt-unified-card').first()).toBeVisible({ timeout: 30000 });
    const data = await page.evaluate(async () => {
      const res = await fetch('/data/card-images.json');
      return res.json();
    });
    const scored = Object.entries(data).filter(([, e]) => e && XDP.test(String(e.url || '')));
    expect(scored.length).toBeGreaterThan(0);
    const undecided = scored.filter(([, e]) => typeof e.masked !== 'boolean');
    expect(undecided.map(([k]) => k)).toEqual([]);
    const lying = scored.filter(([, e]) => e.masked === true && !/assets\/card-images\//.test(String(e.file || '')));
    expect(lying.map(([k]) => k)).toEqual([]);
  });
});
