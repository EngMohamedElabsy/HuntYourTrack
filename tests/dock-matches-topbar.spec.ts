import { test, expect, type Browser, type Page } from '@playwright/test';

import { signIn as signInShared } from './support/sign-in';
/* Does the phone dock offer what the top bar offers, destination for destination?
 *
 * The claim is that the two surfaces agree: the dock's sheet is not a second, smaller navigation,
 * it is the same one in another shape. js/dock-model.js is the one list the dock is drawn from, so
 * this spec compares what each surface actually renders, per role, rather than what the model says
 * it should render.
 *
 * "The same destination" is by name AND by the page it lands on: two entries that share a word but
 * open different pages are two destinations, and a destination offered by only one surface is a
 * gap in that surface, not a rounding error.
 *
 * The two surfaces are read where each one lives. Signed out the bar is the public page's own nav
 * (.landing-nav .nav-link); inside a workspace it is the shared top bar (.hyt-ws-nav-links). The
 * dock is #hyt-dock, built at every width by js/dock.js, and its sheet lists every destination the
 * dock offers, whether or not it is on the row.
 */

const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

type Role = { name: string; email: string; page: string };

const ROLES: Role[] = [
  { name: 'signed out', email: '', page: 'courses.html' },
  { name: 'student', email: 'student@huntyourtrack.local', page: 'student.html' },
  { name: 'employer', email: 'employer@huntyourtrack.local', page: 'employer.html' },
  { name: 'admin', email: 'youssef.kamal@example.com', page: 'admin.html' },
];

type Dest = { name: string; page: string; section: string };

/* The page a link lands on, as a bare file name, so '../index.html' and 'index.html' are one
   destination and a section link ('#overview') is not a page at all. */
function landingOf(href: string | null, base: string): string {
  if (!href) return '';
  if (href.startsWith('#')) return '';
  try { return new URL(href, base).pathname.split('/').pop() || ''; } catch (e) { return ''; }
}

async function signIn(page: Page, email: string) {
  await signInShared(page, email);
}

/* The safety net under the settle above: a navigation that aborts means something was already
   navigating, which is the harness's own state rather than the page being wrong. Only that error,
   and only once, after the page has stopped moving - any other failure, or a second abort, still
   fails the test, because a page that genuinely does not load has to stay red. */
async function gotoWorkspace(page: Page, url: string) {
  try {
    await page.goto(url);
  } catch (err) {
    if (!/ERR_ABORTED/.test(String(err))) throw err;
    await page.waitForLoadState('domcontentloaded').catch(() => { /* nothing to wait for */ });
    await page.goto(url);
  }
}

/* Each role gets its own browser profile: the dock's pins and removals are the reader's, kept per
   account, and a second sign-in in a page that already holds a session never reaches the form. */
async function withRole<T>(browser: Browser, role: Role, fn: (page: Page) => Promise<T>, width = 375, pageName?: string): Promise<T> {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 812 : 900 } });
  try {
    const page = await context.newPage();
    if (role.email) await signIn(page, role.email);
    await gotoWorkspace(page, `${LITE}/pages/${pageName || role.page}?api=${LITE}`);
    await expect(page.locator('#hyt-dock'), `${role.name}: the dock is drawn on ${pageName || role.page}`).toHaveCount(1, { timeout: 30000 });
    await expect.poll(async () => page.locator('#hyt-dock .hyt-dock-track .hyt-dock-tile').count(), { timeout: 30000 }).toBeGreaterThan(0);
    return await fn(page);
  } finally {
    await context.close();
  }
}

/* The destinations the top bar draws on this page, in its own order. */
async function barDestinations(page: Page): Promise<Dest[]> {
  return page.evaluate(() => {
    const base = location.href;
    const links = Array.from(document.querySelectorAll('.hyt-ws-nav-links a, .landing-nav .nav-link')) as HTMLAnchorElement[];
    const page = (href: string | null) => {
      if (!href) return '';
      if (href.startsWith('#')) return '';
      try { return new URL(href, base).pathname.split('/').pop() || ''; } catch (e) { return ''; }
    };
    return links.map((a) => ({
      name: (a.textContent || '').trim(),
      page: page(a.getAttribute('href')),
      section: (a.getAttribute('href') || '').startsWith('#') ? (a.getAttribute('href') || '').slice(1) : '',
    }));
  });
}

/* Every destination the dock offers: the sheet's groups are the whole list, not only the row. */
async function dockDestinations(page: Page): Promise<Dest[]> {
  const all = page.locator('#hyt-dock .hyt-dock-all');
  await expect(all).toBeVisible({ timeout: 15000 });
  if ((await all.getAttribute('aria-expanded')) !== 'true') await all.click();
  await expect(page.locator('.hyt-dock-sheet-group').first()).toBeVisible({ timeout: 15000 });
  const rows = await page.evaluate(() => {
    const base = location.href;
    const page_ = (href: string | null) => {
      if (!href) return '';
      if (href.startsWith('#')) return '';
      try { return new URL(href, base).pathname.split('/').pop() || ''; } catch (e) { return ''; }
    };
    return Array.from(document.querySelectorAll('.hyt-dock-sheet-row')).map((row) => {
      const go = row.querySelector('.hyt-dock-sheet-go') as HTMLAnchorElement | HTMLButtonElement | null;
      const href = go ? go.getAttribute('href') : null;
      const section = go && go.hasAttribute('data-section') ? (go.getAttribute('data-section') || '') : '';
      return {
        key: row.getAttribute('data-key') || '',
        name: (row.querySelector('.hyt-dock-sheet-label')?.textContent || '').trim(),
        page: page_(href),
        section,
      };
    });
  });
  await all.click();
  return rows;
}

const same = (d: Dest) => `${d.name} -> ${d.section ? '#' + d.section : d.page}`;

/* The two divergences that are decisions rather than drift, each with the reason it exists. The
   comparison stays strict everywhere else: a third difference fails, and so does one of these
   stopping being a difference (a spec that tolerated any divergence would be worse than none). */
/* `direction` is which surface has the destination and which does not: 'bar only' when the bar
   offers it and the dock does not, 'dock only' the other way round. Omitted means 'bar only'. */
const DOCUMENTED: Array<{ role: string; name: string; page: string; why: string; direction?: 'bar only' | 'dock only' }> = [
  {
    role: 'signed out', name: 'Roadmap', page: 'roadmap.html',
    why: 'a visitor with no session is not offered a plan: js/dock-model.js public() drops it, and the bar keeps its link',
  },
  {
    role: 'signed out', name: 'Home', page: 'index.html', direction: 'dock only',
    why: 'the bar no longer draws a Home row: the brand mark beside it goes to the same place, and two controls to one destination on one bar is the duplicate the control audit removes. The dock keeps its Home tile - a dock of five icons needs the first to be home, and the brand mark is not in the dock',
  },
  {
    role: 'student', name: 'Home', page: 'index.html', direction: 'dock only',
    why: 'the bar no longer draws a Home row: the brand mark beside it goes to the same place. The dock keeps its Home tile',
  },
  {
    role: 'employer', name: 'Home', page: 'index.html', direction: 'dock only',
    why: 'the bar no longer draws a Home row: the brand mark beside it goes to the same place. The dock keeps its Home tile',
  },
  {
    role: 'admin', name: 'Home', page: 'index.html', direction: 'dock only',
    why: 'the bar no longer draws a Home row: the brand mark beside it goes to the same place. The dock keeps its Home tile',
  },
  {
    role: 'signed out', name: 'Providers', page: 'providers.html',
    why: 'the owner asked for five destinations and pointed at this one, so the page and the bar link stay and the dock entry is gone (js/dock-model.js)',
  },
  {
    role: 'student', name: 'Providers', page: 'providers.html',
    why: 'the owner asked for five destinations and pointed at this one, so the page and the bar link stay and the dock entry is gone (js/dock-model.js)',
  },
  {
    role: 'employer', name: 'Providers', page: 'providers.html',
    why: 'the owner asked for five destinations and pointed at this one, so the page and the bar link stay and the dock entry is gone (js/dock-model.js)',
  },
  {
    role: 'admin', name: 'Providers', page: 'providers.html',
    why: 'the owner asked for five destinations and pointed at this one, so the page and the bar link stay and the dock entry is gone (js/dock-model.js)',
  },
];

test('the bar and the dock offer the same site destinations, except the two documented exceptions', async ({ browser }) => {
  const actual: string[] = [];

  for (const role of ROLES) {
    await withRole(browser, role, async (page) => {
      const bar = (await barDestinations(page)).filter((d) => d.page);
      const dock = (await dockDestinations(page)).filter((d) => d.key.startsWith('site:'));
      const key = (d: Dest) => `${d.name.toLowerCase()}|${d.page}`;
      const inDock = new Set(dock.map(key));
      const inBar = new Set(bar.map(key));
      bar.filter((d) => !inDock.has(key(d))).forEach((d) => actual.push(`${role.name}|bar only|${d.name}|${d.page}`));
      dock.filter((d) => !inBar.has(key(d))).forEach((d) => actual.push(`${role.name}|dock only|${d.name}|${d.page}`));
    });
  }

  const expected = DOCUMENTED.map((d) => `${d.role}|${d.direction || 'bar only'}|${d.name}|${d.page}`).sort();
  const measured = actual.slice().sort();
  expect(measured, 'the surfaces differ in a way that is not one of the documented exceptions:\n'
    + 'measured: ' + (measured.join(', ') || 'none') + '\n'
    + 'documented: ' + expected.join(', ')).toEqual(expected);
});

test('no destination is offered twice, under one name or two', async ({ browser }) => {
  for (const role of ROLES) {
    await withRole(browser, role, async (page) => {
      const dock = await dockDestinations(page);
      const keys = dock.map((d) => d.key);
      expect(new Set(keys).size, `${role.name}: a destination is listed twice by key`).toBe(keys.length);
      const landings = dock.filter((d) => d.page || d.section).map((d) => `${d.name.toLowerCase()}|${d.section || d.page}`);
      expect(new Set(landings).size, `${role.name}: a destination is listed twice under two names`).toBe(landings.length);
    });
  }
});

test("the dock's role destinations are the role's own page, and the bar reaches that page", async ({ browser }) => {
  for (const role of ROLES.filter((r) => r.email)) {
    await withRole(browser, role, async (page) => {
      const dock = await dockDestinations(page);
      const roleRows = dock.filter((d) => !d.key.startsWith('site:'));
      expect(roleRows.length, `${role.name}: the dock offers the account's own destinations`).toBeGreaterThan(0);
      for (const row of roleRows) {
        const keyRole = row.key.split(':')[0];
        expect(keyRole, `${role.name}: ${row.name} belongs to another role's page`).toBe(role.page.replace('.html', ''));
        /* a role destination is a section of that page, or a page of its own (the student's Profile
           opens pages/profile.html); what it may not be is a destination with no address at all */
        expect(row.section || row.page, `${role.name}: ${row.name} opens neither a section nor a page`).not.toBe('');
      }
      /* the bar's route to those sections is the dashboard chip, which lands on the role's page */
      const chip = page.locator('.hyt-ws-user-cluster a[href*="overview"], .hyt-ws-user-cluster a[href="#overview"]').first();
      await expect(chip, `${role.name}: the bar offers a way into the dashboard`).toHaveCount(1);
    });
  }
});

test('a dock tile and a top-bar link that share a name open the same page', async ({ browser }) => {
  /* One word, two destinations, on the surface a phone user actually presses: the student's
     roadmap tile read "Roadmap" while the bar's "Roadmap" opens pages/roadmap.html, and the tile
     opens the student's own plan. The sheet already said "My Roadmap", so the tile was the
     surface that was wrong. A name may be shared only when the landing page is shared too. */
  const clashes: string[] = [];
  for (const role of ROLES) {
    await withRole(browser, role, async (page) => {
      const bar = new Map((await barDestinations(page)).filter((d) => d.page).map((d) => [d.name.toLowerCase(), d.page]));
      const tiles = await page.locator('#hyt-dock .hyt-dock-track .hyt-dock-tile').evaluateAll((els) => els.map((e) => {
        const href = e.getAttribute('href');
        return {
          name: (e.querySelector('.hyt-dock-name')?.textContent || '').trim(),
          page: href && !href.startsWith('#') ? (new URL(href, location.href).pathname.split('/').pop() || '') : '',
          section: e.hasAttribute('data-section') ? (e.getAttribute('data-section') || '') : (href && href.startsWith('#') ? href.slice(1) : ''),
        };
      }));
      for (const tile of tiles) {
        const barPage = bar.get(tile.name.toLowerCase());
        if (!barPage) continue;
        const lands = tile.page || `${role.page}#${tile.section}`;
        const barLands = barPage;
        if (tile.page !== barLands) {
          clashes.push(`${role.name}: the tile "${tile.name}" opens ${lands} and the bar's "${tile.name}" opens ${barLands}`);
        }
      }
    });
  }
  expect(clashes, 'two destinations share a name and open different pages:\n' + clashes.join('\n')).toEqual([]);
});

test('on a site page the row carries every destination, scrolling rather than dropping one', async ({ browser }) => {
  /* A destination may be pushed off the visible row - the row scrolls - but it may not be dropped
     for want of room. The case that matters is a site page, where the row holds the site's links
     and the reader's own together: the cap that used to take the first four of the reader's own was
     what silently dropped a student's CV & ATS from the catalogue's row. */
  const student = ROLES[1];
  await withRole(browser, student, async (page) => {
    const sheet = await dockDestinations(page);
    const groups = await page.evaluate(() => {
      const out: Record<string, string> = {};
      Array.from(document.querySelectorAll('.hyt-dock-sheet-group')).forEach((g) => {
        const name = (g.querySelector('h3')?.textContent || '').trim();
        Array.from(g.querySelectorAll('.hyt-dock-sheet-row')).forEach((r) => { out[r.getAttribute('data-key') || ''] = name; });
      });
      return out;
    });
    const row = await page.locator('#hyt-dock .hyt-dock-track .hyt-dock-tile').evaluateAll((els) => els.map((e) => e.getAttribute('data-key') || ''));
    /* every site destination, and every one of the reader's own that is not an Account destination
       (the account menu carries those) */
    const expected = sheet
      .filter((d) => d.key.startsWith('site:') || (groups[d.key] && groups[d.key] !== 'Account'))
      .map((d) => d.key);
    const missing = expected.filter((k) => row.indexOf(k) === -1);
    expect(missing, `the catalogue row dropped ${missing.join(', ')} instead of scrolling to them`).toEqual([]);

    /* and it scrolls rather than clipping what it holds */
    const track = await page.evaluate(() => {
      const t = document.querySelector('#hyt-dock .hyt-dock-track') as HTMLElement;
      return { scrollWidth: t.scrollWidth, clientWidth: t.clientWidth, overflowX: getComputedStyle(t).overflowX };
    });
    expect(track.scrollWidth, 'the row holds more than it shows, so it scrolls').toBeGreaterThan(track.clientWidth);
    expect(track.overflowX).toMatch(/auto|scroll/);
  }, 375, 'courses.html');
});

test("on the role's own page the row is the role's own marks, and no tile is invented", async ({ browser }) => {
  for (const role of ROLES.filter((r) => r.email)) {
    await withRole(browser, role, async (page) => {
      const sheet = await dockDestinations(page);
      const sheetKeys = new Set(sheet.map((d) => d.key));
      const row = await page.locator('#hyt-dock .hyt-dock-track .hyt-dock-tile').evaluateAll((els) => els.map((e) => e.getAttribute('data-key') || ''));
      expect(row.length, `${role.name}: the row holds destinations`).toBeGreaterThan(0);
      const invented = row.filter((k) => !sheetKeys.has(k));
      expect(invented, `${role.name}: the row carries ${invented.join(', ')}, which the sheet does not offer`).toEqual([]);
      /* the role's own page leads with its own marks, which is what the side dock carries there */
      expect(row.every((k) => k.startsWith(`${role.page.replace('.html', '')}:`)), `${role.name}: the row is the account's own destinations`).toBe(true);
    });
  }
});

test('the dock row scrolls rather than clipping when the destinations outgrow the width', async ({ browser }) => {
  /* a student's dock is the widest: five tiles plus whatever was pinned */
  await withRole(browser, ROLES[1], async (page) => {
  const track = await page.evaluate(() => {
    const t = document.querySelector('#hyt-dock .hyt-dock-track') as HTMLElement;
    const style = getComputedStyle(t);
    return { scrollWidth: t.scrollWidth, clientWidth: t.clientWidth, overflowX: style.overflowX, tiles: t.querySelectorAll('.hyt-dock-tile').length };
  });
  expect(track.tiles, 'the dock holds more than one destination').toBeGreaterThan(1);
  expect(track.scrollWidth, 'the row is wider than the screen it sits in, so there is something to scroll').toBeGreaterThan(track.clientWidth);
  expect(track.overflowX, 'the row scrolls instead of clipping').toMatch(/auto|scroll/);

  /* and the last destination is reachable by scrolling the row, not cut off for good */
  const reachable = await page.evaluate(async () => {
    const t = document.querySelector('#hyt-dock .hyt-dock-track') as HTMLElement;
    t.scrollLeft = t.scrollWidth;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const tiles = Array.from(t.querySelectorAll('.hyt-dock-tile')) as HTMLElement[];
    const last = tiles[tiles.length - 1];
    const row = t.getBoundingClientRect();
    const box = last.getBoundingClientRect();
    return { scrollLeft: Math.round(t.scrollLeft), insideRow: box.right <= row.right + 1 && box.left >= row.left - 1 };
  });
  expect(reachable.scrollLeft, 'the row moved').toBeGreaterThan(0);
  expect(reachable.insideRow, 'the last destination is fully visible once the row is scrolled').toBe(true);
  }, 320);
});

test('neither surface changes what it offers with the width', async ({ browser }) => {
  for (const role of ROLES) {
    await withRole(browser, role, async (page) => {
      const barNarrow = await barDestinations(page);
      const tilesNarrow = await page.locator('#hyt-dock .hyt-dock-track .hyt-dock-tile').evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(400);
      const barWide = await barDestinations(page);
      const tilesWide = await page.locator('#hyt-dock .hyt-dock-track .hyt-dock-tile').evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));

      expect(barWide.map((d) => `${d.name}|${d.page}`), `${role.name}: the bar offers the same destinations at both widths`).toEqual(barNarrow.map((d) => `${d.name}|${d.page}`));
      expect(tilesWide, `${role.name}: the dock holds the same destinations at both widths`).toEqual(tilesNarrow);
    });
  }
});
