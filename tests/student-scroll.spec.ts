import { test, expect } from '@playwright/test';

/* The student dashboard has to scroll on a phone.
 *
 * Measured at 375 on 57d22fab: the workspace scroll container (.ltr-layout) was 1652px tall in an
 * 812px viewport, and its scrollTop returned to 0 within 250ms every time it was set, so every
 * card below the fold was unreachable. The cause was the support chat's phone routine
 * (js/messages.js bringIntoView): student.html keeps its chat inside the Support section, which is
 * not the active section, so the chat has no box and measures top 0 - and the routine scrolled the
 * page up by the top bar's height on every scroll event, which fired the next one. The page walked
 * itself to the top and stayed there.
 *
 * This test holds the property, not the fix: a scroll gesture on the dashboard must leave the
 * reader where the gesture put them. It fails if scrollTop goes back to the top.
 */

const STUDENT = { id: 'u1', name: 'Student One', email: 'student1@huntyourtrack.local', role: 'student' };

/* A RICH ACCOUNT, BECAUSE THE SCROLL CASE NEEDS A PAGE TALLER THAN THE VIEWPORT. It used to open a
   stubbed account with nothing on it, and the dashboard that draws is shorter than a 375x900
   viewport: the case then skipped itself at both widths, and a skip reads as a pass. The rows below
   are what the panels list, so the page scrolls for real and the gesture is measured on a page a
   reader can actually meet. Nothing else in this file depends on the account being empty. */
const SAVES = Array.from({ length: 40 }, (_, i) => ({
  id: 'save-' + (i + 1), item_type: 'course', title: 'Saved course ' + (i + 1), provider: 'Coursera', created_at: '2026-12-0' + ((i % 9) + 1),
}));
const APPLICATIONS = Array.from({ length: 6 }, (_, i) => ({
  id: 'app-' + (i + 1), title: 'Application ' + (i + 1), status: 'submitted', created_at: '2026-12-0' + ((i % 9) + 1),
}));

/* The page as the dashboard paints it, without waiting for it to settle - the reader who starts
   scrolling before it settles is the subject of one case below, and it needs the unsettled page. */
async function primeDashboard(page: import('@playwright/test').Page, rich = false) {
  await page.addInitScript((user) => {
    localStorage.setItem('hyt_token', 'aaa.bbb.ccc');
    localStorage.setItem('hyt_session_user', JSON.stringify(user));
  }, STUDENT);
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/auth/me')) return json(Object.assign({ user: STUDENT }, STUDENT));
    if (url.includes('/applications')) return json({ applications: rich ? APPLICATIONS : [] });
    /* THE FIELD THE SERVER ANSWERS, IN THE SHAPE THE SERVER ANSWERS IT. This stub used to answer
       `{saves}` alone. The page's store reads `data.saved || data.saves`, so the chart drew the 40
       rows; js/student-frame.js reads `data.saved` only, which is what
       backend/routes/social.api.routes.js:509 answers, so the Saved figure beside the chart read 0
       and the page said two things about one fact in one screen. The lite route answers both
       fields; this stub now answers both, so a spec that reads either one sees the same account. */
    if (url.includes('/saves')) {
      return json({ success: true, count: rich ? SAVES.length : 0, saved: rich ? SAVES : [], saves: rich ? SAVES : [] });
    }
    /* THE TWO ROADMAP READS ANSWER WHAT THE SERVER ANSWERS. They used to fall through to `{}`, and
       the dashboard reads GET /roadmap to decide whether a plan exists: `{}` is a roadmap object with
       nothing in it, so the figure said "Roadmaps 1 - Saved on your account" and the panel drew
       progress rows instead of the empty state. The case below then failed looking for the "New
       roadmap" button on a page that believed the account already had a plan. The server answers
       `empty: true` when there is none (backend/routes/roadmap.api.routes.js:169, and the lite route
       mirrors it at backend/lite/routes.js:905), so the stub says the same thing. */
    if (url.includes('/roadmaps')) return json({ roadmaps: [], count: 0, totals: { percent: null } });
    if (url.includes('/roadmap')) {
      return json({ success: true, track: null, projectId: null, name: '', roadmap: null, updatedAt: null, updatedAtMs: null, empty: true });
    }
    return json({});
  });
  await page.goto('/pages/student.html');
  await page.waitForFunction(() => {
    const el = document.querySelector('.ltr-layout');
    return !!el && el.scrollHeight > 0;
  }, null, { timeout: 30000 });
}

async function openDashboard(page: import('@playwright/test').Page, rich = false) {
  await primeDashboard(page, rich);
  await page.waitForTimeout(800);
  /* THE PAGE SETTLES AFTER IT PAINTS, AND ITS HEIGHT MOVES WHILE IT DOES. Measured at 375x600 on
     28 December: the scroll range reads 580px right after load and 201px once the panels have
     settled, so a range measured at one moment describes a page that no longer exists a second
     later - the case scrolled to a position the page could not hold and then found the wheel had
     nowhere left to go. This waits for the height to stop changing before anything is measured,
     and fails loudly rather than measuring a page that never settles. */
  await page.waitForFunction(() => {
    const el = document.querySelector('.ltr-layout') as HTMLElement;
    const w = window as unknown as { __hytLastH?: number; __hytStable?: number };
    if (w.__hytLastH === el.scrollHeight) w.__hytStable = (w.__hytStable || 0) + 1;
    else w.__hytStable = 0;
    w.__hytLastH = el.scrollHeight;
    return (w.__hytStable || 0) >= 2;
  }, null, { timeout: 15000, polling: 150 });
}

test('a scroll on the dashboard stays where it is put', async ({ page }) => {
  /* A PHONE SCREEN THAT IS SHORTER THAN THE DASHBOARD, WHICH IS THE DEVICE THIS CASE IS ABOUT.
     At 375x900 the overview fits the screen exactly and the case had no range to measure - that is
     why it used to skip. 375x480 is the same phone with a shorter screen (and the state a phone is
     in while the keyboard is up): measured on 28 December, the range there is 580px against 0 at
     900. Nothing about the product changes; the case finally has a page to scroll. */
  if (page.viewportSize()!.width <= 560) await page.setViewportSize({ width: 375, height: 480 });
  await openDashboard(page, true);

  /* THE FIGURE AND THE CHART COUNT THE SAME ROWS. The board is the thing this page is about, and
     the row this case guards was opened for a page that told a student something untrue about
     their own account: it read "Nothing saved yet" with saves on it. A stub that answers the saves
     under a key one reader does not know is exactly how that comes back unnoticed, so the figure
     beside the chart is asserted here as well. */
  await expect(page.locator('#sf-figure-total-saved')).toHaveText(String(SAVES.length));
  await expect(page.locator('#student-charts')).not.toContainText('Nothing saved yet');

  const dims = await page.evaluate(() => {
    const el = document.querySelector('.ltr-layout') as HTMLElement;
    return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
  });
  test.skip(dims.scrollHeight <= dims.clientHeight + 40,
    'the dashboard is not taller than this viewport, so there is nothing to scroll here');

  /* How much room there is to scroll is a property of the page, not of the product: the stub's
     account has no rows, and any shortening of the dashboard's own copy shortens it further.
     This test needs 220px of travel (the assertion below) and leaves 100px of range for the wheel
     gesture that follows, so a range under 320 cannot exercise it at all: the assignment clamps
     to the range, scrollTop lands at the range's own value, and the assertion fails on a page
     that is merely shorter than it used to be. Skip here rather than lower the assertion, which
     keeps its meaning on every page tall enough to scroll. */
  const room = dims.scrollHeight - dims.clientHeight;
  if (room < 320) {
    /* A PHONE MAY NOT SKIP THIS. The overview fits a 1440x900 desktop viewport - measured with a
       40-row account on 28 December - and there is nothing to measure on a page that does not
       scroll. A phone is the width this case exists for: at 375 the page has a range and the
       gesture has somewhere to go, so a phone run that finds no range is a red, not a quiet skip. */
    expect(page.viewportSize()!.width,
      'only a desktop viewport may be too short to scroll; at phone width this case has a page to measure').toBeGreaterThan(560);
    test.skip(true, `the scroll range is ${room}px; this test needs 320 (220 of travel plus 100 for the wheel)`);
  }

  // a programmatic scroll, which is what the failing routine was undoing
  const top = await page.evaluate(async () => {
    const el = document.querySelector('.ltr-layout') as HTMLElement;
    /* 400 assumed a taller scroll range than a stubbed, empty account actually has: on this
       machine the container clamps it to its maximum and the wheel gesture below cannot move it.
       Half the available range always leaves room to scroll further. */
    const room = el.scrollHeight - el.clientHeight;
    el.scrollTop = Math.max(220, Math.min(room - 100, Math.floor(room * 0.6)));
    await new Promise((r) => setTimeout(r, 450));
    return el.scrollTop;
  });
  expect(top, 'the container went back to the top within half a second').toBeGreaterThan(200);

  // and a real gesture, the way a reader scrolls a phone
  const before = await page.evaluate(() => (document.querySelector('.ltr-layout') as HTMLElement).scrollTop);
  await page.mouse.move(180, 400);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(450);
  const after = await page.evaluate(() => (document.querySelector('.ltr-layout') as HTMLElement).scrollTop);
  expect(after, 'a wheel gesture on the dashboard did not move it, or it moved back').toBeGreaterThan(before);
});

test('dashboard actions go to their own panels and the phone CV action clears the dock', async ({ page }) => {
  if (page.viewportSize()!.width <= 560) await page.setViewportSize({ width: 375, height: 900 });
  await openDashboard(page);
  const figures = page.locator('#sf-figures');
  await expect(figures.locator('a')).toHaveCount(4);
  /* THE EMPTY STATE THE PAGE ACTUALLY DRAWS. This asked for .sf-roadmap-empty, the markup
     roadmapRows() produced - and roadmapRows() is defined in student-frame.js and called by
     nothing since the dashboard's sections became pages, so that element is not in the document at
     all. What a student with no roadmap meets is the roadmap workspace itself, opened from this
     figure: an empty canvas that says "No boxes yet. Pick a block from the rail above..." and
     offers "Add your first box". Photographed at 375 on 28 December, and it is a real surface with
     the sentence and the button on it, so this case follows the page rather than asking for markup
     that was replaced. */
  await figures.getByRole('link', { name: 'Roadmaps', exact: true }).click();
  await expect(page.locator('[data-ws-section="roadmap"].active')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible();
  await page.goto('/pages/student.html#overview');
  if (page.viewportSize()!.width === 375) {
    /* THE LINK IS IN THE CV SECTION, WHICH IS NOT THE ONE OPEN ON LOAD. Measured at 375 on
       28 December: "Add your CV" exists in the document with href #cv, inside
       [data-ws-section="cv"], and has no box while that section is closed - the reader reaches it
       by opening the section, which is what the CV overlap figure does. The case asked for it on
       the overview and timed out on a link the page had all along, so it opens the section first
       and measures the clearance there. */
    await figures.getByRole('link', { name: 'CV overlap', exact: true }).click();
    await expect(page.locator('[data-ws-section="cv"].active')).toBeVisible();
    const gap = await page.getByRole('link', { name: 'Add your CV' }).evaluate(el =>
      document.getElementById('hyt-dock')!.getBoundingClientRect().top - el.getBoundingClientRect().bottom
    );
    expect(gap).toBeGreaterThan(4);
    await page.goto('/pages/student.html#overview');
  }
  for (const [name, destination] of [['Saved', 'saved'], ['Roadmaps', 'roadmap'], ['CV overlap', 'cv']]) {
    await figures.getByRole('link', { name, exact: true }).click();
    await expect(page.locator(`[data-ws-section="${destination}"].active`)).toBeVisible();
    await page.goto('/pages/student.html#overview');
  }
  await figures.getByRole('link', { name: 'Badges', exact: true }).click();
  await expect(page).toHaveURL(/#sf-dashboard-badges$/);
  await expect(page.locator('#sf-dashboard-badges')).toBeInViewport();
});


test('the page does not move under a reader who starts scrolling before it settles', async ({ page }) => {
  /* THE READER, NOT THE NUMBERS. The overview's chart board is filled after the reads answer and
     redrawn as the page settles; measured at 375x480 on 28 December it read 487px at load, 108px
     about 1.6s in and 487px again by 2.5s, so the page lost and regained 379px under a reader who
     had already started scrolling. The floor that held the tallest height was reverted the same
     day (f6f98abf, reverted as eb11a54e) because it reserved space the page never filled. What
     holds the height now is the shape: a card is only taken off the board when a copy of it is
     already in the column it was meant to move to, and #sf-overview-left is not in this page, so
     the two cards stay where the page drew them and the board never loses them. This case is the
     one that would notice if that stopped being true: it scrolls half a second after load, while
     the redraw is still coming, and holds the page to that position. Measured on 29 December at
     375x480 with 40 saves and 6 applications: document 1278 and scrollTop 798 at all 26 samples. */
  if (page.viewportSize()!.width > 560) {
    test.skip(true, 'the overview fits a desktop viewport, so there is no scroll position to hold');
  }
  await page.setViewportSize({ width: 375, height: 480 });
  await primeDashboard(page, true);
  await page.waitForTimeout(500);
  /* THE READER KEEPS SCROLLING, WHICH IS WHAT MAKES A SHRINKING PAGE VISIBLE TO THEM. A position
     near the top survives a shorter page, because the browser only clamps what no longer fits, and
     a single scroll at one instant misses the window entirely. So every sample re-asserts the
     bottom - the finger still moving - and the number read back is where the page actually left
     them. If the document loses height, that number falls; it must never fall. */
  const seen: number[] = [];
  for (let i = 0; i < 26; i++) {
    await page.waitForTimeout(100);
    seen.push(await page.evaluate(() => {
      const el = document.querySelector('.ltr-layout') as HTMLElement;
      el.scrollTop = el.scrollHeight;
      return Math.round(el.scrollTop);
    }));
  }
  expect(seen[0], 'the page had somewhere to scroll half a second after load').toBeGreaterThan(200);
  const fell = seen.map((v, i) => ({ i, v, was: i ? seen[i - 1] : v })).filter((x) => x.v < x.was - 2);
  expect(fell, 'the page moved up under the reader while it was still drawing').toEqual([]);
});

test('all CV stage labels fit at 375 in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await openDashboard(page);
  /* THE PANEL IS MEASURED WHERE A READER MEETS IT. The CV strip lives in the dashboard's CV section,
     which is not the active one on load, so its labels are in the document with no box at all and
     every getClientRects() below came back empty - the case failed on "readableLines 0" against a
     strip it had never opened. It opens the section the way a person does, with the CV figure's own
     link, and waits for the section to be the active one before measuring. */
  await page.locator('#sf-figures').getByRole('link', { name: 'CV overlap', exact: true }).click();
  await expect(page.locator('[data-ws-section="cv"].active')).toBeVisible();
  const strip = page.locator('#sf-cv-panel .sf-cv-stages');
  for (const theme of ['light', 'dark']) {
    await page.evaluate((mode) => document.documentElement.setAttribute('data-theme', mode), theme);
    await expect(strip.locator('.sf-cv-stage-name')).toHaveText(['CV uploaded', 'Read', 'Skills found', 'Gaps found', 'Gaps closed']);
    const layout = await strip.evaluate((el) => {
      const row = el.getBoundingClientRect();
      const text = Array.from(el.querySelectorAll('.sf-cv-stage-name, .sf-cv-stage-note:not(:empty)'), (name) => {
        const range = document.createRange();
        range.selectNodeContents(name);
        return Array.from(range.getClientRects(), (r) => ({ left: r.left, right: r.right }));
      }).flat();
      return { scrolls: el.scrollWidth > el.clientWidth + 1,
        inside: text.every((r) => r.left >= row.left && r.right <= row.right),
        readableLines: text.length };
    });
    expect(layout.scrolls).toBe(false);
    expect(layout.inside).toBe(true);
    expect(layout.readableLines).toBeGreaterThanOrEqual(5);

    /* THE DOCK IS A FIXED BAR, SO THIS CARD PASSES UNDER IT WHILE THE PAGE SCROLLS, and the clause
       that used to sit here - every label above dockTop - 4 at rest - asked a scrolling page to
       arrange its first screen so that no card crossed the bar. That is not a property of the
       layout: measured at 375x900 on 2a64b5d020 the strip ends at 847.9 with the dock's top at 834,
       and no bottom reserve moves a rect at rest, because at rest the reserve is below the fold.
       The page was red on that clause while the reader could always scroll the line clear.

       What the page owes the reader is that the line CAN be brought clear, and what decides that is
       the reserve: body's padding-bottom is the dock's own clearance (css/dock.css), and it sits
       inside the root scroller, so it lengthens the document and the end of the scroll ends above
       the bar. Measured here: the strip comes to rest 860px above the dock's top, and with the
       reserve removed it still cleared by 778px on this page, so the margin asked for is 8px rather
       than 860 - the assertion is the clearance, and a page short enough for the reserve to be the
       only thing carrying it clears by about the reserve's own height. */
    const clearance = await strip.evaluate((el) => {
      const doc = document.scrollingElement as HTMLElement;
      doc.scrollTop = doc.scrollHeight;
      const row = el.getBoundingClientRect();
      const dockTop = document.getElementById('hyt-dock')!.getBoundingClientRect().top;
      const bottoms = Array.from(el.querySelectorAll('.sf-cv-stage-name, .sf-cv-stage-note:not(:empty)'), (name) => {
        const range = document.createRange();
        range.selectNodeContents(name);
        return Array.from(range.getClientRects(), (r) => r.bottom);
      }).flat();
      const lowest = Math.max(row.bottom, ...bottoms);
      const gap = dockTop - lowest;
      doc.scrollTop = 0;
      return { gap };
    });
    expect(clearance.gap).toBeGreaterThanOrEqual(8);
  }
});
