import { test, expect, Page } from '@playwright/test';

/* The profile's radar, on the For you panel: the track a reader is aiming at, and the skills they
 * have evidence of, on one view rather than a toggle between them.
 *
 * What these hold:
 *   - a track that records skills draws a shape, and the card says what the shape is a share of,
 *     because a share of a subset is only honest when the subset is named;
 *   - the evidence marks are counted from what the profile knows, and the sentence says how many of
 *     the axes that is;
 *   - a track whose courses record no skill says which thing is missing instead of drawing a shape
 *     that would read as a low score;
 *   - a profile with nothing yet says what to do rather than drawing an empty chart.
 */

/* The suite's lite server, where the API lives (playwright.config.ts). The static host serves the
   files with nothing behind them, so a sign-up form submitted there never left auth.html and every
   test in this file timed out on the wait below - ten failures with no radar in them. The account is
   registered against the API and the form signs in there, which is the route every other spec in
   this suite takes (tests/support/sign-in.ts). */
const LITE = 'http://127.0.0.1:4322';

async function signUp(page: Page) {
  const email = 'radar-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '@example.com';
  const registration = await page.request.post(`${LITE}/api/v1/auth/register`, {
    data: { name: 'Radar Student', email, password: 'HuntYourTrack2026!', role: 'student' }
  });
  expect(registration.status(), 'the account is registered against the lite API').toBe(201);
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill('HuntYourTrack2026!');
  await page.locator('#login-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  /* The redirect lands before the token does, and everything this spec saves is gated on
     isAuthenticated(), which is the token, not the cached user object. A save pressed in that gap
     goes to the guest mirror and the account never hears of it, so the dashboard's own figure and
     caption read back empty after the reload and the test times out on a save that did happen.
     Wait for the same three places isAuthenticated() reads. */
  await page.waitForFunction(() => {
    const w = window as any;
    return Boolean(
      (w.HYT_API && typeof w.HYT_API.getToken === 'function' && w.HYT_API.getToken())
      || window.sessionStorage.getItem('hyt_token')
      || window.localStorage.getItem('hyt_token')
    );
  }, null, { timeout: 20000 });
  await page.waitForFunction(() => (window as any).HYT_FOR_YOU && (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
}

/* Put a profile on the account, then make the panel draw from it, and only then hand the reader
 * host back.
 *
 * Three waits, and each one is for a thing rather than for a timeout:
 *
 *   the write landed - the profile reads back with the role this call asked for. `saveProfile` is a
 *   no-op when the page does not yet know which account it is signed in as (`profileKey()` is empty
 *   until the session is resolved), so a test that wrote and walked away could be looking at a
 *   reader drawn from an empty profile and would wait out its timeout for a chart that was never
 *   asked for.
 *
 *   the catalogue arrived - the reader is drawn from it, and the radar needs its rows.
 *
 *   the panel drew from this profile - a goto to a hash on the page the browser is already on is a
 *   same-document navigation: the section is shown, but the panel it already built is not rebuilt.
 *   So the tab is pressed the way a person presses it, which is what redraws the reader. When the
 *   panel has not been built yet there is no tab to press and the mount that follows reads the
 *   profile this call just wrote, so both orders end with the reader drawn from this profile.
 */
async function withProfile(page: Page, profile: Record<string, unknown>) {
  await page.evaluate((p) => (window as any).HYT_FOR_YOU.saveProfile(p), profile);
  await page.waitForFunction((saved) => {
    const w = window as any;
    const p = w.HYT_FOR_YOU && w.HYT_FOR_YOU.profile();
    return !!p && String(p.targetRole || '') === String(saved);
  }, profile.targetRole, { timeout: 20000 });
  /* Absolute, on the origin the sign-in happened on. Playwright resolves a relative goto against
     the config's baseURL - the static host - so this landed on 4321 with no session, the For you
     tabs never rendered there, and the whole file waited 60s for a tab that could not exist. */
  await page.goto(`${LITE}/pages/student.html#for-you`);
  /* The tabs and the chart are drawn by the pass that has the catalogue, not by the first paint:
     the store starts on a five-row seed and replaces it when the 11.7 MB file lands. Waiting for
     "more than zero" therefore passed on the seed and the tab was still not in the DOM, which is
     why this read a red on a loaded runner. The gate is the store's own word for "the catalogue is
     here", the same one the recommendation guards use. */
  await page.waitForFunction(() => (window as any).HYT_FOR_YOU && (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses().length > 0
    && typeof (window as any).HYT_CATALOG.catalogueLoaded === 'function'
    && (window as any).HYT_CATALOG.catalogueLoaded(), null, { timeout: 60000 });
  await drawReader(page);
  const host = page.locator('#hyt-fy-reader-courses');
  await host.waitFor({ state: 'visible', timeout: 20000 });
  return host;
}

/* Redraw the reader from the profile in hand. The tab press is the product's own path
 * (selectTab -> renderTab), so the chart is built by the same code a reader's click builds it with,
 * not by a test-only hook. */
async function drawReader(page: Page) {
  const tab = page.locator('#hyt-fy-tab-courses');
  if (await tab.count()) {
    await tab.click();
    return;
  }
  await page.waitForSelector('#hyt-fy-tab-courses', { timeout: 60000 });
  await page.locator('#hyt-fy-tab-courses').click();
}

test('a track that records skills draws its shape, and the card names the denominator', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await signUp(page);
  const host = await withProfile(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] });

  await expect(host.locator('.hyt-fy-radar-box')).toBeVisible();
  await expect(host.locator('.hyt-fy-radar-labels span')).not.toHaveCount(0);
  /* The two sentences that used to explain the chart are gone on purpose (23 December): the facts
     they carried ride on the things they described. The track's course count and how many of them
     record a skill are the figures line under the chart; the evidence count is the key's "N of M",
     with the definition of evidence in its title. Each of those is asserted, and so is the absence
     of the prose, so a return of the sentences fails here. */
  /* The figures line is "Your <track> track · 4,064 courses · 2,421 record a skill" (frontend/js/
     for-you.js builds it as name, total, skilled). This pattern used to require a word between the
     number and "courses" - it was written against an earlier sentence that read "4,064 Software
     Engineering courses" - and it stopped matching the page that replaced it, not the other way
     round. The two numbers and the two clauses are what the test is for. */
  await expect(host.locator('.hyt-fy-radar-figures')).toContainText(/[\d,]+ courses · [\d,]+ record a skill/);
  await expect(host.locator('.hyt-fy-radar-key-count')).toContainText(/\d+ of \d+/);
  await expect(host.locator('.hyt-fy-radar-key-count')).toHaveAttribute('title', /Evidence means/);
  await expect(host).not.toContainText(/The outline is the share of/);
  await expect(host).not.toContainText(/The track is the one your target role reads like/);
  await expect(host).not.toContainText(/You have evidence of \d+ of these/);

  /* One read, not two. The panel is redrawn when the catalogue lands (for-you.js re-renders the
     tab on hyt:catalogUpdated) and a redraw replaces the reader's whole subtree, so a count taken
     before it and a sentence taken after it describe two different drawings. Inside one evaluate
     the DOM cannot be swapped between the two reads. */
  const drawn = await host.evaluate((reader: HTMLElement) => ({
    marks: reader.querySelectorAll('.hyt-fy-radar-mark').length,
    keyCount: ((reader.querySelector('.hyt-fy-radar-key-count') as HTMLElement | null)?.textContent || '').trim(),
  }));
  /* The key reads "2 of 8 skills" - frontend/js/for-you.js writes the word after the axes count.
     This parse expected it to end at the number, so it read -1 against a page that was right. */
  const said = Number((/^(\d+) of \d+ skills$/.exec(drawn.keyCount) || [])[1] || -1);
  expect(drawn.marks, 'the marks on the chart are the skills the key counts').toBe(said);

  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth
  }));
  expect(overflow.scroll, 'the chart does not push the page sideways at 1280').toBeLessThanOrEqual(overflow.client + 1);
});

test('a track whose courses record no skills says which thing is missing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await signUp(page);
  /* The role has to name a track whose courses really do record no skills, and this one moved:
     when this test was written the Design track's courses recorded none, and by 23 December 2026
     the page counts 98 of its 929 courses as recording a skill, so it draws a radar - correctly.
     A role of Agriculture still lands on a track with none. The fixture has drifted a second time
     since: the role now reads the "agriculture" track, whose label is "Agriculture" (18 courses),
     not the "sustainable-agriculture" track it read when this comment was written (28, labelled
     "Sustainable Agriculture") - frontend/js/labels.js holds both as separate names. The page was
     right again and the expected words were the stale half; the sentence this test exists to hold
     is the same one. */
  const host = await withProfile(page, { targetRole: 'Agriculture', skills: ['Figma'] });

  await expect(host).toContainText(/do not record skills yet/);
  await expect(host).toContainText(/Agriculture courses, and none of them lists a skill/);
  await expect(host).toContainText(/gap in the catalogue, not a reading of you/);
  await expect(host.locator('.hyt-fy-radar-box')).toHaveCount(0);
});

test('a profile with nothing yet draws no chart, and no sentence about the chart it did not draw', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await signUp(page);
  const host = await withProfile(page, { targetRole: '', skills: [] });

  /* The heading and the sentence under it used to stand in for the chart: a title, then one line
     explaining what the chart would have shown. Both are gone - the block is not drawn when there
     is nothing to plot - so the assertion is that neither exists, not that the old words do. */
  await expect(host.locator('.hyt-fy-radar-head')).toHaveCount(0);
  await expect(host.locator('.hyt-fy-radar-box')).toHaveCount(0);

  /* And the other half, in the same test: the same page, once the profile names a role and skills,
     draws the block and its marks. Without this half a regression that stopped the radar drawing
     at all would leave this test green. */
  const drawn = await withProfile(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] });
  await expect(drawn.locator('.hyt-fy-radar-head')).toHaveCount(1);
  await expect(drawn.locator('.hyt-fy-radar-box')).toBeVisible();
  expect(await drawn.locator('.hyt-fy-radar-mark').count(), 'the marks are drawn once the profile can be plotted')
    .toBeGreaterThan(0);
});

/* The saved figure the dashboard draws, and the number inside it.
 *
 * This read a caption, twice over. It used to be #kpi-saved-caption, and that id left the document
 * when the old KPI band was retired (frontend/pages/student.html, the note above drawnRows). It then
 * read .hyt-kpi-caption inside the frame's figure row, which printed "3 courses" - the split by kind.
 * Since 29 December that caption is deliberately empty: the split belongs to My Track and the Saved
 * page, and the dashboard carries one Saved number (frontend/js/student-frame.js, the Saved caption).
 * The case's subject is unchanged - the radar counts the same saved courses the dashboard counts - so
 * it is read off the figure's own value in the same link, not off a string the page no longer prints. */
const SAVED_FIGURE_VALUE = '.sf-figure-link[href="#saved"] .hyt-kpi-value';

test('the radar counts the same saved courses the dashboard counts', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signUp(page);
  /* The three saves go to the account, so the session has to be live before they are made: pressed
     in the gap between the redirect and the token, toggleFavorite writes the browser mirror instead
     and the dashboard counts nothing. */
  await page.waitForFunction(() => {
    const w = window as any;
    return !!(w.HYT_SERVER && w.HYT_SERVER.on && w.HYT_SERVER.on() && w.HYT_SERVER.token && w.HYT_SERVER.token());
  }, null, { timeout: 20000 });
  /* The catalogue has to be the real one before three courses are chosen from it: the store starts
     on a five-row seed, and a pick made against the seed finds none of this track. */
  await page.waitForFunction(() => (window as any).HYT_CATALOG && (window as any).HYT_CATALOG.catalogueLoaded
    && (window as any).HYT_CATALOG.catalogueLoaded(), null, { timeout: 60000 });
  const saved = await page.evaluate(() => {
    const w = window as any;
    w.HYT_FOR_YOU.saveProfile({ targetRole: 'Data Analyst', skills: ['SQL'] });
    /* The chart is drawn for the track the profile points at, and only a saved course inside that
       track's rows counts as evidence for it (for-you.js's radarShape reads row.savedWithSkill). So
       the three courses are chosen from that track, taken from the page's own context rather than
       from a slug written here - `c.track === 'data-science'` was a fixture that died of a rename,
       saved nothing, and left this guard reading an empty caption. */
    const ctx = (w.HYT_FOR_YOU.contextFor ? w.HYT_FOR_YOU.contextFor({}) : w.HYT_FOR_YOU.context()) || {};
    const tracks = Object.keys(ctx.targetTracks || {}).map((t) => t.toLowerCase());
    const inTrack = (c: any) => tracks.indexOf(String(c.track || '').toLowerCase()) >= 0
      || tracks.indexOf(String(c.faculty || '').toLowerCase()) >= 0;
    const courses = w.HYT_CATALOG.getAllCourses()
      .filter((c: any) => Array.isArray(c.skills) && c.skills.length && inTrack(c))
      .slice(0, 3);
    courses.forEach((c: any) => w.HYT_CATALOG.toggleFavorite('course', c.id));
    return {
      count: courses.length,
      ids: courses.map((c: any) => c.id),
      skills: courses.reduce((all: string[], c: any) => all.concat(c.skills.map((s: string) => String(s).toLowerCase())), [] as string[]),
    };
  });
  expect(saved.count, 'three courses of the profile\'s own track carry skills').toBe(3);
  /* The account, not the browser mirror. toggleFavorite writes the account when the session is
     live and the browser's own list when it is not, and the two look the same from here - which is
     why this spec used to fail with the dashboard counting nothing while the chart drew three. The
     guard is the account's own rows, because that is the thing the caption is built from; waiting
     for the caption to be non-empty would let a wrong count through, and a wrong count is the
     fault this test exists to catch. */
  await expect.poll(async () => page.evaluate(async () => {
    const w = window as any;
    try {
      const rows = await w.HYT_SERVER.saves.list('course');
      return Array.isArray(rows) ? rows.length : -1;
    } catch (err) {
      return -1;
    }
  }), { timeout: 30000 }).toBe(3);
  const savedSkills = saved.skills;
  /* the same three waits as withProfile: the saves and the profile landed, the catalogue arrived,
     and the panel was asked to draw from them - then the chart is a normal assertion, not a timeout
     that happens to be long enough today */
  await page.waitForFunction((want) => {
    const w = window as any;
    const p = w.HYT_FOR_YOU && w.HYT_FOR_YOU.profile();
    return !!p && String(p.targetRole || '') === String(want);
  }, 'Data Analyst', { timeout: 20000 });
  /* The overview first: the dashboard writes its saved caption when the overview is drawn, and a
     page opened straight at #for-you never draws it, so the comparison had nothing to read. The
     address is absolute and on the origin the sign-in happened on - Playwright resolves a relative
     goto against the config's baseURL, the static host, where there is no session at all. */
  await page.goto(`${LITE}/pages/student.html#overview`);
  await page.waitForFunction(() => (window as any).HYT_CATALOG && (window as any).HYT_CATALOG.getAllCourses().length > 0,
    null, { timeout: 60000 });
  await expect.poll(async () => ((await page.locator(SAVED_FIGURE_VALUE).textContent()) || '').replace(/\s+/g, ' ').trim(),
    { timeout: 20000 }).toBe('3');
  await page.goto(`${LITE}/pages/student.html#for-you`);
  await page.waitForFunction(() => (window as any).HYT_CATALOG && (window as any).HYT_CATALOG.getAllCourses().length > 0,
    null, { timeout: 60000 });
  await drawReader(page);
  const host = page.locator('#hyt-fy-reader-courses');
  await host.waitFor({ state: 'visible', timeout: 20000 });
  await expect(host.locator('.hyt-fy-radar-box')).toBeVisible();

  /* The dashboard's own figure for the same three courses, from the same saved ids.
   *
   * The text, not the painted text. innerText is the empty string for an element the page is not
   * showing, and on the mobile project the section on screen is For you (the page is opened at
   * #for-you), so the dashboard's KPI card is not rendered even after its figure is filled - which
   * is why this poll received "" for twenty seconds at 375 in shard 10 while passing at 1440.
   * textContent is the figure's own content, a dash until the dashboard's render writes the
   * number into it, so the poll is waiting for that render and nothing else. */
  await expect.poll(async () => ((await page.locator(SAVED_FIGURE_VALUE).textContent()) || '').replace(/\s+/g, ' ').trim(),
    { timeout: 20000 }).toBe('3');

  /* Every axis the reader has evidence for is marked, and no other: the evidence is the profile's
   * own skills plus the skills on the courses the dashboard is counting. */
  /* the axes and the marks out of one drawing, for the same reason as above: two reads can be
     separated by a redraw, and then the count and the axis list are not the same chart */
  const chart = await host.evaluate((reader: HTMLElement) => ({
    axes: Array.from(reader.querySelectorAll('.hyt-fy-radar-labels span'))
      .map((a) => (a.textContent || '').trim().toLowerCase()),
    marks: reader.querySelectorAll('.hyt-fy-radar-mark').length,
  }));
  const axes = chart.axes;
  const expected = axes.filter((a) => a === 'sql' || savedSkills.indexOf(a) >= 0).length;
  expect(chart.marks, 'the marks are exactly the skills the saved courses and the profile carry').toBe(expected);
  await expect(host.locator('.hyt-fy-radar-key-count'),
    'the key counts the evidence against the axes it draws').toHaveText(new RegExp('^' + expected + ' of ' + axes.length + ' skills$'));
});

/* The chart's own box is the thing every name has to fit inside, and the key has to fit inside the
 * card that holds the chart. The first screenshot of this chart lost "generative ai" off the left
 * edge, because a name was anchored to a point on the ring and centred on it: half its width sat
 * past the box. The names are anchored to a column at the box's edge now, and this holds that at
 * the two widths the card is read at - 1,280, the desktop card, and 1,100, the narrow one it also
 * has to survive. Both are measured on the same drawn chart: the resize is CSS layout, not a
 * redraw, and the assertion is about where the names end up, not about when they were built.
 */
test('every axis name sits inside the chart box, and the key inside the card, at 1280 and 1100', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signUp(page);
  const host = await withProfile(page, { targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] });
  await expect(host.locator('.hyt-fy-radar-box')).toBeVisible();

  for (const width of [1280, 1100]) {
    await page.setViewportSize({ width, height: 1400 });
    await page.waitForTimeout(150);
    const geometry = await host.evaluate((reader: HTMLElement) => {
      const box = reader.querySelector('.hyt-fy-radar-box') as HTMLElement | null;
      const key = reader.querySelector('.hyt-fy-radar-key') as HTMLElement | null;
      const card = reader.querySelector('.hyt-fy-radar') as HTMLElement | null;
      if (!box || !key || !card) return null;
      const b = box.getBoundingClientRect();
      const inside = (r: DOMRect) => r.left >= b.left - 0.5 && r.right <= b.right + 0.5
        && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5;
      const names = Array.from(box.querySelectorAll('.hyt-fy-radar-labels span')) as HTMLElement[];
      const k = key.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      return {
        names: names.length,
        outside: names.filter((n) => !inside(n.getBoundingClientRect())).map((n) => (n.textContent || '').trim()),
        keyInCard: k.left >= c.left - 0.5 && k.right <= c.right + 0.5 && k.top >= c.top - 0.5,
        boxInCard: b.left >= c.left - 0.5 && b.right <= c.right + 0.5,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    expect(geometry, 'the chart drew at ' + width).not.toBeNull();
    expect(geometry!.names, 'there are names on the chart at ' + width).toBeGreaterThan(2);
    expect(geometry!.outside, 'every axis name is inside the chart box at ' + width).toEqual([]);
    expect(geometry!.keyInCard, 'the key sits inside the card at ' + width).toBe(true);
    expect(geometry!.boxInCard, 'the chart box sits inside the card at ' + width).toBe(true);
    expect(geometry!.overflow, 'the chart does not push the page sideways at ' + width).toBeLessThanOrEqual(1);
  }
});
