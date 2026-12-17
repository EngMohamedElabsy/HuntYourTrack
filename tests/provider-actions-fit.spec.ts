import { test, expect } from '@playwright/test';

/* The provider header's actions, at the width where the last one used to leave the card.
 *
 * Every action in that row is a button in a wrapping flex row, and all but one of them say
 * something short: "+ Follow", "Save provider", "Open the official website". The last one names
 * the provider - "Search the catalog for "Prof. Dr. Assen Zlatarov" University" - and a provider's
 * name is not a length the card can plan for. It held one nowrap line, so at 390 it measured 445px
 * inside a 300px row and ended at x=490 on a 390px viewport: its label ran past the card's edge
 * and off the screen, while the three actions above it wrapped correctly.
 *
 * The row already wraps. What the button needed was permission to be narrower than its label and
 * to wrap the label inside itself, which is what this holds: no action in the header may end past
 * the row's right edge at phone width, and the catalog action must still name the provider.
 */
const SLUG = 'prof-dr-assen-zlatarov-university';

test('every provider header action stays inside its row at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/pages/provider.html?slug=' + SLUG);

  const row = page.locator('#hyt-provider-actions');
  await expect(row).toBeVisible({ timeout: 20000 });

  // the catalog action is the one that overflows, and it is drawn once the provider record is in
  await expect(page.locator('#hyt-provider-catalog-link')).toBeVisible({ timeout: 20000 });
  /* Three: the official website, the catalogue search and Follow. It was four until Save provider
     was removed - it posted a save the server rejected with 400 "id is required." on every press,
     so it was a control that could not work. This spec asserted the control the design removed;
     the spec was the wrong side. Expected 4, received 3 when it failed. */
  await expect(row.locator('.btn, .hyt-follow-btn')).toHaveCount(3);

  const measured = await row.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return Array.from(el.children).map((child) => {
      const b = child.getBoundingClientRect();
      return {
        text: (child.textContent || '').replace(/\s+/g, ' ').trim(),
        overRight: +(b.right - r.right).toFixed(2),
        overLeft: +(r.left - b.left).toFixed(2),
        width: Math.round(b.width),
        rowWidth: Math.round(r.width),
      };
    });
  });

  for (const action of measured) {
    expect(action.overRight, `"${action.text}" ends ${action.overRight}px past the row`).toBeLessThanOrEqual(0.5);
    expect(action.overLeft, `"${action.text}" starts ${action.overLeft}px before the row`).toBeLessThanOrEqual(0.5);
    expect(action.width, `"${action.text}" is wider than its row`).toBeLessThanOrEqual(action.rowWidth);
  }

  // and it still says which provider it searches for
  await expect(page.locator('#hyt-provider-catalog-link')).toContainText('Search the catalog for');
  await expect(page.locator('#hyt-provider-catalog-link')).toContainText('Zlatarov');
});
