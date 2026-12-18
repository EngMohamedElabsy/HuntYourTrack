import { test, expect, type Page } from '@playwright/test';

/* Every card in the provider directory links to pages/provider.html?id=<slug>, and a provider
   account signed in as one provider opened a dead page for every other card: the band named the
   address's provider, and the hero under it said "Provider directory could not be loaded. Open this
   page from the site itself, not from the file system." The page had drawn a refusal in place of the
   hero - which took #hyt-provider-name and #hyt-provider-sub out of the document - and then thrown a
   ReferenceError on an undeclared variable, so the public reader it fell back to found no hero and
   reported a failure that never happened.

   The test is the behaviour the cards promise: reach a provider that is not the signed-in one and
   land on that provider's record, with its name and its courses or the record's own answer for a
   provider the catalogue holds none of. Nothing account-scoped may be asked for on the way: a seat
   reads only its own rows, and the public record is not an account's rows.

   The lite server is the one playwright.config.ts boots, and ?api= points the page at it, which is
   how a page turns the API on for a loopback origin (frontend/js/api-config.js). */

const LITE = 'http://127.0.0.1:4322';
const SEAT = { email: 'provider@huntyourtrack.local', password: 'HuntYourTrack2026!' };
const OWN_SLUG = 'coursera';
/* The four addresses the owner measured the fault on. */
const MEASURED = ['educba', 'microsoft', '2u', 'massachusetts-institute-of-technology'];

async function signedInAsTheProviderSeat(page: Page) {
  const login = await page.request.post(LITE + '/api/v1/auth/login', { data: SEAT });
  expect(login.ok(), 'the lite server signed the provider seat in').toBe(true);
  const { token } = await login.json();
  expect(token, 'the seat has a session token').toBeTruthy();
  await page.context().addInitScript((t) => {
    try { localStorage.setItem('hyt_token', t); } catch (err) {}
  }, token);
}

async function openDirectory(page: Page) {
  await page.goto('/pages/providers.html?api=' + encodeURIComponent(LITE));
  await expect(page.locator('.hyt-prov-card').first()).toBeVisible({ timeout: 25000 });
  /* the page paints twelve cards from a slice first and the registry over them; the count line says
     which state it is in, so wait for the settled one */
  const count = page.locator('#hyt-prov-count');
  await expect
    .poll(async () => /showing [\d,]+(?: of [\d,]+)?/i.test(((await count.textContent()) || '').replace(/\s+/g, ' ')), { timeout: 25000 })
    .toBe(true);
}

/* What the page under the band actually says, read in one pass. */
function readRecord(page: Page) {
  return page.evaluate(() => {
    const facts = Array.from(document.querySelectorAll('#hyt-provider-facts .hyt-prov-fact')).map((f) => ({
      label: (f.querySelector('dt')?.textContent || '').trim(),
      value: (f.querySelector('dd')?.textContent || '').trim(),
    }));
    const grid = (document.getElementById('hyt-provider-courses')?.textContent || '').replace(/\s+/g, ' ').trim();
    const coursesFact = facts.find((f) => /courses in the catalog/i.test(f.label));
    return {
      h1: (document.querySelector('#hyt-provider-hero h1')?.textContent || '').trim(),
      hero: (document.getElementById('hyt-provider-hero')?.innerText || '').replace(/\s+/g, ' ').trim(),
      cards: document.querySelectorAll('#hyt-provider-courses .hyt-unified-card, #hyt-provider-courses .hyt-card, #hyt-provider-courses article').length,
      grid,
      facts,
      /* a group with no rows is not drawn at all (tests/provider-page-kinds.spec.ts), so a provider
         the catalogue holds none of answers in its fact row and in the sentence the page builds */
      saysNone: /^(none yet|0)/i.test(coursesFact?.value || '') || /not read|nothing of theirs/i.test(grid),
      band: (document.getElementById('hyt-provider-account')?.innerText || '').replace(/\s+/g, ' ').trim(),
      ownPage: !!document.querySelector('#hyt-provider-account a[href="provider.html?id=coursera"]'),
    };
  });
}

async function expectRecord(page: Page, slug: string, name: string) {
  await expect(page.locator('#hyt-provider-hero h1')).not.toHaveText('Provider', { timeout: 20000 });
  /* the courses land after the hero: the page reads the registry, then the catalogue, and the grid
     fills last, so the settled state is polled for rather than read once */
  await expect.poll(async () => {
    const r = await readRecord(page);
    return r.cards > 0 || r.saysNone;
  }, { timeout: 25000, message: name + ' shows its courses or says it has none' }).toBe(true);

  const record = await readRecord(page);
  expect(record.h1, name + ' prints its own name').toBe(name);
  /* the two sentences that made the card a dead end: neither may appear anywhere on the page */
  expect(record.hero).not.toContain('could not be loaded');
  expect(record.hero).not.toContain('file system');
  /* the seat is still named, and its own page is one press away */
  expect(record.band).toContain('provider account');
  expect(record.band).toContain(slug);
  expect(record.ownPage, 'the band links back to the seat\'s own page').toBe(true);
}

test('a provider seat pressing a card for another provider lands on that provider\'s record', async ({ page }) => {
  await signedInAsTheProviderSeat(page);
  await openDirectory(page);

  const card = await page.evaluate(() => {
    const first = Array.from(document.querySelectorAll('.hyt-prov-card')).find((c) => {
      const link = c.querySelector('.hyt-prov-mark-link');
      return link && !/id=coursera$/.test(link.getAttribute('href') || '');
    });
    const mark = first?.querySelector('.hyt-prov-mark-link');
    return {
      name: (first?.querySelector('.hyt-prov-card-name')?.textContent || '').trim(),
      slug: new URLSearchParams((mark?.getAttribute('href') || '').split('?')[1] || '').get('id') || '',
    };
  });
  expect(card.slug, 'the directory shows a card for a provider that is not the signed-in one').not.toBe('');
  expect(card.slug).not.toBe(OWN_SLUG);

  const askedFor: string[] = [];
  page.on('request', (r) => { if (/\/provider\/(courses|me)\?provider=/.test(r.url())) askedFor.push(r.url()); });

  /* the mark is the link into the provider's page, so a person presses the mark */
  await page.locator('.hyt-prov-card .hyt-prov-mark-link[href$="id=' + card.slug + '"]').first().click();
  await page.waitForURL(new RegExp('provider\\.html\\?id=' + card.slug), { timeout: 25000 });
  await expectRecord(page, card.slug, card.name);

  /* no account-scoped read was made for another provider: the server's rule that a seat reads only
     its own rows was not loosened to make the card work */
  expect(askedFor, 'no /provider read names another provider').toEqual([]);
});

test('the card\'s name opens our own catalogue filtered to that provider', async ({ page }) => {
  await signedInAsTheProviderSeat(page);
  await openDirectory(page);

  const card = await page.evaluate(() => {
    const first = document.querySelector('.hyt-prov-card');
    const name = first?.querySelector('.hyt-prov-card-name a');
    return {
      name: (first?.querySelector('.hyt-prov-card-name')?.textContent || '').trim(),
      href: name?.getAttribute('href') || '',
    };
  });
  expect(card.href, 'the name carries our own catalogue, not the provider site').toMatch(/^courses\.html\?q=/);

  await page.locator('.hyt-prov-card .hyt-prov-card-name a').first().click();
  await page.waitForURL(/courses\.html\?q=/, { timeout: 25000 });
  expect(decodeURIComponent(new URL(page.url()).searchParams.get('q') || '').toLowerCase()).toBe(card.name.toLowerCase());
  await expect(page.locator('.hyt-3d-card').first()).toBeAttached({ timeout: 25000 });
});

test('the four addresses the fault was measured on each render their provider\'s record', async ({ page }) => {
  await signedInAsTheProviderSeat(page);
  /* the name the directory carries for each of them, from the same file the cards are drawn from */
  const rows = await (await page.request.get('/data/providers.json')).json();
  const names = new Map<string, string>((Array.isArray(rows) ? rows : rows.providers || []).map((r: any) => [String(r.slug), String(r.name)]));
  for (const slug of MEASURED) {
    expect(names.get(slug), slug + ' is in the directory the cards come from').toBeTruthy();
    /* the address is the one every card for that provider links to: pages/provider.html?id=<slug> */
    await page.goto('/pages/provider.html?id=' + slug + '&api=' + encodeURIComponent(LITE));
    await expectRecord(page, slug, names.get(slug)!);
  }
});

test('the seat\'s own address still draws its own page, from the server', async ({ page }) => {
  await signedInAsTheProviderSeat(page);
  await page.goto('/pages/provider.html?id=' + OWN_SLUG + '&api=' + encodeURIComponent(LITE));
  await expect(page.locator('#hyt-provider-hero h1')).toHaveText('Coursera', { timeout: 25000 });
  await expect(page.locator('#hyt-provider-facts .hyt-prov-fact').first()).toBeAttached({ timeout: 20000 });
  await expect(page.locator('#hyt-provider-account')).toContainText('provider account');
  /* the own page is not offered a link to itself */
  await expect(page.locator('#hyt-provider-account a[href="provider.html?id=' + OWN_SLUG + '"]')).toHaveCount(0);
});
