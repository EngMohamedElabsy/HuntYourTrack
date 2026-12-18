import { test, expect } from '@playwright/test';

/* The provider card carries exactly what the owner asked for, and this spec is that list.

   FRONT: the mark, the provider's name, and the course count under the name. Nothing else.
   BACK (reached by turning the card): where the provider is - its country - and a link to its main
   website. Two facts and a link, and a field the directory does not carry is absent rather than
   printed as "not recorded".

   The card is the site's flip card: the turn is the same press and the same classes every course
   and internship card uses, so a press turns it here too.

   The stylesheet half of this file is a regression guard. The provider page's own fact block and
   the directory row's three-question list once shared a class, and the row's rule laid the page's
   five facts out label-beside-value: "United Kingdom" and "www.open.ac.uk" were squeezed into a
   28px column inside a 237px cell. The row is a card now and the shared rule is gone; the page's
   facts are asserted here so the two cannot collide again. */

test('the provider card front is the mark, the name and the count under it', async ({ page }) => {
  await page.goto('/pages/providers.html');
  await expect(page.locator('.hyt-prov-card').first()).toBeVisible({ timeout: 25000 });
  /* the page paints twelve cards from a slice first and the registry over them; the count line says
     which state it is in, so wait for the settled one */
  const count = page.locator('#hyt-prov-count');
  await expect
    .poll(async () => /showing [\d,]+(?: of [\d,]+)?/i.test(((await count.textContent()) || '').replace(/\s+/g, ' ')), { timeout: 20000 })
    .toBe(true);

  const card = page.locator('.hyt-prov-card').first();
  const front = await card.evaluate((el) => {
    const face = el.querySelector('.hyt-3d-front');
    const name = face && face.querySelector('.hyt-prov-card-name');
    const countEl = face && face.querySelector('.hyt-prov-card-count');
    const logo = face && face.querySelector('.hyt-prov-logo-slot');
    const nr = name ? name.getBoundingClientRect() : null;
    const cr = countEl ? countEl.getBoundingClientRect() : null;
    return {
      hasLogo: !!logo,
      name: (name && name.textContent || '').trim(),
      href: (name && name.querySelector('a') && name.querySelector('a').getAttribute('href')) || '',
      /* the mark is the link into the provider's own page; the name opens our own catalogue */
      markHref: (logo && logo.closest('a') && logo.closest('a')!.getAttribute('href')) || '',
      count: (countEl && countEl.textContent || '').trim(),
      countBelowName: !!(nr && cr && cr.top >= nr.bottom - 1),
      /* every word of the name is drawn: the name's box is not shorter than its own text */
      nameClipped: name ? name.scrollHeight > name.clientHeight + 1 : true,
      /* the face's own words, without the off-screen flip control a keyboard reader gets */
      words: (face && face.querySelector('.hyt-prov-card-main') && face.querySelector('.hyt-prov-card-main')!.innerText || '').replace(/\s+/g, ' ').trim(),
    };
  });

  expect(front.hasLogo, 'the mark is on the card').toBe(true);
  expect(front.markHref, 'the mark is the link into the provider page').toContain('provider.html?id=');
  expect(front.href, 'the name opens our own catalogue, filtered to the provider').toContain('courses.html?q=');
  expect(front.count).toMatch(/^\d[\d,]* courses?$/);
  expect(front.countBelowName, 'the count sits under the name, not beside it').toBe(true);
  expect(front.nameClipped, 'no word of the name is cut').toBe(false);
  /* nothing else on the front: its words are the name and the count, in that order */
  expect(front.words).toBe(front.name + ' ' + front.count);
});

test('the provider card back is the country and the website, and a press turns it', async ({ page }) => {
  await page.goto('/pages/providers.html');
  await expect(page.locator('.hyt-prov-card').first()).toBeVisible({ timeout: 25000 });

  const card = page.locator('.hyt-prov-card').first();
  /* THE BOX IS POLLED, NOT SAMPLED. The catalogue redraws its cards when the data arrives, so a
     single boundingBox() taken between the visibility check and the press can land on a node that
     has just been replaced and answer null - which failed a card that was on the page and perfectly
     fine (run 49779104763, provider-card.spec.ts:65, `Received: null`, one test of sixty-six). The
     assertion this spec means is "the card has a box you can press", so it waits for one that is
     attached and has a size, and then presses it by position on the live locator rather than on
     coordinates read a moment earlier. Nothing is relaxed: a card with no box still fails, by name,
     after ten seconds. */
  let box = { width: 0, height: 0 };
  await expect.poll(async () => {
    const measured = await card.boundingBox();
    if (!measured || measured.width <= 0 || measured.height <= 0) return null;
    box = measured;
    return `${Math.round(measured.width)}x${Math.round(measured.height)}`;
  }, { message: 'the card has a box to press', timeout: 10000 }).not.toBeNull();
  await card.click({ position: { x: box.width - 22, y: box.height - 14 } });
  await expect(card).toHaveClass(/is-flipped/, { timeout: 5000 });

  const back = await card.evaluate((el) => {
    const face = el.querySelector('.hyt-3d-back');
    const rows = Array.from(face ? face.querySelectorAll('.hyt-prov-card-facts > div') : []).map((d) => ({
      label: (d.querySelector('dt') && d.querySelector('dt')!.textContent || '').trim(),
      value: (d.querySelector('dd') && d.querySelector('dd')!.textContent || '').trim(),
      href: (d.querySelector('dd a') && d.querySelector('dd a')!.getAttribute('href')) || '',
    }));
    return { rows, text: (face && face.innerText || '').replace(/\s+/g, ' ').trim() };
  });

  const labels = back.rows.map((r) => r.label);
  expect(labels.every((l) => l === 'Country' || l === 'Website'), 'the back carries no other row: ' + labels.join(', ')).toBe(true);
  expect(labels.length).toBeLessThanOrEqual(2);
  const site = back.rows.find((r) => r.label === 'Website');
  if (site) {
    expect(site.href, 'the website is a link').toMatch(/^https?:\/\//);
    expect(site.value).not.toContain('not recorded');
  }
  for (const row of back.rows) expect(row.value, 'a fact is never a placeholder').not.toMatch(/not recorded/i);
});

test('the provider page still prints its facts as a label above a value', async ({ page }) => {
  await page.goto('/pages/providers.html');
  /* the mark carries the address of the provider's own page; the name opens our catalogue */
  const link = page.locator('.hyt-prov-card .hyt-prov-mark-link').first();
  await expect(link).toBeAttached({ timeout: 25000 });
  const href = await link.getAttribute('href');
  await page.goto('/pages/' + href);

  await expect(page.locator('#hyt-provider-name')).not.toHaveText('Provider', { timeout: 20000 });
  await expect(page.locator('.hyt-prov-facts .hyt-prov-fact').first()).toBeAttached({ timeout: 20000 });

  const cells = await page.evaluate(() => {
    const wrap = document.querySelector('.hyt-prov-facts');
    const facts = Array.from(document.querySelectorAll('.hyt-prov-facts .hyt-prov-fact'));
    return {
      display: wrap ? getComputedStyle(wrap).display : '',
      rows: facts.map((f) => {
        const dt = f.querySelector('dt');
        const dd = f.querySelector('dd');
        if (!dt || !dd) return null;
        const a = dt.getBoundingClientRect();
        const b = dd.getBoundingClientRect();
        return { label: (dt.textContent || '').trim(), dtBottom: Math.round(a.bottom), ddTop: Math.round(b.top), ddWidth: Math.round(b.width), cellWidth: Math.round(f.getBoundingClientRect().width) };
      }).filter(Boolean) as { label: string; dtBottom: number; ddTop: number; ddWidth: number; cellWidth: number }[],
    };
  });

  expect(cells.display).toBe('grid');
  expect(cells.rows.length).toBeGreaterThan(1);
  for (const cell of cells.rows) {
    /* label above value, not beside it: the row list's label column was 8.6rem wide and left the
       value about 28px inside a 237px cell */
    expect(cell.ddTop, cell.label + ' sits under its label').toBeGreaterThanOrEqual(cell.dtBottom - 1);
    expect(cell.ddWidth, cell.label + ' keeps most of its cell').toBeGreaterThan(cell.cellWidth * 0.6);
  }
});
