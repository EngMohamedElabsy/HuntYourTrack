import { test, expect, Page, Locator } from '@playwright/test';

/* The owner's report, 12 December, item 3: "pressing Apply or View on a card leaves the site
   before the reader has seen what they are applying to."

   Measured on main abb8db5, at 1440, one card per list, by reading every control the card draws:
     courses      the primary was "View course →"  -> https://www.coursera.org/learn/...  target=_blank
     jobs         the primary was "Apply on their site ↗" -> https://jobs.smartrecruiters.com/...  target=_blank
     internships  the primary was "View details & apply" -> details.html?type=internship&id=...
   So the internship card already sent its first press to the details page, and the course and job
   cards sent it off the site. The same measurement on the home page's course row and on a
   provider's course list found the same course button: the off-site press was the course card's
   rule everywhere it was drawn, not a fault of one page.

   The rule this file holds: a card's one action opens this site's own page for the record. The
   off-site address is not withheld - the details page carries it as its primary control, names the
   host it opens, and that is the press that leaves the site, made where the reader has the facts.
   The two halves are one behaviour, so both are asserted here: nothing on a card leaves the site,
   and the address it used to point at is on the page the card now opens.

   Both projects run this. The press is a real pointer click on the control, and the destination is
   read from the URL and the heading rather than from the click's own promise. */

type List = {
  name: string;
  path: string;
  // the card, its own primary action, and the title it prints
  card: string;
  primary: string;
  title: string;
  kind: string;
  // what the card's one action says, which has to match what it does
  label: string;
};

const LISTS: List[] = [
  {
    name: 'courses',
    path: '/pages/courses.html',
    card: '.hyt-unified-card',
    primary: '.hyt-3d-front .hyt-card-actions a.btn-primary',
    title: '.hyt-3d-front .hyt-card-title a',
    kind: 'course',
    label: 'View details →',
  },
  {
    name: 'internships',
    path: '/pages/internships.html',
    card: '.hyt-unified-card',
    primary: '.hyt-3d-front .hyt-card-actions a.btn-primary',
    title: '.hyt-3d-front .hyt-card-title a',
    kind: 'internship',
    label: 'View details & apply',
  },
  {
    name: 'jobs',
    path: '/pages/jobs.html',
    card: '.hyt-job-card',
    primary: '.hyt-job-face--front .hyt-job-actions a.btn-primary',
    title: '.hyt-job-face--front .hyt-job-title a',
    kind: 'job',
    label: 'View details & apply',
  },
];

/* The lists paint from the shipped data and repaint the grid when the rest of the catalogue lands,
 * so a card attached a moment ago can be a detached node now. The id and the count are read until
 * two reads agree before anything is measured or clicked - the same settle the card-surface spec
 * uses, for the same reason. */
async function firstCard(page: Page, list: List): Promise<Locator> {
  await page.goto(list.path);
  const cards = page.locator(list.card);
  await expect(cards.first()).toBeAttached({ timeout: 20000 });
  let last = '';
  for (let read = 0; read < 40; read++) {
    const id = (await cards.first().getAttribute('data-id').catch(() => null))
      ?? (await cards.first().getAttribute('data-jid').catch(() => null)) ?? '';
    const count = await cards.count();
    if (id && `${id}:${count}` === last) break;
    last = `${id}:${count}`;
    await page.waitForTimeout(150);
  }
  return cards.first();
}

const cardId = (card: Locator) => card.evaluate((el) => el.getAttribute('data-id') || el.getAttribute('data-jid') || '');

test('no card sends its first press off the site', async ({ page }) => {
  for (const list of LISTS) {
    await firstCard(page, list);

    const rows = await page.$$eval(list.card, (cards, sel) => cards.map((card) => {
      const action = card.querySelector(sel);
      return {
        id: card.getAttribute('data-id') || card.getAttribute('data-jid') || '',
        href: action ? action.getAttribute('href') || '' : null,
        target: action ? action.getAttribute('target') : null,
        label: action ? (action.textContent || '').replace(/\s+/g, ' ').trim() : '',
      };
    }), list.primary);

    expect(rows.length, `${list.name} draws cards`).toBeGreaterThan(0);

    for (const row of rows) {
      expect(row.href, `${list.name}/${row.id} has one action, and it is a link`).not.toBeNull();
      expect(row.href, `${list.name}/${row.id} opens this site's page for the record, not the provider's`)
        .toBe(`details.html?type=${list.kind}&id=${encodeURIComponent(row.id)}`);
      expect(row.target, `${list.name}/${row.id} does not open a new tab on the first press`).toBeNull();
      expect(row.label, `${list.name}/${row.id} says what its press does`).toBe(list.label);
    }
  }
});

test('the first press on a card lands on that record, with its own facts', async ({ page }) => {
  for (const list of LISTS) {
    const card = await firstCard(page, list);
    const id = await cardId(card);
    const title = (await card.locator(list.title).first().textContent())?.replace(/\s+/g, ' ').trim() || '';

    await Promise.all([
      page.waitForURL(/details\.html/, { timeout: 20000 }),
      card.locator(list.primary).first().click(),
    ]);

    const url = new URL(page.url());
    expect(url.pathname.endsWith('/pages/details.html'), `${list.name} opens the details page`).toBe(true);
    expect(url.searchParams.get('type'), `${list.name} asks for the right record type`).toBe(list.kind);
    expect(url.searchParams.get('id'), `${list.name} asks for the card's own record`).toBe(id);

    const heading = page.locator('h1').first();
    await expect(heading).toBeAttached({ timeout: 20000 });
    await expect(heading, `${list.name} opens the record the card named`).toHaveText(title, { timeout: 20000 });
  }
});

test('the address the card used to open is offered by the details page', async ({ page }) => {
  for (const list of LISTS) {
    const card = await firstCard(page, list);
    const id = await cardId(card);

    /* The card's action row carries one control, and nothing in it opens a new tab. The row is
       where the off-site press used to live, so it is where its absence is measured. */
    const row = await card.evaluate((el, sel) => {
      const action = el.querySelector(sel);
      const rowEl = action ? action.parentElement : null;
      return {
        anchors: rowEl ? rowEl.querySelectorAll('a').length : -1,
        offSite: rowEl ? rowEl.querySelectorAll('a[target="_blank"], a[href^="http"]').length : -1,
      };
    }, list.primary);
    expect(row.anchors, `${list.name}/${id} carries one action in its action row`).toBe(1);
    expect(row.offSite, `${list.name}/${id} keeps no off-site press on the card`).toBe(0);

    await page.goto(`/pages/details.html?type=${list.kind}&id=${encodeURIComponent(id)}`);
    const cta = page.locator('#details-primary-cta');
    await expect(cta).toBeAttached({ timeout: 20000 });
    const href = await cta.getAttribute('href');
    const label = (await cta.textContent())?.replace(/\s+/g, ' ').trim() || '';

    expect(href, `${list.name}/${id} offers a real address, never a dead one`).toMatch(/^https?:\/\//);
    expect(await cta.getAttribute('target'), `${list.name}/${id} opens it in a new tab`).toBe('_blank');
    expect(label.length, `${list.name}/${id} names the press`).toBeGreaterThan(0);

    /* and the page says which host the press opens, so leaving the site is never a surprise. The
       sentence drops a leading "www.", which is the page's own wording, not a different host. */
    const host = new URL(String(href)).host.replace(/^www\./, '');
    expect(host, `${list.name}/${id} leaves this site from the details page, not before it`)
      .not.toContain('127.0.0.1');
    await expect(page.locator('#details-apply-host'), `${list.name}/${id} names the host it opens`)
      .toContainText(host, { timeout: 20000 });
  }
});

/* The student's own list draws the same job card from a second renderer (js/for-you.js), and that
 * renderer carried the same off-site button: on main abb8db5 its primary was "Apply on <employer> ↗"
 * -> the employer's URL, in a new tab. A student pressing it from their own dashboard left the site
 * exactly as a visitor on the jobs board did, so the fix reached both renderers and both are held
 * here. The card needs a profile to exist at all, which is why this test signs up and sets one. */
test('the student\'s own job list opens the details page, not the employer', async ({ page }) => {
  const email = `first-press-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
  await page.goto('/pages/auth.html?redirect=student');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill('First Press Student');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('HuntYourTrack2026!');
  await page.locator('#signup-password-confirm').fill('HuntYourTrack2026!');
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });

  // a profile is what makes the matcher draw cards; without one the tab says nothing fits
  await page.evaluate(() => (window as any).HYT_FOR_YOU.saveProfile({
    targetRole: 'machine learning engineer',
    skills: ['Python', 'Machine Learning', 'Docker'],
  }));
  await page.reload();
  await page.waitForFunction(() => (window as any).HYT_CATALOG
    && typeof (window as any).HYT_CATALOG.catalogueLoaded === 'function'
    && (window as any).HYT_CATALOG.catalogueLoaded(), null, { timeout: 60000 });

  await page.evaluate(() => {
    window.location.hash = 'for-you';
    document.getElementById('hyt-fy-tab-jobs')?.click();
  });
  await page.waitForFunction(() => {
    const grid = document.getElementById('hyt-fy-grid-jobs');
    return !!grid && grid.children.length > 0;
  }, null, { timeout: 60000 });

  const rows = await page.$$eval('#hyt-fy-grid-jobs .hyt-fy-card', (cards) => cards.map((card) => {
    const action = card.querySelector('.hyt-job-face--front .hyt-job-actions a.btn-primary');
    return {
      id: card.getAttribute('data-jid') || '',
      href: action ? action.getAttribute('href') || '' : null,
      target: action ? action.getAttribute('target') : null,
      label: action ? (action.textContent || '').replace(/\s+/g, ' ').trim() : '',
    };
  }));

  expect(rows.length, 'the student list draws job cards').toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.href, `student/${row.id} opens this site's page for the posting`)
      .toBe(`details.html?type=job&id=${encodeURIComponent(row.id)}`);
    expect(row.target, `student/${row.id} does not open a new tab on the first press`).toBeNull();
    expect(row.label, `student/${row.id} says what its press does`).toBe('View details & apply');
  }
});
