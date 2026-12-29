import { expect, test, type Page } from '@playwright/test';

const resetButton = (page: Page) => page.locator('.hyt-filter-toolbar .hyt-filter-reset-btn').first();

/* The rail's head draws numbers, not a sentence. filter-rail.js's mirror() paints the figures the
   page published and keeps any prose in the element's title, so this spec reads the figures - the
   thing a reader is shown - and asserts them exactly. His words of 22 December: the line was a
   paragraph and he wanted numbers. */
const headFigures = (page: Page) => page.locator('.hyt-filter-head-count .hyt-count-fig').evaluateAll(
  elements => elements.map(element => ({
    value: element.querySelector('.hyt-count-fig-value')?.textContent || '',
    label: element.querySelector('.hyt-count-fig-label')?.textContent || '',
  })));

const fmtN = (n: number) => n.toLocaleString('en-US');

/* A figure's value as a number: the head prints them with thousands separators. */
const figureNumber = (text: string) => Number(String(text).replace(/,/g, '')) || 0;

/* THE SHAPE A NARROWED HEAD PUBLISHES, AND WHY IT IS NOT TWO FIGURES.
   courses.html's narrowed branch (around line 1126) publishes what the grid drew, how many rows
   matched, and then the parts of that matching list - "catalogue courses", "added by admin" -
   leaving a part out when it is zero. The parts are the same two the unfiltered line names beside
   the site's lists, counted over the rows the reader is looking at, and they add up to the matching
   figure: that sum is the claim the line makes, so a part that ever counted a different list would
   fail here. The three specs that read this line used to expect exactly "shown+matching", which was
   the shape before the parts moved onto it; the page is right and the expectation was old copy. */
const NARROWED_FIGURES = /^shown\+matching(\+(catalogue courses|added by admin))*$/;
const narrowedLabels = async (page: Page) => (await headFigures(page)).map(figure => figure.label).join('+');

/* The site's three lists, read from the page's own facts rather than written down here: counts.json
   for the courses and internships the collectors counted, and the number of jobs the board lists
   (HYT_CATALOG.usableJob, the same rule the jobs page filters with). */
const siteFigures = (page: Page) => page.evaluate(async () => {
  const store = (window as any).HYT_CATALOG;
  const counts = (window as any).__hytCounts || {};
  const manual = (window as any).HYT_MANUAL;
  let handAdded: number | null = null;
  if (manual && manual.forKind) {
    try { handAdded = (await manual.forKind('course')).length; } catch { handAdded = null; }
  }
  return {
    /* counts.catalogueCourses, not counts.courses: the band's first figure says "courses from the
       catalogue" and, since 26 December, prints the catalogue's own count. counts.courses is that
       figure plus the rows an administrator added by hand, which the band prints beside it as
       "+N added by hand" - the three numbers for one list that the page now separates, and the
       filter line's "All N" is the two added together. */
    courses: counts.catalogueCourses || counts.courses || (store ? store.getAllCourses().length : 0),
    handAdded,
    internships: counts.internships ?? null,
    jobs: (window as any).__hytJobsListed ?? null,
  } as { courses: number; handAdded: number | null; internships: number | null; jobs: number | null };
});

/* An unfiltered catalogue shows the site's three lists - the same three the home page counts -
   because the number a reader reads has to be about the list they are looking at, and the whole
   catalogue is those three. They land one at a time (counts.json, then the jobs the board lists),
   so this waits for all three and then compares exactly. */
const expectSiteFigures = async (page: Page) => {
  await expect.poll(async () => {
    const site = await siteFigures(page);
    return [site.courses, site.internships, site.jobs].filter(value => value != null).length;
  }).toBe(3);
  /* FOUR FIGURES, NOT THREE, AND EACH ONE NAMES ITS SOURCE (24 December). The head splits the
     catalogue from the rows an administrator added by hand: "34,589 courses from the catalogue" and
     "+442 added by hand", then the internships and the jobs. This spec expected a single "courses"
     figure, which was the shape before the split, so it failed on a page that is more honest than
     the spec - a copy expectation, not a fault. The labels below are the page's own words, and every
     value is derived from the page's own facts: counts.json for the catalogue and the internships,
     the board for the jobs, and HYT_MANUAL.forKind('course') for the hand-added rows, which is the
     same rule the page counts them by. */
  await expect.poll(async () => (await siteFigures(page)).handAdded).not.toBeNull();
  const site = await siteFigures(page);
  await expect.poll(() => headFigures(page)).toEqual([
    { value: fmtN(site.courses), label: 'courses from the catalogue' },
    { value: '+' + fmtN(site.handAdded!), label: 'added by hand' },
    /* "internships from the catalogue", not "internships": 0297a1645 (#3063), "Every count names its
       source", added the clause deliberately - the courses page printed 318 from counts.json while the
       internships board printed 319 and named its parts - and the rail's head paints the label the
       page publishes. The spec was reading the sentence as it stood before that commit. */
    { value: fmtN(site.internships!), label: 'internships from the catalogue' },
    { value: fmtN(site.jobs!), label: 'jobs' },
  ]);
};

async function openRail(page: Page) {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  /* Press only when the button says the rail is shut: the rail opens on load at 1100 and above now, which is the filter default he asked for, so a
     press here closed it and this step then waited for an open the press had taken away. */
  if (await fold.isVisible() && (await fold.getAttribute('aria-expanded')) !== 'true') {
    await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
  }
}

async function pick(page: Page, id: string, value: string) {
  const selected = page.locator(`#${id}`);
  const option = selected.locator(`option[value=${JSON.stringify(value)}]`);
  await expect(option).toHaveCount(1);
  const trigger = page.locator(`#${id}-trigger`);
  await trigger.click();
  const panel = page.locator(`#${await trigger.getAttribute('aria-controls')}`);
  await panel.locator(`[role=option][data-value=${JSON.stringify(value)}]`).click();
  await expect(selected).toHaveValue(value);
  /* The trigger carries the option's mark before its label when a mark renders - a flag on the
     country facets, for one - so the label is the tail of the trigger's text, not all of it. */
  const label = (await option.textContent() || '').trim();
  expect(((await trigger.textContent()) || '').trim().endsWith(label)).toBe(true);
}

async function expectDefaults(page: Page) {
  const selects = await page.locator('.hyt-filter-toolbar select').evaluateAll(elements =>
    elements.map(element => {
      const select = element as HTMLSelectElement;
      const first = select.options[0];
      return { id: select.id, value: first.value, label: first.textContent || '' };
    }),
  );
  expect(selects.length).toBeGreaterThan(0);
  for (const { id, value, label } of selects) {
    await expect(page.locator(`#${id}`)).toHaveValue(value);
    /* Discipline has one face on this page and it is the chip row above the grid: its select is the
       value the page reads, deliberately out of the tab order and with no menu attached
       (courses.html, 22 December), so it has no trigger to read a label off. The chips are
       asserted just below, which is where a reader sees the same state. */
    const trigger = page.locator(`#${id}-trigger`);
    if (await trigger.count()) await expect(trigger).toHaveText(label);
  }
  const discipline = page.locator('#filter-discipline');
  if (await discipline.count()) {
    await expect(discipline).toHaveValue('all');
    /* The chip row is the discipline filter's visible state, so Reset has to leave it on the All
       chip - no group pressed, which is the row's own way of saying the whole list. */
    await expect(page.locator('#courses-subbar [aria-current=true]')).toHaveAttribute('data-subbar-group', '');
  }
  await expect(resetButton(page)).toBeHidden();
}

test('courses Reset restores every label, the unfiltered count and the URL across reload', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await openRail(page);
  const cards = page.locator('#courses-results-grid .hyt-unified-card');
  await expectSiteFigures(page);
  const unfiltered = await headFigures(page);
  await expect(cards).toHaveCount(24);

  /* United Kingdom with no language: 948 rows in the shipped catalogue, one of the 181
     region-and-language combinations that hold more than one row. The previous premise was
     "Other / not recorded" with no language, which intersected to a single row - course-sec-02,
     "Introduction to Cybersecurity" - and when a language fix corrected that row's language the
     intersection went to zero and this guard failed before it reached the interface. A premise
     that can be one row deep is a fixture that dies of a data correction, so this one names a
     country with hundreds of rows and cannot collapse that way. */
  await pick(page, 'filter-region', 'United Kingdom');
  await pick(page, 'filter-language', '__none');
  // Compare the list to the intersection, not either option's whole-catalogue count.
  // Derive it from the shipped rows so this guard survives the next catalogue refresh.
  const matches = await page.evaluate(() => {
    const store = (window as any).HYT_CATALOG;
    return store.getAllCourses().filter((row: { region?: string; country?: string; language?: string }) =>
      (row.region || row.country || '').trim() === 'United Kingdom' && !String(row.language || '').trim(),
    ).map((row: { id: string; faculty?: string }) => ({ id: row.id, discipline: row.faculty || '__none' }));
  }) as { id: string; discipline: string }[];
  const expectMatches = async (expected: typeof matches) => {
    const drawn = Math.min(24, expected.length);
    const total = expected.length.toLocaleString('en-US');
    /* The line counts what it drew against what it holds; there is no page number to print a
       range from any more, and no singular noun because the count is of records, not of one. */
    /* The line names the group a chip selected ("in No faculty recorded") where the rail's select
       left it counting groups ("in 2 groups"); both say the same thing about the same list, and the
       drawn and total figures this asserts are unchanged. */
    /* A narrowed list publishes its own figures instead: what it drew, how many rows matched, and
       the parts of the matching list (NARROWED_FIGURES above says why). Every one is read off the
       page - the shown figure has to be the number of rows the grid actually renders, the matching
       figure the number the filter reports, and the parts have to add up to it - so a figure that
       stopped counting anything could not pass this. */
    await expect.poll(() => cards.count()).toBeGreaterThan(0);
    const rendered = await cards.count();
    await expect.poll(() => narrowedLabels(page)).toMatch(NARROWED_FIGURES);
    const figures = await headFigures(page);
    expect(figures[0]).toEqual({ value: fmtN(rendered), label: 'shown' });
    expect(figures[1]).toEqual({ value: total, label: 'matching' });
    expect(figures.slice(2).reduce((sum, part) => sum + figureNumber(part.value), 0),
      'the figures after "matching" are its parts and add up to it').toBe(expected.length);
    await expect(cards).toHaveCount(drawn);
    const ids = new Set(expected.map(row => row.id));
    const renderedIds = await cards.evaluateAll(elements => elements.map(el => el.getAttribute('data-id')));
    expect(renderedIds.every(id => id !== null && ids.has(id))).toBe(true);
  };
  expect(matches.length, 'the fixture intersects on more than one row').toBeGreaterThan(1);
  await expectMatches(matches);
  /* The discipline to filter by is the one that holds the most of these rows, not whichever row
     happens to sort first: the largest group is the one that proves the filter narrows rather than
     empties, and it cannot be a group of one. */
  const byDiscipline = new Map<string, number>();
  for (const row of matches) byDiscipline.set(row.discipline, (byDiscipline.get(row.discipline) || 0) + 1);
  const discipline = [...byDiscipline.entries()].sort((a, b) => b[1] - a[1])[0][0];
  expect(byDiscipline.get(discipline)!, 'the chosen discipline holds more than one row').toBeGreaterThan(1);
  /* Discipline's face is the chip row above the grid, so this presses the chip a reader presses.
     The chip writes the same facet the rail select held, so every assertion after it - the count,
     the ?discipline= in the URL, Reset restoring all of it - reads exactly as it did before. */
  await page.locator(`.hyt-subbar-chip[data-subbar-group="${discipline}"]`).click();
  await expect(page.locator('#filter-discipline')).toHaveValue(discipline);
  await expectMatches(matches.filter(row => row.discipline === discipline));
  expect(new URL(page.url()).searchParams.get('discipline')).toBe(discipline);
  await resetButton(page).click();

  await expectDefaults(page);
  await expect.poll(() => headFigures(page)).toEqual(unfiltered);
  await expect(cards).toHaveCount(24);
  await expect(page).toHaveURL(/\/pages\/courses\.html$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hyt_course_state_v1') || 'null'))).toEqual({});

  const trigger = page.locator('#filter-region-trigger');
  await trigger.click();
  const panel = page.locator(`#${await trigger.getAttribute('aria-controls')}`);
  await expect(panel.locator('[aria-selected=true]')).toHaveText('All regions');
  await page.keyboard.press('Escape');

  await page.reload();
  await expect.poll(() => headFigures(page)).toEqual(unfiltered);
  await expect(cards).toHaveCount(24);
  await expectDefaults(page);
  await expect(page).toHaveURL(/\/pages\/courses\.html$/);
});

test('courses Reset from the empty result clears searches, sort and legacy URL state', async ({ page }) => {
  await page.goto('/pages/courses.html?sort=az&track=__none&keep=1');
  /* Narrowed by the address, the head publishes this list's figures rather than the site's lists:
     what it drew, how many rows matched, and the parts of the matching list (NARROWED_FIGURES). */
  await expect.poll(() => narrowedLabels(page)).toMatch(NARROWED_FIGURES);
  const addressFigures = await headFigures(page);
  expect(figureNumber(addressFigures[1].value), 'the address narrowed the list to something').toBeGreaterThan(0);
  expect(addressFigures.slice(2).reduce((sum, part) => sum + figureNumber(part.value), 0),
    'the parts of the matching list add up to it').toBe(figureNumber(addressFigures[1].value));
  await page.locator('#courses-q').fill('qzx-unused-course-filter-text-9');
  /* A query that matches nothing says zero of zero: the figures count this list, and this list is
     empty, so neither number can be carried over from before the query. */
  await expect.poll(() => headFigures(page)).toEqual([
    { value: '0', label: 'shown' },
    { value: '0', label: 'matching' },
  ]);
  const emptyReset = page.locator('#courses-results-grid').getByRole('button', { name: 'Reset Filters' });
  await emptyReset.click();
  await expectDefaults(page);
  await expect(page.locator('#courses-q')).toHaveValue('');
  await expect(page.locator('#hyt-topbar-search-input')).toHaveValue('');
  /* Reset leaves the whole catalogue, so the head publishes the site's three lists again. */
  await expectSiteFigures(page);
  await expect(page).toHaveURL(/\/pages\/courses\.html\?keep=1$/);
});

test('courses Reset cancels pending facets before the catalogue arrives', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  let seen = () => {};
  const requested = new Promise<void>(resolve => { seen = resolve; });
  /* The catalogue the page waits on before it can draw: data/catalogue-index.json, the file
     catalog-store.js reads the whole catalogue from. It used to be data/courses-catalog.json, and
     this route held that name; the page stopped asking for it, so the hold never landed and the
     test sat at `await requested` until it timed out. Both names match here so the hold follows
     whichever file the page draws from. */
  await page.route(url => /\/data\/(catalogue-index|courses-catalog)\.json$/.test(url.pathname), async route => {
    seen();
    await held;
    await route.continue();
  });
  await page.goto('/pages/courses.html?sort=az&region=Other+%2F+not+recorded&language=__none&page=2&keep=1');
  try {
    await requested;
    await openRail(page);
    await expect(page.locator('#filter-sort')).toHaveValue('az');
    await resetButton(page).click();
    await expect(page).toHaveURL(/\/pages\/courses\.html\?keep=1$/);
  } finally {
    release();
  }
  await expect(page.locator('#filter-language option[value="__none"]')).toBeAttached();
  await expectDefaults(page);
  await expectSiteFigures(page);
  await expect(page).toHaveURL(/\/pages\/courses\.html\?keep=1$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hyt_course_state_v1') || 'null'))).toEqual({});
});

const otherCatalogues = [
  { path: 'internships', count: '#opp-results-count' as string | null, cards: '#opp-results-grid .hyt-unified-card',
    id: 'opp-region', query: '?region=Egypt&keep=1', search: 'opp-q', sort: ['opp-sort', 'az'] },
  { path: 'providers', count: '#hyt-prov-count' as string | null, cards: '#hyt-prov-list > .hyt-prov-card',
    id: 'hyt-prov-has', query: '', search: 'hyt-prov-q' },
  /* The jobs board prints no count line. His words of 22 December took "Showing 16 of 2,467 postings
     in 11 sections" away, because it counted the page's own drawing rather than the board, and
     jobs.js's countLine() now returns nothing for it. So this page has no line to read: the board's
     own rows say it came back, and the address says a filter is on. */
  { path: 'jobs', count: null as string | null, cards: '#hyt-job-list .hyt-job-card',
    id: 'hyt-job-country', query: '?country=Egypt&keep=1', search: 'hyt-job-q', sort: ['hyt-job-order', 'company'] },
];

for (const { path, count, cards, id, query, search, sort } of otherCatalogues) {
  test(`${path} Reset clears facet labels and restores the unfiltered results`, async ({ page }) => {
    await page.goto(`/pages/${path}.html`);
    const countLine = count ? page.locator(count) : null;
    const firstPage = page.locator(cards);
    /* What says the list is drawn, and what it holds. A page with a count line reads that line. The
       jobs board has none - his words of 22 December took "Showing 16 of 2,467 postings in 11
       sections" away, because it counted the page's own drawing rather than the board - so it reads
       its own section chips, where the same number lives now: the All chip counts the postings the
       filters left. */
    const boardState = () => countLine
      ? countLine.textContent().then(text => text || '')
      : page.locator('#hyt-job-index [data-subbar-group]').allTextContents().then(list => list.join('|'));
    await expect.poll(boardState).not.toBe('');
    await expect(firstPage.first()).toBeVisible({ timeout: 20000 });
    const unfiltered = await boardState();
    const numberDrawn = await firstPage.count();
    expect(numberDrawn).toBeGreaterThan(0);
    if (query) await page.goto(`/pages/${path}.html${query}`);
    await openRail(page);
    const options = page.locator(`#${id} option`);
    await expect(options.nth(1)).toBeAttached();
    const value = await options.nth(1).getAttribute('value');
    await pick(page, id, value!);
    if (sort) await pick(page, sort[0], sort[1]);
    await expect.poll(boardState).not.toBe(unfiltered);
    await resetButton(page).click();
    await expectDefaults(page);
    await expect(page.locator(`#${search}`)).toHaveValue('');
    await expect(page.locator('#hyt-topbar-search-input')).toHaveValue('');
    await expect.poll(boardState).toBe(unfiltered);
    await expect(firstPage).toHaveCount(numberDrawn);
    expect(new URL(page.url()).search).toBe(query ? '?keep=1' : '');
  });
}
