import { expect, test, type Page } from '@playwright/test';

const resetButton = (page: Page) => page.locator('.hyt-filter-toolbar .hyt-filter-reset-btn').first();

async function openRail(page: Page) {
  const fold = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  if (await fold.isVisible()) {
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
    await expect(page.locator(`#${id}-trigger`)).toHaveText(label);
  }
  await expect(resetButton(page)).toBeHidden();
}

test('courses Reset restores every label, the unfiltered count and the URL across reload', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await openRail(page);
  const count = page.locator('.hyt-filter-head-count');
  const cards = page.locator('#courses-results-grid .hyt-unified-card');
  await expect(count).toHaveText(/^Showing 24 of [\d,]+ records/);
  const unfiltered = await count.textContent();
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
    await expect(count).toHaveText(new RegExp(`^Showing ${drawn} of ${total} records(?: in [^·]+)?(?:$| · )`));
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
  await expect(count).toHaveText(unfiltered!);
  await expect(cards).toHaveCount(24);
  await expect(page).toHaveURL(/\/pages\/courses\.html$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hyt_course_state_v1') || 'null'))).toEqual({});

  const trigger = page.locator('#filter-region-trigger');
  await trigger.click();
  const panel = page.locator(`#${await trigger.getAttribute('aria-controls')}`);
  await expect(panel.locator('[aria-selected=true]')).toHaveText('All regions');
  await page.keyboard.press('Escape');

  await page.reload();
  await expect(count).toHaveText(unfiltered!);
  await expect(cards).toHaveCount(24);
  await expectDefaults(page);
  await expect(page).toHaveURL(/\/pages\/courses\.html$/);
});

test('courses Reset from the empty result clears searches, sort and legacy URL state', async ({ page }) => {
  await page.goto('/pages/courses.html?sort=az&track=__none&keep=1');
  const count = page.locator('.hyt-filter-head-count');
  await expect(count).toHaveText(/^Showing /);
  await page.locator('#courses-q').fill('qzx-unused-course-filter-text-9');
  const emptyReset = page.locator('#courses-results-grid').getByRole('button', { name: 'Reset Filters' });
  await emptyReset.click();
  await expectDefaults(page);
  await expect(page.locator('#courses-q')).toHaveValue('');
  await expect(page.locator('#hyt-topbar-search-input')).toHaveValue('');
  await expect(count).toHaveText(/^Showing 24 of [\d,]+ records/);
  await expect(page).toHaveURL(/\/pages\/courses\.html\?keep=1$/);
});

test('courses Reset cancels pending facets before the catalogue arrives', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  let seen = () => {};
  const requested = new Promise<void>(resolve => { seen = resolve; });
  await page.route('**/data/courses-catalog.json', async route => {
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
  await expect(page.locator('.hyt-filter-head-count')).toHaveText(/^Showing 24 of [\d,]+ records/);
  await expect(page).toHaveURL(/\/pages\/courses\.html\?keep=1$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hyt_course_state_v1') || 'null'))).toEqual({});
});

const otherCatalogues = [
  { path: 'internships', count: '#opp-results-count', cards: '#opp-results-grid .hyt-unified-card',
    id: 'opp-region', query: '?region=Egypt&keep=1', search: 'opp-q', sort: ['opp-sort', 'az'] },
  { path: 'providers', count: '#hyt-prov-count', cards: '#hyt-prov-list > .hyt-prov-card',
    id: 'hyt-prov-has', query: '', search: 'hyt-prov-q' },
  { path: 'jobs', count: '#hyt-job-count', cards: '#hyt-job-list .hyt-job-card',
    id: 'hyt-job-country', query: '?country=Egypt&keep=1', search: 'hyt-job-q', sort: ['hyt-job-order', 'company'] },
];

for (const { path, count, cards, id, query, search, sort } of otherCatalogues) {
  test(`${path} Reset clears facet labels and restores the unfiltered results`, async ({ page }) => {
    await page.goto(`/pages/${path}.html`);
    const countLine = page.locator(count);
    await expect(countLine).toHaveText(/\bshowing [\d,]/i);
    const unfiltered = await countLine.textContent();
    const firstPage = page.locator(cards);
    const numberDrawn = await firstPage.count();
    expect(numberDrawn).toBeGreaterThan(0);
    if (query) await page.goto(`/pages/${path}.html${query}`);
    await openRail(page);
    const options = page.locator(`#${id} option`);
    await expect(options.nth(1)).toBeAttached();
    const value = await options.nth(1).getAttribute('value');
    await pick(page, id, value!);
    if (sort) await pick(page, sort[0], sort[1]);
    await expect(countLine).not.toHaveText(unfiltered!);
    await resetButton(page).click();
    await expectDefaults(page);
    await expect(page.locator(`#${search}`)).toHaveValue('');
    await expect(page.locator('#hyt-topbar-search-input')).toHaveValue('');
    await expect(countLine).toHaveText(unfiltered!);
    await expect(firstPage).toHaveCount(numberDrawn);
    expect(new URL(page.url()).search).toBe(query ? '?keep=1' : '');
  });
}
