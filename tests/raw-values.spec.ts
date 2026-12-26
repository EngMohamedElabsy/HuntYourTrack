import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { waitForSearchResults } from './search-results-ready';
import { waitForJobBoardFiltered } from './job-board-ready';

/* A rendered page never shows a stored value.
 *
 * The jobs board printed "Fulltime_permanent" where its neighbours printed "Full-time": one path
 * formatted the stored employment type and another passed it through. tests/labels.test.js keeps the
 * formatter honest against the data and the source; this spec keeps the pages honest by reading what
 * a visitor actually gets, in the place the defect was found.
 *
 * The check is the shape of a stored token, not a list of known bad strings: no snake_case and no
 * all-lowercase-underscore run in the text a person reads. */

const STORED_TOKEN = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/;

async function visibleText(page: any) {
  return (await page.evaluate(() => document.body.innerText)) as string;
}

function offendingLines(text: string) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.length < 400 && STORED_TOKEN.test(line));
}

test('the jobs board prints no stored value on a card', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('.hyt-job-card').first()).toBeVisible({ timeout: 25000 });
  /* a company whose postings carry the stored spelling this defect was found on. The fixed 600ms
     and 900ms sleeps around it were guesses at the board's redraw; the read waits for the board to
     say it is filtered to that company instead (tests/job-board-ready.ts), so these assertions can
     only be satisfied by that company's cards. */
  await page.fill('#hyt-job-q', 'Synapse Analytics');
  await waitForJobBoardFiltered(page, 'Synapse Analytics');
  const cards = await page.locator('.hyt-job-card').count();
  expect(cards).toBeGreaterThan(0);
  const text = await page.evaluate(() =>
    [...document.querySelectorAll('.hyt-job-card')].map((c) => (c as HTMLElement).innerText).join('\n'));
  expect(offendingLines(text)).toEqual([]);
  /* and the label is the same word the Type filter counts it under */
  expect(text).not.toContain('fulltime_permanent');
  expect(text).not.toContain('Fulltime_permanent');
});

test('search results print the type as words', async ({ page }) => {
  await page.goto('/pages/search.html?q=python');
  /* A fixed 2.5s was a guess at the catalogue read. When it was wrong the page still said
     "Searching…", the text held no stored tokens, and this passed without having read a card. */
  await waitForSearchResults(page, 'python');
  const text = await visibleText(page);
  expect(offendingLines(text)).toEqual([]);
});

test('the courses Region filter labels the unknown-region bucket without changing its value or count', async ({ page }) => {
  await page.goto('/pages/courses.html');
  const option = page.locator('#filter-region option[value="Other / not recorded"]');
  await expect(option).toHaveCount(1, { timeout: 25000 });
  const optionText = (await option.textContent()) || '';
  /* The label is the contract and stays exact; the number in brackets is the catalogue's own count
   * of rows with no region, so it is held to the page's own answer rather than pinned. It used to
   * read `toBe('No region recorded (909)')`, and 909 is a copy of the data that moves with every
   * harvest - the same defect as the README's figures, one harvest later. */
  expect(optionText).toMatch(/^No region recorded \([\d,]+\)$/);
  const labelCount = Number((optionText.match(/\(([\d,]+)\)/) || [])[1].replace(/,/g, ''));
  expect(labelCount, 'the bracket names a positive count').toBeGreaterThan(0);

  /* the number the label promises has to be the number picking it returns: read the figures the page
     publishes for the filtered set - what it drew, and how many rows matched - and compare the
     matched total with the bracket. Since his words of 22 December the page publishes figures rather
     than a sentence, so the sentence shape this used to parse is not there to parse. */
  /* set it through the element rather than the pointer: at phone widths the native select sits
     behind the page's own menu, so a click would be testing the menu, not the facet */
  await page.evaluate(() => {
    const el = document.getElementById('filter-region');
    el.value = 'Other / not recorded';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const figureShape = () => page.evaluate(() => {
    const raw = document.documentElement.getAttribute('data-catalogue-figures');
    if (!raw) return '';
    try {
      const parsed = JSON.parse(raw);
      return (Array.isArray(parsed.figures) ? parsed.figures : []).map((f: { l: string }) => f.l).join('+');
    } catch (e) { return ''; }
  });
  /* An unfiltered catalogue publishes the site's lists; a filtered one publishes this list's own
     figures - shown, matching, and the parts of the matching list (catalogue courses, added by
     admin) - and the matching figure is the one the bracket has to equal. The parts are read as a
     shape rather than pinned: courses.html leaves a part out when it is zero, so which parts appear
     depends on how the matching rows were collected. Expecting exactly "shown+matching" was the
     shape before the parts moved onto this line, so it failed on a page that is right. */
  await expect.poll(figureShape, { timeout: 30000 })
    .toMatch(/^shown\+matching(\+(catalogue courses|added by admin))*$/);
  const filteredTotal = Number(await page.evaluate(() => {
    const raw = document.documentElement.getAttribute('data-catalogue-figures');
    if (!raw) return '';
    try {
      const parsed = JSON.parse(raw);
      const figures = Array.isArray(parsed.figures) ? parsed.figures : [];
      const matching = figures.find((f: { l: string }) => f.l === 'matching');
      return matching ? matching.v : '';
    } catch (e) { return ''; }
  }).then((value) => String(value).replace(/,/g, '')));
  expect(filteredTotal, 'the bracket equals the rows the page returns for that bucket').toBe(labelCount);
  await page.evaluate(() => {
    const el = document.getElementById('filter-region');
    el.value = 'all';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(option).toHaveAttribute('value', 'Other / not recorded');

  /* At phone widths the filters live behind a toggle: the trigger exists but has no box until
     the rail is open, so opening it is part of reaching the menu, not an optional step. The page's
     button carries both names across the catalogue pages (filter-rail.js wires whichever is there),
     and courses.html's is the plural one, so both are asked for - matching only the singular left
     the rail shut and this click waiting on an element that had no box. */
  const railToggle = page.locator('.hyt-filter-toggle, .hyt-filters-toggle').first();
  /* Press only when the button says the rail is shut: the rail opens on load at 1100 and above now, which is the filter default he asked for, so a
     press here closed it and this step then waited for an open the press had taken away. */
  if (await railToggle.count() && await railToggle.isVisible() && (await railToggle.getAttribute('aria-expanded')) !== 'true') {
    await railToggle.click();
    await page.waitForTimeout(400);
  }
  const trigger = page.locator('.hyt-menu-trigger').filter({ hasText: /Region/i }).first();
  await trigger.click();
  const panelId = await trigger.getAttribute('aria-controls');
  const row = page.locator(`#${panelId} .hyt-menu-item[data-value="Other / not recorded"]`);
  await expect(row).toHaveText(optionText);
});

test('the provider directory prints its region buckets as words', async ({ page }) => {
  await page.goto('/pages/providers.html');
  await expect(page.locator('.hyt-prov-card').first()).toBeVisible({ timeout: 25000 });
  await page.waitForTimeout(800);
  const options = await page.evaluate(() =>
    [...document.querySelectorAll('#hyt-prov-region option')].map((o) => (o as HTMLOptionElement).textContent || ''));
  expect(options.length).toBeGreaterThan(1);
  for (const label of options) expect(STORED_TOKEN.test(label)).toBe(false);
  expect(options.join(' ')).not.toContain('Other / not recorded');
  /* the stored value is still on the option, so the filter still matches the rows exactly */
  const values = await page.evaluate(() =>
    [...document.querySelectorAll('#hyt-prov-region option')].map((o) => (o as HTMLOptionElement).value));
  expect(values).toContain('Other / not recorded');
});
