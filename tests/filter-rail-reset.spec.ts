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
  const cards = page.locator('#courses-results-grid > .hyt-unified-card');
  await expect(count).toHaveText(/^Showing 1-24 of /);
  const unfiltered = await count.textContent();
  await expect(cards).toHaveCount(24);

  await pick(page, 'filter-region', 'Other / not recorded');
  await pick(page, 'filter-language', '__none');
  // Compare the list to the intersection, not either option's whole-catalogue count.
  // Derive it from the shipped rows so this guard survives the next catalogue refresh.
  const matches = await page.evaluate(() => {
    const store = (window as any).HYT_CATALOG;
    return store.getAllCourses().filter((row: { region?: string; country?: string; language?: string }) =>
      (row.region || row.country || '').trim() === 'Other / not recorded' && !String(row.language || '').trim(),
    ).map((row: { id: string; faculty?: string }) => ({ id: row.id, discipline: row.faculty || '__none' }));
  }) as { id: string; discipline: string }[];
  const expectMatches = async (expected: typeof matches) => {
    const drawn = Math.min(24, expected.length);
    const total = expected.length.toLocaleString('en-US');
    const range = drawn === 1 ? '1' : `1-${drawn}`;
    const noun = expected.length === 1 ? 'record' : 'records';
    await expect(count).toHaveText(new RegExp(`^Showing ${range} of ${total} ${noun}(?:$| · )`));
    await expect(cards).toHaveCount(drawn);
    const ids = new Set(expected.map(row => row.id));
    const renderedIds = await cards.evaluateAll(elements => elements.map(el => el.getAttribute('data-id')));
    expect(renderedIds.every(id => id !== null && ids.has(id))).toBe(true);
  };
  expect(matches.length).toBeGreaterThan(0);
  await expectMatches(matches);
  const { discipline } = matches[0];
  await pick(page, 'filter-discipline', discipline);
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
  await expect(count).toHaveText(/^Showing 1-24 of /);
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
  await expect(page.locator('.hyt-filter-head-count')).toHaveText(/^Showing 1-24 of /);
  await expect(page).toHaveURL(/\/pages\/courses\.html\?keep=1$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hyt_course_state_v1') || 'null'))).toEqual({});
});

const otherCatalogues = [
  { path: 'internships', count: '#opp-results-count', cards: '#opp-results-grid > .hyt-unified-card',
    id: 'opp-region', query: '?region=Egypt&keep=1', search: 'opp-q', sort: ['opp-sort', 'az'] },
  { path: 'providers', count: '#hyt-prov-count', cards: '#hyt-prov-list > .hyt-prov-row',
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
