import { test, expect } from '@playwright/test';

/* What the provider page says when it genuinely cannot read the directory, and what it does when it
   still can.

   The page reads a per-provider shard first and falls back to the three big files, which is the
   first-paint fix: one shard answers for one provider without dragging the whole directory in. So a
   single source being down is not a failure any more, and the first case below holds the page to
   that - it renders the provider from the shard. The second case takes every source away at once,
   which is the only state in which the page truly cannot read the directory, and holds it to three
   things: it says so plainly, it does not blame the reader's address (the copy that told people to
   open the page "from the site itself, not from the file system" was advice for a file:// tab and
   was wrong for every reader who arrived from the directory's own cards), and it offers the
   directory as the way back. */

const PROVIDER = 'educba';

test('with one source down the page still renders the provider from its shard', async ({ page }) => {
  await page.route('**/data/providers.json*', (route) => route.abort());
  await page.goto(`/pages/provider.html?id=${PROVIDER}`);

  const hero = page.locator('#hyt-provider-hero');
  await expect(hero.locator('h1')).not.toHaveText('Provider', { timeout: 20000 });
  /* the shard answered, so this is the provider's own page and not the failure state */
  await expect(hero.locator('h1')).toHaveText(/educba/i, { timeout: 20000 });
  const said = (await hero.innerText()).replace(/\s+/g, ' ').trim();
  expect(said, 'the page is not the failure state when the shard answered').not.toMatch(/could not be (read|loaded)/i);
  const box = await page.locator('#hyt-provider-courses').innerText();
  expect(box.replace(/\s+/g, ' ').trim().length, 'the page still says something about the catalogue').toBeGreaterThan(40);
});

test('a page that cannot read the directory says so plainly and offers the directory', async ({ page }) => {
  /* every source the page can read from: the shard, the directory, and the course rows */
  await page.route('**/data/provider-shards/**', (route) => route.abort());
  await page.route('**/data/providers.json*', (route) => route.abort());
  await page.route('**/data/provider-courses.json*', (route) => route.abort());
  await page.goto(`/pages/provider.html?id=${PROVIDER}`);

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
