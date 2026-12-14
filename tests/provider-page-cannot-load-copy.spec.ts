import { test, expect } from '@playwright/test';

/* What the provider page says when it genuinely cannot read the directory.

   It used to say "Open this page from the site itself, not from the file system", which is advice
   for a file:// tab and is wrong for every reader who arrived from the directory's own cards - the
   only way a provider page is reached. This test makes the read fail on purpose (the registry
   request is aborted) and holds the page to three things: it says plainly that it could not read
   the directory, it does not blame the reader's address, and it offers the directory as the way
   back. */

test('a page that cannot read the directory says so plainly and offers the directory', async ({ page }) => {
  await page.route('**/data/providers.json*', (route) => route.abort());
  await page.goto('/pages/provider.html?id=educba');

  const hero = page.locator('#hyt-provider-hero');
  await expect(hero.locator('h1')).not.toHaveText('Provider', { timeout: 20000 });

  const said = (await hero.innerText()).replace(/\s+/g, ' ').trim();
  expect(said, 'it says the directory could not be read: ' + said).toMatch(/could not be (read|loaded)/i);
  /* the sentence that blamed the reader, and the one thing it must never say again */
  expect(said).not.toMatch(/file system/i);
  expect(said).not.toMatch(/from the site itself/i);

  /* the way back: the directory, as a real link */
  const back = hero.locator('a[href="providers.html"]');
  await expect(back, 'the page offers the directory as the way back').toBeVisible({ timeout: 10000 });
  await expect(back).toHaveText(/directory/i);
});
