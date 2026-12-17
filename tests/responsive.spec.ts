import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// The portals live under /pages/ and they are account surfaces. A fabricated local
// session no longer opens them (nothing mints one any more), so the portal itself is
// measured against the lite server, signed in for real. The static host is measured
// where it is honest: the landing page, the door, and the gate the door shows.
const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

const staticPages = [
  { path: '/index.html' },
  { path: '/pages/auth.html' },
  { path: '/pages/admin.html' },
  { path: '/pages/student.html' },
];

/* The admin portal is measured with the administrator the lite server actually seeds. That seat is
 * youssef.kamal@example.com (LITE_ADMIN_EMAIL, else the default in backend/lite/routes.js);
 * admin@huntyourtrack.local has been a student seat since US236, and signing in as it produced no
 * token at all, so the failure read as a broken page rather than a wrong address. */
const LITE_ADMIN_EMAIL = 'youssef.kamal@example.com';

const portals = [
  { path: '/pages/admin.html', email: LITE_ADMIN_EMAIL },
  { path: '/pages/student.html', email: 'student@huntyourtrack.local' },
];

async function signIn(page: Page, email: string) {
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForFunction(
    () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
    null,
    { timeout: 15000 }
  );
  /* The session is written before the page starts leaving auth.html - measured on this build, the
     token was in storage at 614ms and the workspace document was not requested until 643ms - so a
     goto issued in that window aborts the navigation that is already starting. That is the
     net::ERR_ABORTED this file kept producing at openSection's goto, twice in one shard on 17 Dec
     (admin.html#charts and student.html#settings, mobile). Settling here is the fix; the retry in
     dock-matches-topbar.spec.ts is the safety net for the same shape. */
  await page.waitForURL((url) => !/auth\.html/.test(url.pathname), { timeout: 20000 });
}

/* What overflowed, named, when it did. "expected true to be false" tells the next reader
 * nothing: it cost a round trip to work out that a red on this spec could not have come from
 * the patch under test. This reports the page width against the viewport and the element that
 * reaches furthest right, so a failure points at the thing to look at. */
type OverflowReport = {
  overflowing: boolean;
  viewport: number;
  scrollWidth: number;
  widest: { selector: string; width: number; right: number };
};

async function overflowReport(page: Page): Promise<OverflowReport> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const viewport = doc.clientWidth;
    const scrollWidth = doc.scrollWidth;
    let widest = { selector: '', width: 0, right: 0 };
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width < 1) continue;
      const right = Math.round(r.right);
      if (right <= widest.right) continue;
      const id = el.id ? '#' + el.id : '';
      const cls = (el.className || '')
        .toString()
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((c) => '.' + c)
        .join('');
      widest = { selector: el.tagName.toLowerCase() + id + cls, width: Math.round(r.width), right };
    }
    return { overflowing: scrollWidth > viewport + 2, viewport, scrollWidth, widest };
  });
}

/* Why this wait exists, so nobody removes it later as an unnecessary delay.
 *
 * The guard clears hyt-auth-pending as soon as the page knows what it may show, which is
 * before admin.html has painted what it is made of: its eight KPI tiles and its chart panels
 * are inserted after its own data read. Measuring documentElement.scrollWidth at that instant
 * measures a page mid-layout, and the tiles and panels that will decide the width are not in
 * it yet. That is how this spec went red on branches that cannot touch admin.html - it loads
 * neither screens.css nor filter-rail.css - while main stayed green: the measurement was
 * correct and taken too early.
 *
 * So the portal is measured once it has settled, and settling is observed rather than slept
 * through: the eight cards present and laid out, the chart grid present with a panel in it,
 * and then two consecutive animation frames in which the page's scrollWidth did not change.
 * A sleep would be a guess about this machine; this is a fact about the page. If the settled
 * page really does overflow, the assertion below still fails, and it now says what overflowed.
 */
async function waitUntilSettled(page: Page, path: string) {
  if (path === '/pages/admin.html') {
    await page.waitForFunction(
      () => {
        const tiles = Array.from(document.querySelectorAll('#admin-kpis .hyt-kpi8-card'));
        if (tiles.length < 8) return false;
        if (tiles.some((t) => t.getBoundingClientRect().height < 1)) return false;
        /* The chart board is no longer on the overview: it has its own dock destination, so
           #admin-charts is not drawn here and waiting for it to have children would wait for
           something this page no longer does. The figures it draws come from the same pass as
           the KPI row, so the tiles being laid out is the evidence that the pass has landed. */
        return true;
      },
      null,
      { timeout: 20000 }
    );
  }
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = -1;
        let same = 0;
        const tick = () => {
          const width = document.documentElement.scrollWidth;
          same = width === last ? same + 1 : 0;
          last = width;
          if (same >= 2) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })
  );
}

async function expectNoOverflow(page: Page, where: string) {
  const report = await overflowReport(page);
  expect(
    report.overflowing,
    `horizontal overflow on ${where}: the page is ${report.scrollWidth}px wide against a ` +
      `${report.viewport}px viewport; the element reaching furthest right is ` +
      `${report.widest.selector || '(none found)'} at ${report.widest.width}px wide, ending at ` +
      `${report.widest.right}px`
  ).toBe(false);
}

for (const target of staticPages) {
  test(`no horizontal overflow on the static ${target.path}`, async ({ page }) => {
    await page.goto(target.path);
    // The guard reveals the page only after it has resolved what it can show.
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('hyt-auth-pending'),
      null,
      { timeout: 15000 }
    );
    await waitUntilSettled(page, target.path);
    await expectNoOverflow(page, `the static ${target.path}`);
  });
}

for (const target of portals) {
  test(`no horizontal overflow on the real ${target.path}`, async ({ page }) => {
    await signIn(page, target.email);
    await page.goto(`${LITE}${target.path}?api=${LITE}`);
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('hyt-auth-pending'),
      null,
      { timeout: 15000 }
    );

    // Still the portal, not a redirect to the door and not the gate.
    expect(new URL(page.url()).pathname).toBe(target.path);
    await expect(page.locator('#hyt-api-gate')).toHaveCount(0);
    await waitUntilSettled(page, target.path);
    await expectNoOverflow(page, `the real ${target.path}`);
  });
}

/* ---------------------------------------------------------------------------------------------
 * Container overflow: the width floor that a document measurement cannot see.
 *
 * The tests above measure documentElement.scrollWidth against the viewport. That is the right
 * question for a page, and it is blind to the fault this block exists for: a table with a
 * min-width floor inside a wrapper whose overflow-x is auto. The wrapper absorbs the width, the
 * document never scrolls, the assertion stays green, and on a phone the columns past the wrapper
 * edge are off the screen. Measured on a4a591e7, admin console at 375x812 with the Tests section
 * open: documentElement.scrollWidth 375 against clientWidth 375, while .hyt-table-wrap is 346px
 * wide with a scrollWidth of 640 and the "Last answer" column sits entirely outside the viewport.
 *
 * So this block asks the container's question instead: for every page and every in-page section,
 * opened the way a link opens it, is any table wider than the wrapper it sits in? It also asks
 * the second half of the same question: a table that has gone into card layout (its <thead> is
 * display:none at phone width, one row per card) is a design that means to fit the screen, so a
 * nowrap cell in it is text that will run off the card even when the table itself fits.
 *
 * Sections are read from the markup rather than discovered in the browser, so a section that
 * disappears from a page fails the sweep by name instead of quietly leaving it.
 * ------------------------------------------------------------------------------------------- */

const PAGES_DIR = path.resolve(__dirname, '..', 'frontend', 'pages');

function sectionsOf(file: string): string[] {
  const html = fs.readFileSync(path.join(PAGES_DIR, file), 'utf8');
  const ids = Array.from(html.matchAll(/data-ws-section="([^"]+)"/g)).map((m) => m[1]);
  return Array.from(new Set(ids)).filter((id) => id !== '__denied');
}

type ContainerReport = {
  table: string;
  tableWidth: number;
  wrapper: string;
  wrapperWidth: number;
  scrolls: boolean;
  cardMode: boolean;
  nowrapCells: number;
};

/* Every table inside a wrapper that would hold it back, with the numbers that decide it. The
 * nearest ancestor that scrolls is the wrapper when there is one; failing that, the nearest one
 * that clips, which is the case where content is cut off and cannot be reached. A table inside
 * neither is left to the document assertion above, which is the question it can answer. A table
 * whose width is 0 is not measurable here (a section that draws nothing yet, an empty table), so
 * it is left out rather than counted as a pass. */
async function containerReport(page: Page, section: string): Promise<ContainerReport[]> {
  return page.evaluate((id) => {
    const scope = document.querySelector(`[data-ws-section="${id}"]`) || document.body;
    const name = (el: Element) => {
      const cls = String(el.className || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((c) => '.' + c)
        .join('');
      return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls;
    };
    const rows: ContainerReport[] = [];
    for (const table of Array.from(scope.querySelectorAll('table'))) {
      const tableWidth = Math.round(table.getBoundingClientRect().width);
      if (tableWidth < 1) continue;
      let scroller: Element | null = table.parentElement;
      while (scroller && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowX)) {
        scroller = scroller.parentElement;
      }
      let wrapper: Element | null = scroller;
      if (!wrapper) {
        let clipper: Element | null = table.parentElement;
        while (clipper && !['hidden', 'clip'].includes(getComputedStyle(clipper).overflowX)) {
          clipper = clipper.parentElement;
        }
        wrapper = clipper;
      }
      if (!wrapper) continue;
      const wrapperWidth = Math.round(wrapper.clientWidth);
      if (wrapperWidth < 1) continue;
      const thead = table.querySelector('thead');
      const cardMode = !!thead && getComputedStyle(thead).display === 'none';
      const nowrapCells = Array.from(table.querySelectorAll('tbody td')).filter(
        (td) => getComputedStyle(td).whiteSpace === 'nowrap'
      ).length;
      rows.push({
        table: name(table),
        tableWidth,
        wrapper: name(wrapper),
        wrapperWidth,
        scrolls: !!scroller,
        cardMode,
        nowrapCells,
      });
    }
    return rows;
  }, section);
}

/* The two numbers decide it, and they do not decide the same thing.
 *
 * A FAILURE is a design that says "this fits a phone" and does not: a card-layout table (thead
 * hidden, one row per card) still wider than its wrapper, so the columns past that edge are off
 * the screen; a card-layout table keeping nowrap cells, so the text runs off the card even when
 * the table fits; or a table wider than an ancestor that clips it with no way to scroll, which is
 * content nobody can reach at all.
 *
 * A MEASUREMENT is a data table with many columns scrolling sideways inside its wrapper. That is
 * what the wrapper is for and the reader can reach every column, so it is not a failure - but it
 * is printed on every run, with the table and both widths, because a number nobody sees is the
 * same as a number nobody measured, and a list that starts growing is something to act on. */
type ContainerRows = {
  failures: string[];
  scrolling: string[];
  measured: number;
};

function classify(rows: ContainerReport[]): ContainerRows {
  const failures: string[] = [];
  const scrolling: string[] = [];
  for (const r of rows) {
    if (r.tableWidth > r.wrapperWidth + 2) {
      if (r.cardMode) {
        failures.push(
          `${r.table} is in card layout but ${r.tableWidth}px wide inside ${r.wrapper} at ${r.wrapperWidth}px - the columns past that edge are off the screen`
        );
      } else if (r.scrolls) {
        scrolling.push(`${r.table} ${r.tableWidth}px in ${r.wrapper} ${r.wrapperWidth}px - scrolls sideways, columns reachable`);
      } else {
        failures.push(
          `${r.table} is ${r.tableWidth}px wide inside ${r.wrapper} at ${r.wrapperWidth}px, which does not scroll - the columns past that edge cannot be reached`
        );
      }
    } else if (r.cardMode && r.nowrapCells > 0) {
      failures.push(`${r.table} is in card layout with ${r.nowrapCells} nowrap cell(s), so its text runs off the card`);
    }
  }
  return { failures, scrolling, measured: rows.length };
}

/* Printed on every run, green or red: the sideways-scrolling tables are a measurement, and the
 * summary line is what tells a reader the sweep actually measured something rather than finding
 * no tables and passing. */
function reportContainers(rows: ContainerRows, where: string) {
  for (const line of rows.scrolling) console.log(`[container] ${where}: ${line}`);
  const fits = rows.measured - rows.scrolling.length - rows.failures.length;
  console.log(
    `[container] ${where}: ${rows.measured} table(s) in an overflow wrapper, ${fits} fit, ` +
      `${rows.scrolling.length} scroll sideways, ${rows.failures.length} cut off`
  );
}

function expectNothingCutOff(rows: ContainerReport[], where: string) {
  const classified = classify(rows);
  reportContainers(classified, where);
  expect(classified.failures, `content a phone cannot reach on ${where}`).toEqual([]);
}

/* A section is opened the way a link opens it: the hash. When a build lands on the default
 * section instead, one real click on the dock mark opens it - a real click, because the dock
 * answers pointer events and a scripted element.click() does not open anything. */
async function openSection(page: Page, pathName: string, id: string) {
  const isOpen = () =>
    page.evaluate((s) => {
      const el = document.querySelector(`[data-ws-section="${s}"]`);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return getComputedStyle(el).display !== 'none' && r.height > 0;
    }, id);

  await page.goto(`${LITE}${pathName}?api=${LITE}#${id}`);
  await page.waitForFunction(
    () => !document.documentElement.classList.contains('hyt-auth-pending'),
    null,
    { timeout: 15000 }
  );
  if (!(await isOpen())) {
    const mark = page.locator(`#hyt-side-dock .hyt-dock-btn[data-section="${id}"]`).first();
    if (await mark.count()) await mark.click();
  }
  await page
    .waitForFunction(
      (s) => {
        const el = document.querySelector(`[data-ws-section="${s}"]`);
        if (!el) return false;
        const r = el.getBoundingClientRect();
        return getComputedStyle(el).display !== 'none' && r.height > 0;
      },
      id,
      { timeout: 15000 }
    )
    .catch(() => {
      throw new Error(`section #${id} on ${pathName} never opened: it stays display:none after its hash and its dock mark`);
    });
  /* A section can draw itself from a file the page fetches after it opens (the Tests section
   * reads check-status.json), so its width is only final once that read has landed. Then the
   * generic settle: two frames in which neither the section's width nor the document's moved.
   * The admin KPI wait above belongs to the overview - it is the only section that draws those
   * tiles - so it is not what an opened section waits on. */
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
  await page.evaluate(
    (s) =>
      new Promise<void>((resolve) => {
        const el = document.querySelector(`[data-ws-section="${s}"]`);
        const width = () => (el ? el.scrollWidth : 0) + document.documentElement.scrollWidth;
        let last = -1;
        let same = 0;
        const tick = () => {
          const now = width();
          same = now === last ? same + 1 : 0;
          last = now;
          if (same >= 2) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    id
  );
}

for (const target of portals) {
  for (const id of sectionsOf(path.basename(target.path))) {
    test(`no container overflow in the real ${target.path}#${id}`, async ({ page }) => {
      await signIn(page, target.email);
      await openSection(page, target.path, id);
      // Still the portal, not a redirect to the door.
      expect(new URL(page.url()).pathname).toBe(target.path);
      expectNothingCutOff(await containerReport(page, id), `${target.path}#${id}`);
    });
  }
}
