import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { announceOrigin } from './support/origin';

/* Item 1 of his list: "the shapes should be one button with an arrow, like the pen".
 *
 * The row carried five shape buttons, one per plain shape. It carries one door now - the family's
 * glyph with a caret at its corner - and the arrow opens a list of the same five, in the same
 * order, on the same keys. Nothing about what a shape does changed, so the last case here presses a
 * shape from the list and holds the shape it lands to the plain default the old button produced:
 * default width, default size, default ink.
 *
 * Three cases:
 *   A. the row carries one door and no shape buttons, at 1440 and at 375, and the list opens inside
 *      the window at both widths
 *   B. a shape chosen in the list arms that tool, closes the list, and places the plain default
 *   C. the keys still arm every shape, and the door says which one is armed
 */

const SITE = process.env.ROADMAP_SHAPES_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const LANE = process.env.ROADMAP_SHAPES_TEST_ORIGIN ? 'app' : 'lite';

test.beforeEach(({}, testInfo) => {
  announceOrigin(testInfo, SITE, LANE === 'lite' ? 'lite' : 'the app named by ROADMAP_SHAPES_TEST_ORIGIN');
});

async function freshAccount(label: string) {
  const email = label + '.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Shapes Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  return { email, token };
}

async function emptyRoadmap(page: any, width: number, height: number) {
  await page.setViewportSize({ width, height });
  const { email } = await freshAccount('shapes');
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-graph')).toBeVisible({ timeout: 25000 });
  await page.locator('#hyt-graph').scrollIntoViewIfNeeded();
}

/* the plan's own answer, not the DOM's: a shape a person can see but the plan did not keep would be
   gone on the next load */
const readShapes = (page: any) => page.evaluate(() => {
  const R = (window as any).HYT_ROADMAP;
  const list = (R && R.state && R.state.shapes) || [];
  return { count: list.length, last: list.length ? list[list.length - 1] : null };
});

/* what the door says about itself: whether it is lit, what glyph it wears, and whether the list is
   shut. The glyph is read as markup because "which shape" is exactly which glyph is drawn. */
const door = (page: any) => page.evaluate(() => {
  const b = document.getElementById('hyt-tool-shapes')!;
  const svg = document.getElementById('hyt-shapes-glyph')!;
  return {
    pressed: b.getAttribute('aria-pressed'),
    expanded: b.getAttribute('aria-expanded'),
    glyph: svg.innerHTML,
    lit: b.classList.contains('is-on'),
    sheetHidden: (document.getElementById('hyt-shapes-sheet') as HTMLElement).hidden,
  };
});

test.setTimeout(90_000);

for (const [width, height] of [[1440, 900], [375, 812]] as const) {
  test(`[${LANE}] the row carries one shapes door, and its list holds the five shapes at ${width}`, async ({ page }) => {
    await emptyRoadmap(page, width, height);

    /* A. closed: one door, and no shape button left in the row */
    const row = page.locator('.hyt-tools-bar').first();
    await expect(page.locator('#hyt-tool-shapes')).toBeVisible();
    expect(await row.locator('[data-shape]').count()).toBe(0);
    for (const kind of ['rect', 'diamond', 'ellipse', 'line', 'arrow']) {
      expect(await row.locator('#hyt-tool-' + kind).count()).toBe(0);
    }
    await expect(page.locator('#hyt-shapes-sheet')).toBeHidden();
    const closed = await row.boundingBox();
    console.log(`row ${width} ` + JSON.stringify(closed));

    /* B. open: the same five, in the order the row had them, inside the window */
    await page.locator('#hyt-tool-shapes').click();
    const sheet = page.locator('#hyt-shapes-sheet');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#hyt-tool-shapes')).toHaveAttribute('aria-expanded', 'true');
    expect(await sheet.locator('[data-shape]').evaluateAll((els) => els.map((e) => e.getAttribute('data-shape'))))
      .toEqual(['rect', 'diamond', 'ellipse', 'line', 'arrow']);
    expect(await sheet.locator('.hyt-shapes-name').allInnerTexts())
      .toEqual(['Rectangle', 'Diamond', 'Ellipse', 'Line', 'Arrow']);
    /* every row says its key, which is the half a phone cannot get from a tooltip */
    expect(await sheet.locator('.hyt-shapes-key').allInnerTexts()).toEqual(['R', 'D', 'O', 'L', 'A']);

    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 0.5);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height + 0.5);
    console.log(`sheet ${width} ` + JSON.stringify(box));

    await page.screenshot({ path: shot(`shapes-open-${width}.png`), fullPage: false });

    /* Escape puts the list away and leaves the row as it was */
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(page.locator('#hyt-tool-shapes')).toHaveAttribute('aria-expanded', 'false');
  });
}

test(`[${LANE}] a shape chosen in the list arms that tool and places the plain default`, async ({ page }) => {
  await emptyRoadmap(page, 1280, 900);
  const board = (await page.locator('#hyt-graph').boundingBox())!;

  await page.locator('#hyt-tool-shapes').click();
  await page.locator('#hyt-shapes-sheet #hyt-tool-diamond').click();

  /* the list is a choice made: it shuts, and the door wears the diamond so the row still says which
     shape is on */
  await expect(page.locator('#hyt-shapes-sheet')).toBeHidden();
  const armed = await door(page);
  expect(armed.pressed).toBe('true');
  expect(armed.lit).toBe(true);
  expect(armed.glyph).toContain('polygon');
  expect(await page.locator('#hyt-shapes-sheet #hyt-tool-diamond').getAttribute('aria-pressed')).toBe('true');

  await page.mouse.click(board.x + 300, Math.min(board.y + 200, 900 - 120));
  await expect(page.locator('#hyt-graph .hyt-shape')).toHaveCount(1, { timeout: 10000 });

  const drawn = await readShapes(page);
  console.log('drawn ' + JSON.stringify(drawn));
  expect(drawn.last.kind).toBe('diamond');
  /* the plain default, unchanged by the move: the pen's paint is not on this road */
  expect(drawn.last.width).toBe(2);
  expect(drawn.last.w).toBe(180);
  expect(drawn.last.stroke).toBe('var(--color-foreground)');
  expect(drawn.last.bg).toBe('transparent');

  await page.screenshot({ path: shot('shapes-drawn-1280.png'), fullPage: false });
});

test(`[${LANE}] the keys still arm every shape, and the door follows them`, async ({ page }) => {
  await emptyRoadmap(page, 1280, 900);
  /* the page puts the caret in the course search on load, and a key typed into a field is a letter,
     not a tool - so the board is pressed first, which is where a person's hands are when they press
     a shape key */
  await page.locator('#hyt-graph').click({ position: { x: 60, y: 60 } });

  const cases: Array<[string, string, string]> = [
    ['d', 'diamond', 'polygon'],
    ['o', 'ellipse', 'ellipse'],
    ['l', 'line', 'line'],
    ['a', 'arrow', 'polyline'],
    ['r', 'rect', 'rect'],
  ];
  for (const [key, kind, glyph] of cases) {
    await page.keyboard.press(key);
    const state = await door(page);
    expect(state.pressed, `pressing ${key} arms ${kind}`).toBe('true');
    expect(state.glyph, `the door wears ${kind}`).toContain(glyph);
    expect(await page.locator(`#hyt-shapes-sheet #hyt-tool-${kind}`).getAttribute('aria-pressed')).toBe('true');
    /* and the list, opened afterwards, shows the same row pressed */
    await page.locator('#hyt-tool-shapes').click();
    await expect(page.locator('#hyt-shapes-sheet')).toBeVisible();
    await expect(page.locator(`#hyt-shapes-sheet #hyt-tool-${kind}`)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('#hyt-shapes-sheet')).toBeHidden();
  }
});
