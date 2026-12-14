import { test, expect } from '@playwright/test';

/* A provider's page is a catalogue of what that provider has, not one long list of its courses
   with a second list bolted underneath. The kinds it fills - courses, internships, jobs - are
   listed once, each with the count printed over its group, and choosing one narrows the page to
   it. Only the kinds the provider actually fills are offered: an option that narrows to nothing is
   a promise the page cannot keep, and a group with no rows is not drawn at all.

   The two fixtures are chosen for what they prove, not for their numbers: `aecom` fills two kinds
   (internships and jobs, no courses), and `the-open-university` fills one (courses), which is the
   common case and the one where a filter would be furniture. */

const TWO_KINDS = 'aecom';
const ONE_KIND = 'the-open-university';

function kindButton(page, label: RegExp) {
  return page.locator('#hyt-provider-kinds button').filter({ hasText: label }).first();
}

test('a provider with more than one kind gets a bar, and every count on it matches its group', async ({ page }) => {
  await page.goto('/pages/provider.html?id=' + TWO_KINDS);
  await expect(page.locator('#hyt-provider-kinds')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#hyt-provider-kinds button').first()).toBeVisible({ timeout: 20000 });

  const bar = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('#hyt-provider-kinds button')).map((b) => ({
      kind: b.getAttribute('data-prov-kind') || '',
      text: (b.textContent || '').replace(/\s+/g, ' ').trim(),
      selected: b.getAttribute('aria-selected') === 'true',
    }));
    const groups = Array.from(document.querySelectorAll('section[data-prov-kind]')).map((s) => {
      const kind = s.getAttribute('data-prov-kind') || '';
      const countEl = s.querySelector('.hyt-prov-count, .hyt-count');
      return { kind, hidden: (s as HTMLElement).hidden, count: ((countEl && countEl.textContent) || '').trim(), rows: s.querySelectorAll('.hyt-unified-card, .hyt-opp-card').length };
    });
    return { items, groups };
  });

  expect(bar.items.length, 'All plus one option per kind: ' + JSON.stringify(bar.items)).toBeGreaterThanOrEqual(3);
  expect(bar.items[0].kind).toBe('all');
  expect(bar.items[0].selected).toBe(true);

  /* every option carries a number, and that number is the one printed over the group it opens */
  for (const item of bar.items.filter((i) => i.kind !== 'all')) {
    const n = Number((item.text.match(/([\d,]+)$/) || [])[1]?.replace(/,/g, ''));
    expect(n, item.text + ' carries a count').toBeGreaterThan(0);
    const group = bar.groups.find((g) => g.kind === item.kind);
    expect(group, 'the bar offers a group that exists: ' + item.kind).toBeTruthy();
    const printed = Number((group!.count.match(/^([\d,]+)/) || [])[1]?.replace(/,/g, ''));
    expect(printed, item.kind + ': the bar and the group head agree').toBe(n);
    expect(group!.hidden, item.kind + ' is drawn under All').toBe(false);
    expect(group!.rows, item.kind + ' draws rows, not an empty grid').toBeGreaterThan(0);
  }

  /* and no group is drawn without being offered */
  for (const group of bar.groups.filter((g) => !g.hidden)) {
    expect(bar.items.some((i) => i.kind === group.kind), group.kind + ' is on the bar').toBe(true);
  }
});

test('choosing a kind narrows the page to it, and the address keeps the choice', async ({ page }) => {
  await page.goto('/pages/provider.html?id=' + TWO_KINDS);
  const option = page.locator('#hyt-provider-kinds button').nth(1);
  await expect(option).toBeVisible({ timeout: 20000 });
  /* the bar is built once the kinds are counted, and the three files land in any order */
  await expect(page.locator('#hyt-provider-kinds button')).toHaveCount(3, { timeout: 20000 });
  const kind = await option.getAttribute('data-prov-kind');
  await option.click();

  await expect
    .poll(async () => page.evaluate(() => Array.from(document.querySelectorAll('section[data-prov-kind]')).filter((s) => !(s as HTMLElement).hidden).map((s) => s.getAttribute('data-prov-kind'))))
    .toEqual([kind]);
  expect(new URL(page.url()).searchParams.get('kind')).toBe(kind);

  /* the choice survives a reload: a filtered view is a link somebody can send */
  await page.reload();
  await expect(page.locator('#hyt-provider-kinds button[aria-selected="true"]')).toHaveAttribute('data-prov-kind', kind!, { timeout: 20000 });
  await expect
    .poll(async () => page.evaluate(() => Array.from(document.querySelectorAll('section[data-prov-kind]')).filter((s) => !(s as HTMLElement).hidden).map((s) => s.getAttribute('data-prov-kind'))))
    .toEqual([kind]);

  /* and All puts everything the provider fills back */
  await kindButton(page, /^All/).click();
  await expect
    .poll(async () => page.evaluate(() => document.querySelectorAll('section[data-prov-kind]:not([hidden])').length))
    .toBeGreaterThan(1);
  expect(new URL(page.url()).searchParams.get('kind')).toBeNull();
});

test('a provider with one kind has no bar, and the group it fills is drawn', async ({ page }) => {
  await page.goto('/pages/provider.html?id=' + ONE_KIND);
  await expect(page.locator('#hyt-provider-courses-title')).not.toHaveText('', { timeout: 20000 });

  /* the page reads three files; the groups settle as each one lands, so the settled state is
     polled for rather than read once */
  await expect
    .poll(async () => page.evaluate(() => Array.from(document.querySelectorAll('section[data-prov-kind]')).filter((s) => !(s as HTMLElement).hidden).map((s) => s.getAttribute('data-prov-kind'))))
    .toEqual(['courses']);
  const state = await page.evaluate(() => ({
    barHidden: (document.getElementById('hyt-provider-kinds') as HTMLElement).hidden,
    courses: document.querySelectorAll('#hyt-provider-courses .hyt-unified-card').length,
  }));
  expect(state.barHidden, 'one kind is not a choice, so there is no bar').toBe(true);
  expect(state.courses).toBeGreaterThan(0);
});
