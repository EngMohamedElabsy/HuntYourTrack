import { test, expect, Page } from '@playwright/test';

/* The rail's two behaviours, measured rather than asserted by eye.
 *
 * Hover and focus open the panel over the page: the icons must not move and the column
 * beside it must not reflow, which is the whole justification for laying the panel out at
 * full width and revealing it with clip-path instead of animating its inline-size.
 * Pinning is the other behaviour and it reflows on purpose. If someone goes back to an
 * animated width, the first assertion here fails.
 */

const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

test.beforeEach(async ({ page }) => {
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, LITE);
});

async function signIn(page: Page, email: string) {
  await page.goto(`${LITE}/pages/auth.html`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForURL(/(student|employer|admin)\.html/);
}

async function openWorkspace(page: Page, role: string) {
  await page.goto(`${LITE}/pages/${role}.html?api=${LITE}`);
  await page.waitForSelector('#hyt-side-dock .hyt-dock-btn');
  await page.waitForTimeout(600);
}

/* The list is a mode now, not a hover reveal: the chevron on the dock opens it and the same
   chevron folds it back. Hovering the dock names one destination with a tooltip. */
async function openList(page: Page) {
  await page.click('.hyt-rail-mode');
  await page.waitForTimeout(500);
}

/* the first block of the visible section: the column the rail sits beside */
async function contentX(page: Page): Promise<number> {
  return page.evaluate(() => {
    const main = document.querySelector('.hyt-workspace-main') as HTMLElement;
    const first = main.querySelector('.hyt-ws-section.active > *') as HTMLElement;
    return Math.round(first.getBoundingClientRect().x);
  });
}

/* Layout top in document coordinates: the offsetTop chain, not getBoundingClientRect.
   Two reasons. The dock magnifies the icon under the pointer, and a scaled box is not a
   moved box; and the two stacks have different offsetParents (.hyt-rail-rows and the dock
   itself), so a raw offsetTop difference compares two different origins and reported a
   constant -94 for rows that sit on their icons to the pixel. */
function layoutTop(el: Element): number {
  let y = 0;
  let n: Element | null = el;
  while (n) {
    y += (n as HTMLElement).offsetTop || 0;
    n = (n as HTMLElement).offsetParent;
  }
  return y;
}

async function iconBox(page: Page) {
  return page.evaluate(() => {
    const b = document.querySelector('#hyt-side-dock .hyt-dock-btn') as HTMLElement;
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  });
}

test('the dock names a destination on hover without unfolding, and the chevron opens the list', async ({ page }) => {
  test.skip((page.viewportSize()?.width || 0) < 960, 'the rail only exists from 960px');
  await signIn(page, 'student@huntyourtrack.local');
  await openWorkspace(page, 'student');

  const before = { x: await contentX(page), icon: await iconBox(page) };
  const stateBefore = await page.getAttribute('#hyt-side-dock', 'data-state');
  expect(stateBefore).toBe('closed');

  // hovering the dock: one name, as a tooltip, and the list stays folded
  const icon = await page.evaluate(() => {
    const b = document.querySelectorAll('#hyt-side-dock .hyt-dock-btn')[1] as HTMLElement;
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  });
  await page.mouse.move(icon.x, icon.y);
  await page.waitForTimeout(450);
  expect(await page.getAttribute('#hyt-side-dock', 'data-state')).toBe('closed');
  const tip = await page.evaluate(() => {
    const t = document.querySelector('.hyt-dock-btn.tip-active .hyt-dock-tooltip') as HTMLElement | null;
    return t ? { text: t.textContent, opacity: getComputedStyle(t).opacity } : null;
  });
  expect(tip, 'a tooltip names the destination under the pointer').not.toBeNull();
  /* polled, not read once: the tooltip fades in, and a loaded runner can still be three frames
     short of opaque when a fixed wait expires - the value it caught was 0.9836 of 1 */
  await expect.poll(async () => page.evaluate(() => {
    const t = document.querySelector('.hyt-dock-btn.tip-active .hyt-dock-tooltip') as HTMLElement | null;
    return t ? getComputedStyle(t).opacity : '0';
  }), { timeout: 3000 }).toBe('1');

  await openList(page);
  expect(await page.getAttribute('#hyt-side-dock', 'data-state')).toBe('open');
  // the panel is open: its clip is the whole box, not the 64px strip it shows when closed.
  // Polled, because the clip is animated and a headless run may not have produced the
  // frame that advances it by the time the state flips.
  await expect.poll(async () => page.evaluate(() => {
    const p = document.querySelector('#hyt-rail-panel') as HTMLElement;
    return getComputedStyle(p).clipPath;
  }), { timeout: 3000 }).not.toContain('calc(100% - 64px)');

  // the icons do not move. An open list is a browsing state now: it opens over the page and
  // gives the room back when it closes, so the content does not shift. The pin is what reserves
  // the room, and the next test is the one that presses it.
  expect(await iconBox(page)).toEqual(before.icon);
  expect(await contentX(page)).toBe(before.x);
  const pin = await page.evaluate(() => {
    const b = document.querySelector('.hyt-rail-pin') as HTMLElement | null;
    const r = b ? b.getBoundingClientRect() : null;
    return b && r ? { w: Math.round(r.width), pressed: b.getAttribute('aria-pressed') } : null;
  });
  expect(pin, 'the pin is drawn while the list is out').not.toBeNull();
  expect(pin!.w).toBeGreaterThan(0);
  expect(pin!.pressed).toBe('false');
});

test('pinning makes room on purpose, and survives a reload', async ({ page }) => {
  test.skip((page.viewportSize()?.width || 0) < 960, 'the rail only exists from 960px');
  await signIn(page, 'admin@huntyourtrack.local');
  await openWorkspace(page, 'admin');

  const closedX = await contentX(page);
  // opening is not pinning any more: the list opens for browsing, and the pin is the separate
  // promise that it stays out across a page change
  await openList(page);
  await page.waitForTimeout(400);
  await page.locator('.hyt-rail-pin').click();
  await page.waitForTimeout(400);

  const pinnedX = await contentX(page);
  expect(pinnedX).toBeGreaterThan(closedX + 150);
  expect(await page.evaluate(() => document.body.getAttribute('data-rail'))).toBe('pinned');
  expect(await page.getAttribute('#hyt-side-dock', 'data-state')).toBe('open');

  // a pinned rail is applied before first paint, so it comes back open and shifted
  await page.reload();
  await page.waitForSelector('#hyt-side-dock .hyt-dock-btn');
  await page.waitForTimeout(600);
  expect(await page.getAttribute('#hyt-side-dock', 'data-state')).toBe('open');
  expect(await contentX(page)).toBe(pinnedX);

  // Escape unpins and the column goes back
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => document.body.getAttribute('data-rail'))).toBe('closed');
  expect(await contentX(page)).toBe(closedX);
});

test('every label lands on its icon', async ({ page }) => {
  test.skip((page.viewportSize()?.width || 0) < 960, 'the rail only exists from 960px');
  await signIn(page, 'employer@huntyourtrack.local');
  await openWorkspace(page, 'employer');
  await openList(page);

  /* the layout chain, not getBoundingClientRect: the icon under the pointer is scaled up by
     the dock's magnification, which changes its box without moving it in the layout */
  const pairs = await page.evaluate(() => {
    const chainTop = (el: Element): number => {
      let y = 0;
      let n: Element | null = el;
      while (n) { y += (n as HTMLElement).offsetTop || 0; n = (n as HTMLElement).offsetParent; }
      return y;
    };
    const btns = Array.from(document.querySelectorAll('#hyt-side-dock .hyt-dock-btn')) as HTMLElement[];
    const rows = Array.from(document.querySelectorAll('#hyt-rail-panel .hyt-rail-row')) as HTMLElement[];
    return { buttons: btns.length, rows: rows.length, offsets: btns.map((b, i) => Math.round(chainTop(rows[i]) - chainTop(b))) };
  });
  expect(pairs.rows).toBe(pairs.buttons);
  expect(pairs.offsets.every((d) => Math.abs(d) <= 1), `row-on-icon offsets: ${pairs.offsets.join(', ')}`).toBe(true);
});

test('the stack starts at the top of the panel in every role', async ({ browser, page }) => {
  test.skip((page.viewportSize()?.width || 0) < 960, 'the rail only exists from 960px');

  /* Centring the stack made the panel distribute its content: a role with seven rows
     floated its whole menu into the middle of a full-height sheet, leaving a blank half
     above the account block. The fix is to anchor head and rows to the top in every role,
     so the first row's offset is the same number whether the role has seven rows or twelve.
   */
  const roles: [string, string][] = [
    ['admin', 'admin@huntyourtrack.local'],
    ['employer', 'employer@huntyourtrack.local'],
    ['student', 'student@huntyourtrack.local'],
  ];
  const offsets: number[] = [];

  for (const [role, email] of roles) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript((base: string) => {
      try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
    }, LITE);
    const p = await ctx.newPage();
    await signIn(p, email);
    await openWorkspace(p, role);
    await p.click('.hyt-rail-mode');
    await p.waitForTimeout(500);

    const read = () => p.evaluate(() => {
      const chainTop = (el: Element): number => {
        let y = 0;
        let n: Element | null = el;
        while (n) { y += (n as HTMLElement).offsetTop || 0; n = (n as HTMLElement).offsetParent; }
        return y;
      };
      const panel = document.querySelector('#hyt-rail-panel') as HTMLElement;
      const row = panel.querySelector('.hyt-rail-row') as HTMLElement;
      const btn = document.querySelector('#hyt-side-dock .hyt-dock-btn') as HTMLElement;
      return {
        /* the head block is gone: the first row is the top of the column, so the same guard
           reads the row's gap to the panel's top edge */
        rowGap: Math.round(row.getBoundingClientRect().top - panel.getBoundingClientRect().top),
        rowOffset: Math.round(chainTop(row) - chainTop(panel)),
        /* the layout chain, not rects: the icon under the pointer is magnified, which changes
           its box without moving it in the layout */
        rowOnIcon: Math.round(chainTop(row) - chainTop(btn)),
      };
    });

    /* polled: the rows follow the panel edge in with a 40ms delay and a 220ms transform, so
       a single read can land mid-flight and report a gap that never exists once it settles */
    await expect.poll(async () => (await read()).rowOnIcon, { timeout: 4000 }).toBe(0);
    const m = await read();

    // nothing above the first row, whatever the role
    /* the panel carries the pill's own padding and the column adds one gap above the list,
       so the first row lands within a few pixels of the panel's top edge */
    expect(m.rowGap, `${role}: the first row must sit at the top of the panel`).toBeLessThanOrEqual(20);
    offsets.push(m.rowOffset);
    await ctx.close();
  }

  // equal numbers is the proof: one anchored offset, not a distributed stack
  expect(new Set(offsets).size, `first row offset by role: ${offsets.join(', ')}`).toBe(1);
});

test('below 960px the panel does not exist at all', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await signIn(page, 'student@huntyourtrack.local');
  /* below 960 the dock is the navigation: one dock from js/dock.js, and the desktop rail and its
     toggle stand down. openWorkspace waits for the dock button, which is not visible here, so this
     waits for the dock itself instead */
  await page.goto(`${LITE}/pages/student.html?api=${LITE}`);
  await page.waitForSelector('#hyt-dock');
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => {
    const p = document.querySelector('#hyt-rail-panel') as HTMLElement;
    return p ? getComputedStyle(p).display : 'none';
  })).toBe('none');

  /* the phone is where the demo happens, so the dock itself is checked too: at 375 it is a row
     pinned near the bottom of the viewport, and the panel is still absent */
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(300);
  /* the dock's `bottom` is transitioned, so resizing from 1440 to 375 leaves it mid-flight for
     a moment; poll until it has landed instead of reading one frame */
  await expect.poll(async () => page.evaluate(() => {
    const d = document.getElementById('hyt-dock') as HTMLElement;
    return Math.round(d.getBoundingClientRect().height);
  }), { timeout: 4000 }).toBeGreaterThan(0);

  const bar = await page.evaluate(() => {
    const d = document.getElementById('hyt-dock') as HTMLElement;
    const r = d.getBoundingClientRect();
    const p = document.getElementById('hyt-rail-panel') as HTMLElement;
    return {
      direction: getComputedStyle(d).flexDirection,
      width: Math.round(r.width),
      bottom: Math.round(r.bottom),
      panel: p ? getComputedStyle(p).display : 'none',
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
  /* the dock floats a few pixels above the foot of the phone screen rather than touching it,
     so the check is that it is there, inside the viewport width and at the bottom */
  expect(bar.direction).toBe('row');
  expect(bar.width).toBeLessThanOrEqual(bar.vw);
  expect(bar.bottom).toBeLessThanOrEqual(bar.vh);
  expect(bar.bottom).toBeGreaterThan(bar.vh - 24);
  expect(bar.panel).toBe('none');
});
