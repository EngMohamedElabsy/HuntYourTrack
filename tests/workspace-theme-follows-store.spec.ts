import { test, expect, Page } from '@playwright/test';

import { signIn as signInShared } from './support/sign-in';

/* The workspace pages paint the mode the store holds, not the mode a palette prefers.
 *
 * His 17:22 voice: the roadmap rendered dark while every other page in the same session was light,
 * and it was a fault, not a choice. Measured on the build before this: one store holding
 * {palette: 'northwave', theme: 'light'} painted courses.html #f8fafc and roadmap.html #06070b,
 * because shared-shell's applyAppearance re-applied the palette's declared mode on every load while
 * the public pages resolve prefs.theme and never consult a palette. Two pages, one store, two
 * answers, and nothing on screen to explain it.
 *
 * The pair below is the whole fault in one test: the same store, read by a workspace page and by a
 * public page, has to give the same answer. The second case is the guard against fixing it by
 * pinning the page to light. */

/* The sign-in and the pages have to share one origin: the store is localStorage, and a page served
   from the static server on 4321 reads a different one than the sign-in on 4322 wrote. */
const LITE = 'http://127.0.0.1:4322';

test.beforeEach(async ({ page }) => {
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, LITE);
});

async function signIn(page: Page, email: string) {
  await signInShared(page, email, { landing: /student\.html/ });
}

/* A palette that declares itself dark, a mode the reader chose, and no pin - the state a reader
   lands in after pressing the mode on a public page. */
async function seed(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((th) => {
    const key = 'hyt_ui_prefs_v1';
    let prefs: any = {};
    try { prefs = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { prefs = {}; }
    prefs.theme = th;
    prefs.palette = 'northwave';
    delete prefs.themePinned;
    localStorage.setItem(key, JSON.stringify(prefs));
    localStorage.setItem('hyt_theme', th);
  }, theme);
}

const painted = (page: Page) => page.evaluate(() => ({
  theme: document.documentElement.getAttribute('data-theme'),
  surface: getComputedStyle(document.documentElement).getPropertyValue('--color-background').trim(),
}));

for (const theme of ['light', 'dark'] as const) {
  test(`the roadmap and the catalogue agree on ${theme} from one store`, async ({ page }) => {
    await signIn(page, 'student@huntyourtrack.local');
    await seed(page, theme);

    await page.goto(`${LITE}/pages/roadmap.html?track=general`);
    await expect(page.locator('.hyt-band-root, #hyt-board').first()).toBeVisible();
    await expect.poll(async () => (await painted(page)).theme).toBe(theme);
    const roadmap = await painted(page);

    await page.goto(`${LITE}/pages/courses.html`);
    await expect(page.locator('main').first()).toBeVisible();
    await expect.poll(async () => (await painted(page)).theme).toBe(theme);
    const catalogue = await painted(page);

    expect(roadmap.surface, 'the roadmap paints the mode the store holds').toBe(catalogue.surface);
    expect(roadmap.surface).toBe(theme === 'light' ? '#f8fafc' : '#0A0A0B');
  });
}
