import { test, expect, type Page } from '@playwright/test';

/* The close button and the card's blue band.
 *
 * At phone width the top of the sign-in card is the band that carries "Welcome back", and the
 * overlay's close button sat on it: measured at 375x812 the card's top edge was at y=30 and the
 * button spanned y=14 to y=48, so half the disc lay on the band and its rounded corner, over the
 * blue, in the corner a person reaches for to get out. The panel now keeps a strip above the frame
 * for the button to live in, so the card starts below it.
 *
 * This holds that at both widths, in the geometry rather than in a picture: the button never
 * overlaps the band, the greeting the band carries, or the form's heading - and it still closes
 * the overlay, which is the only reason it is there.
 */

type Box = { x: number; y: number; w: number; h: number };

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function openOverlay(page: Page) {
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => Boolean((window as any).HYT_AUTH_OVERLAY));
  await page.evaluate(() => (window as any).HYT_AUTH_OVERLAY.open('auth.html'));
  const frameEl = await page.waitForSelector('#hyt-auth-overlay iframe');
  const frame = await frameEl.contentFrame();
  if (!frame) throw new Error('the overlay frame has no document');
  await frame.waitForSelector('#login-email');
  /* the card settles after the frame loads: the sweep, the focus and the demo note's placement */
  await page.waitForTimeout(500);

  const close = await page.evaluate(() => {
    const el = document.querySelector('#hyt-auth-overlay .hyt-auth-close') as HTMLElement;
    const frame = document.querySelector('#hyt-auth-overlay iframe') as HTMLElement;
    const box = (b: DOMRect) => ({ x: b.x, y: b.y, w: b.width, h: b.height });
    return { close: box(el.getBoundingClientRect()), frame: box(frame.getBoundingClientRect()) };
  });

  const inside = await frame.evaluate(() => {
    const box = (el: Element) => {
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const card = document.querySelector('#auth-card') as HTMLElement;
    const greeting = document.querySelector('.auth-greeting[data-greeting="signin"]') as HTMLElement;
    const header = document.querySelector('.auth-form-header') as HTMLElement;
    const cardBox = box(card);
    /* Below 851px the panel is a band across the top of the card and auth.css states its height
       as --auth-band; at 851px and up it is the left half of the card. Both are the blue. */
    const raw = getComputedStyle(card).getPropertyValue('--auth-band').trim();
    const bandPx = raw.endsWith('rem') ? parseFloat(raw) * 16 : raw.endsWith('px') ? parseFloat(raw) : 0;
    const band = bandPx
      ? { x: cardBox.x, y: cardBox.y, w: cardBox.w, h: bandPx }
      : { x: cardBox.x, y: cardBox.y, w: cardBox.w / 2, h: cardBox.h };
    return { card: cardBox, band, greeting: box(greeting), header: box(header) };
  });

  /* The frame's own coordinates, moved onto the page so the two boxes can be compared. */
  const onPage = (b: Box): Box => ({ x: b.x + close.frame.x, y: b.y + close.frame.y, w: b.w, h: b.h });
  return {
    close: close.close,
    card: onPage(inside.card),
    band: onPage(inside.band),
    greeting: onPage(inside.greeting),
    header: onPage(inside.header)
  };
}

test('the close button never sits on the blue band, at either width', async ({ page }) => {
  const boxes = await openOverlay(page);

  expect(overlaps(boxes.close, boxes.band), `the close button ${JSON.stringify(boxes.close)} overlaps the band ${JSON.stringify(boxes.band)}`).toBe(false);
  expect(overlaps(boxes.close, boxes.greeting), 'the close button covers the greeting the band carries').toBe(false);
  expect(overlaps(boxes.close, boxes.header), 'the close button covers the form heading').toBe(false);

  /* It is still the way out: on the card, visible, and it closes. */
  const close = page.locator('#hyt-auth-overlay .hyt-auth-close');
  await expect(close).toBeVisible();
  await close.click();
  await expect(page.locator('#hyt-auth-overlay')).toHaveCount(0);
});
