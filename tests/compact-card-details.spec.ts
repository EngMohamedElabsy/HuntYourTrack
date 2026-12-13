import { test, expect, Page, Locator } from '@playwright/test';

/* The owner's report, 12 December, item 2: "an internship card offers a details control and a
   course card does not, so the two card types do not read as the same product."

   The cards are drawn by different renderers, which is why they drifted. The Arabic catalogue's
   rows take the compact card (js/catalog-store.js, renderCompactCard): the source for those 1,757
   rows carries only a title, a provider, a language and an enrolment URL, so no track, level,
   duration or skills are invented to fill the full card shape. Measured on main abb8db5 at
   courses.html?catalog=ar, the compact card carried exactly two anchors and both left for the
   provider: the title, and a "View course" button in its action row. There was no details control
   at all. The internship card on internships.html carries one labelled primary in its action row,
   "View details & apply", and it opens details.html.

   Fixed means: both card types offer the same control in the same place, opening the same details
   surface. So this file measures the two cards against one rule - an action row whose labelled
   primary opens this site's details page for that record - and then presses the compact card's to
   prove the surface it opens carries the row, with the provider's own address offered there.

   The Arabic rows are not in the pool details.html reads, so the link carries catalog=ar and that
   page reads the one row from data/courses-arabic.json. That is why the second test asks the
   details page for the row rather than assuming it will find it. */

const ARABIC = '/pages/courses.html?catalog=ar';
const COMPACT_CARD = '.hyt-compact-card';
const COMPACT_PRIMARY = '.hyt-compact-actions a.btn-primary';

/* The compact cards are drawn when the Arabic file lands, and the grid can repaint under a read.
 * The id and the count are read until two reads agree before anything is measured or clicked. */
async function firstCompactCard(page: Page): Promise<Locator> {
  await page.goto(ARABIC);
  const cards = page.locator(COMPACT_CARD);
  await expect(cards.first()).toBeAttached({ timeout: 20000 });
  let last = '';
  for (let read = 0; read < 40; read++) {
    const id = (await cards.first().getAttribute('data-id').catch(() => null)) ?? '';
    const count = await cards.count();
    if (id && `${id}:${count}` === last) break;
    last = `${id}:${count}`;
    await page.waitForTimeout(150);
  }
  return cards.first();
}

test('the course card offers the control the internship card offers, in the same place', async ({ page }) => {
  // the internship card, which is the shape the course card is measured against
  await page.goto('/pages/internships.html');
  const internship = page.locator('.hyt-unified-card').first();
  await expect(internship).toBeAttached({ timeout: 20000 });
  const internshipAction = await internship.evaluate((card) => {
    const action = card.querySelector('.hyt-3d-front .hyt-card-actions a.btn-primary');
    return {
      href: action ? action.getAttribute('href') || '' : null,
      label: action ? (action.textContent || '').replace(/\s+/g, ' ').trim() : '',
      inActionRow: !!(action && action.parentElement && action.parentElement.classList.contains('hyt-card-actions')),
    };
  });
  expect(internshipAction.href, 'the internship card has a labelled primary').not.toBeNull();
  expect(internshipAction.inActionRow, 'and it sits in the card action row').toBe(true);
  expect(internshipAction.href, 'which opens this site\'s details page').toMatch(/details\.html\?type=internship&id=/);

  // the course card, held to the same rule
  await firstCompactCard(page);
  const rows = await page.$$eval(COMPACT_CARD, (cards, sel) => cards.map((card) => {
    const action = card.querySelector(sel);
    return {
      id: card.getAttribute('data-id') || '',
      href: action ? action.getAttribute('href') || '' : null,
      label: action ? (action.textContent || '').replace(/\s+/g, ' ').trim() : '',
      target: action ? action.getAttribute('target') : null,
      inActionRow: !!(action && action.parentElement && action.parentElement.classList.contains('hyt-compact-actions')),
      // every anchor the card carries: none of them may leave the site on the first press
      offSite: [...card.querySelectorAll('a[href^="http"], a[target="_blank"]')].length,
      titleHref: (card.querySelector('.hyt-compact-title a') || { getAttribute: () => null } as any).getAttribute('href'),
    };
  }), COMPACT_PRIMARY);

  expect(rows.length, 'the Arabic catalogue draws course cards').toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.href, `${row.id} has the same labelled primary as an internship card`).not.toBeNull();
    expect(row.inActionRow, `${row.id} puts it in the card action row`).toBe(true);
    expect(row.label, `${row.id} names what the press does`).toBe('View details');
    expect(row.href, `${row.id} opens this site's details page for its own row`)
      .toBe(`details.html?type=course&id=${encodeURIComponent(row.id)}&catalog=ar`);
    expect(row.target, `${row.id} does not open a new tab on the first press`).toBeNull();
    expect(row.titleHref, `${row.id} opens the same page from its title`).toBe(row.href);
    expect(row.offSite, `${row.id} keeps no off-site press on the card`).toBe(0);
  }
});

test('the press lands on a details page that carries the row, and the provider there', async ({ page }) => {
  const card = await firstCompactCard(page);
  const id = (await card.getAttribute('data-id')) || '';
  const title = ((await card.locator('.hyt-compact-title a').textContent()) || '').replace(/\s+/g, ' ').trim();

  await Promise.all([
    page.waitForURL(/details\.html/, { timeout: 20000 }),
    card.locator(COMPACT_PRIMARY).first().click(),
  ]);

  const url = new URL(page.url());
  expect(url.pathname.endsWith('/pages/details.html'), 'the card opens the details page').toBe(true);
  expect(url.searchParams.get('type')).toBe('course');
  expect(url.searchParams.get('id'), 'for the row the card names').toBe(id);

  const heading = page.locator('h1').first();
  await expect(heading, 'the page carries the row, not an empty state').toHaveText(title, { timeout: 20000 });

  // the address the card used to carry is offered here, in a new tab, with its host named
  const cta = page.locator('#details-primary-cta');
  await expect(cta).toBeAttached({ timeout: 20000 });
  const href = await cta.getAttribute('href');
  expect(href, 'the provider address is a real link').toMatch(/^https?:\/\//);
  expect(await cta.getAttribute('target')).toBe('_blank');
  const host = new URL(String(href)).host.replace(/^www\./, '');
  await expect(page.locator('#details-apply-host'), 'the page names the host it opens').toContainText(host, { timeout: 20000 });
});
