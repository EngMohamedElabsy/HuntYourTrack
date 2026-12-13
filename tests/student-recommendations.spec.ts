import { test, expect } from '@playwright/test';

/* Recommendations have one home: the three tabs in For you - My Courses, My Internships, My
 * Jobs - one list per kind, each card carrying the reason it is there.
 *
 * The dashboard used to draw a second, mixed list of its own ("Recommended For Your Track": four
 * courses and two postings in a single grid, with no way to tell which was which). The owner
 * called that duplication the problem, so the Overview panel now only says where the lists are
 * and on what basis they were picked, and it draws no cards at all. These tests hold that:
 *   - with nothing known about the student, the panel says so in one sentence and no card is
 *     printed anywhere, and the tab says its own honest nothing-fits sentence;
 *   - with a profile, the tab lists cards the matcher chose, each with its fit chip, and not
 *     catalogue order;
 *   - two different profiles do not get the same list;
 *   - a card in another language never outranks an equal-fit card the reader can read.
 *
 * A catalogue-order fallback cannot pass these: it would fill the tab with the first twelve
 * courses and carry no fit chip, and it would put the same list in front of every profile.
 */

const SIGNUP = {
  name: 'Recommendation Student',
  email: 'recommendations@example.com',
  password: 'HuntYourTrack2026!'
};

async function signUp(page: import('@playwright/test').Page) {
  await page.goto('/pages/auth.html?redirect=student');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill(SIGNUP.name);
  await page.locator('#signup-email').fill(SIGNUP.email);
  await page.locator('#signup-password').fill(SIGNUP.password);
  await page.locator('#signup-password-confirm').fill(SIGNUP.password);
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  /* getAllCourses() is not empty the moment the page runs: the store starts on the shipped
     VERIFIED_CORE_SEED (five English courses) and replaces it when the 10k-row catalogue lands.
     Waiting for "more than zero" therefore passed on the placeholder, and a spec that then asked
     the catalogue for a course in another language found none - the CI failure at 91754951, which
     is a read that happened early, not a catalogue that lost its non-English rows. The gate waits
     for the store to say it has the real catalogue (catalogueLoaded(), the same flag every page
     uses before it prints a count) and for rows to be there. */
  await page.waitForFunction(() => window.HYT_FOR_YOU && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0
    && typeof window.HYT_CATALOG.catalogueLoaded === 'function' && window.HYT_CATALOG.catalogueLoaded(),
  null, { timeout: 60000 });
}

/* The dashboard panel settles by drawing its three links and, only when it has nothing to show,
 * by writing one sentence saying why. The tab settles by drawing its cards or its empty line.
 * Both are read only after they stop changing, because a read that lands between the clear and
 * the write sees "" and reports a sentence as missing that the page had not written yet.
 * A settled panel may hold no sentence at all: that is the state this file now expects once the
 * account is known, so the wait cannot require text the way it did when the panel carried a
 * standing explanation. */
async function overviewSettled(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => {
    const basis = document.getElementById('student-recommended-basis');
    const grid = document.getElementById('student-recommended-grid');
    if (!basis || !grid) return false;
    const text = (basis.textContent || '').trim();
    const w = window as any;
    const count = grid.children.length;
    const prev = w.__ovSettled;
    w.__ovSettled = { text, count, frames: prev && prev.text === text && prev.count === count ? prev.frames + 1 : 0 };
    return w.__ovSettled.frames >= 2;
  }, null, { timeout: 20000 });
}

async function openTab(page: import('@playwright/test').Page, tab: string) {
  await page.evaluate((t) => { window.location.hash = 'for-you'; document.getElementById('hyt-fy-tab-' + t)?.click(); }, tab);
  await page.waitForFunction((t) => {
    const grid = document.getElementById('hyt-fy-grid-' + t);
    return !!grid && (grid.children.length > 0 || /nothing/i.test(grid.textContent || ''));
  }, tab, { timeout: 60000 });
  await page.waitForTimeout(300);
}

async function readTab(page: import('@playwright/test').Page, tab: string) {
  return page.evaluate((t) => {
    const grid = document.getElementById('hyt-fy-grid-' + t);
    const cards = Array.from(grid ? grid.querySelectorAll('.hyt-unified-card, .hyt-job-card') : []);
    return {
      count: cards.length,
      titles: cards.map((el) => {
        const h = el.querySelector('.hyt-card-title, h2, h3');
        return h ? (h.textContent || '').trim() : '';
      }),
      chips: cards.map((el) => {
        const c = el.querySelector('.hyt-fy-fit');
        return c ? (c.textContent || '').trim() : '';
      }),
      empty: grid ? (grid.textContent || '').trim() : ''
    };
  }, tab);
}

async function setProfile(page: import('@playwright/test').Page, profile: { targetRole: string; skills: string[] }) {
  await page.evaluate((p) => window.HYT_FOR_YOU.saveProfile(p), profile);
  await page.reload();
  await page.waitForFunction(() => window.HYT_FOR_YOU && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0
    && typeof window.HYT_CATALOG.catalogueLoaded === 'function' && window.HYT_CATALOG.catalogueLoaded(),
  null, { timeout: 60000 });
}

test('with nothing known the dashboard says so, and the tab says nothing fits', async ({ page }) => {
  await signUp(page);
  await overviewSettled(page);
  const overview = await page.evaluate(() => ({
    basis: (document.getElementById('student-recommended-basis') || {}).textContent || '',
    cards: document.querySelectorAll('#student-recommended-grid .hyt-rec-item, #student-recommended-grid .hyt-unified-card').length,
    links: document.querySelectorAll('#student-recommended-grid [data-fy-open]').length
  }));
  expect(overview.basis.toLowerCase()).toContain('knows nothing');
  expect(overview.basis.toLowerCase()).not.toContain('picked for you');
  expect(overview.cards, 'the dashboard draws no recommendation cards of its own').toBe(0);
  expect(overview.links, 'no list to point at when nothing is known').toBe(0);

  await openTab(page, 'courses');
  const tab = await readTab(page, 'courses');
  expect(tab.count, 'an empty tab may not be filled from catalogue order').toBe(0);
  expect(tab.empty.toLowerCase()).toContain('nothing');
});

test('a profile fills the tabs, each card with its fit chip, and not in catalogue order', async ({ page }) => {
  await signUp(page);
  await setProfile(page, { targetRole: 'machine learning engineer', skills: ['Python', 'Machine Learning', 'Docker'] });
  await overviewSettled(page);

  const overview = await page.evaluate(() => ({
    basis: (document.getElementById('student-recommended-basis') || {}).textContent || '',
    links: Array.from(document.querySelectorAll('#student-recommended-grid [data-fy-open]')).map((a) => a.getAttribute('data-fy-open')),
    cards: document.querySelectorAll('#student-recommended-grid .hyt-rec-item, #student-recommended-grid .hyt-unified-card').length
  }));
  /* The panel carries no standing sentence about itself: the owner asked for the explanatory
     line under a title to go, and this was one. What it keeps is the three links and, only when
     it is empty, the reason. A basis line coming back here is that chatter returning. */
  expect(overview.basis.trim(), 'the panel carries no standing explanation of itself').toBe('');
  expect(overview.links).toEqual(['courses', 'internships', 'jobs']);
  expect(overview.cards, 'the cards live in the tabs, not on the dashboard').toBe(0);

  await openTab(page, 'courses');
  const tab = await readTab(page, 'courses');
  expect(tab.count).toBeGreaterThan(0);
  tab.chips.forEach((chip, i) => expect(chip.length, 'card ' + i + ' carries a fit chip').toBeGreaterThan(0));

  const catalogueFirst = await page.evaluate(() => (window.HYT_CATALOG.getAllCourses() || [])
    .filter((c: any) => c && !c.compact)
    .slice(0, 12)
    .map((c: any) => String(c.title || '').trim()));
  expect(tab.titles.slice().sort()).not.toEqual(catalogueFirst.slice().sort());
});

test('two students with different profiles do not get the same list', async ({ page }) => {
  await signUp(page);
  await setProfile(page, { targetRole: 'machine learning engineer', skills: ['Python', 'Machine Learning'] });
  await openTab(page, 'courses');
  const first = (await readTab(page, 'courses')).titles;

  await setProfile(page, { targetRole: 'cybersecurity analyst', skills: ['Linux', 'Networking', 'Security'] });
  await openTab(page, 'courses');
  const second = (await readTab(page, 'courses')).titles;

  expect(first.length).toBeGreaterThan(0);
  expect(second.length).toBeGreaterThan(0);
  expect(second.slice().sort()).not.toEqual(first.slice().sort());
});

/* The reader this product is built for reads Arabic and English, so a course in either language is
 * a match and every other language is only a preference: a card in another language gives up a
 * little fit, enough to settle a tie and never enough to lose to a worse fit.
 *
 * The assertion is the property, not a card: no card in another language may sit above a card in
 * Arabic or English that scored at least as well. The profile is seeded from whichever card in
 * the catalogue names another language, so this keeps holding as the language field fills in.
 */
const PREFERRED_LANGS = ['en', 'english', 'anglais', 'ar', 'arabic'];

test('a card in another language never outranks an equal-fit card the reader can read', async ({ page }) => {
  await signUp(page);

  /* The precondition is the row this test needs, not "some courses arrived": signUp already waits
     for catalogueLoaded(), but what that catalogue holds is a fact about the data, and a test whose
     seed depends on it should say so where it waits rather than assert it afterwards. This waits for
     a course in another language the same way the rest of the page waits for the catalogue. */
  await page.waitForFunction((preferred: string[]) => {
    const words = (c: any) => String(c.language || '').trim().toLowerCase()
      .split(/[;,/|]+/).map((w: string) => w.trim()).filter(Boolean);
    return (window.HYT_CATALOG.getAllCourses() || [])
      .filter((c: any) => c && !c.compact)
      .some((c: any) => {
        const w = words(c);
        return w.length > 0 && !w.some((x: string) => preferred.indexOf(x) >= 0);
      });
  }, PREFERRED_LANGS, { timeout: 60000 });

  const seeded = await page.evaluate((preferred: string[]) => {
    const words = (c: any) => String(c.language || '').trim().toLowerCase()
      .split(/[;,/|]+/).map((w: string) => w.trim()).filter(Boolean);
    const all = (window.HYT_CATALOG.getAllCourses() || []).filter((c: any) => c && !c.compact);
    const other = all.find((c: any) => {
      const w = words(c);
      return w.length > 0 && !w.some((x: string) => preferred.indexOf(x) >= 0);
    });
    return other ? String(other.title || '') : '';
  }, PREFERRED_LANGS);
  expect(seeded, 'the catalogue holds no course in another language for this test').not.toBe('');
  await setProfile(page, { targetRole: seeded, skills: [] });
  await openTab(page, 'courses');

  const out = await page.evaluate((preferred: string[]) => {
    const grid = document.getElementById('hyt-fy-grid-courses');
    const titles = Array.from(grid ? grid.querySelectorAll('.hyt-unified-card') : []).map((el) => {
      const h = el.querySelector('.hyt-card-title, h2, h3');
      return h ? (h.textContent || '').trim() : '';
    });
    const all = (window.HYT_CATALOG.getAllCourses() || []);
    const byTitle = new Map(all.map((c: any) => [String(c.title || '').trim(), c]));
    const F = window.HYT_FOR_YOU;
    const ctx = F.contextFor({});
    const readable = (r: any) => {
      const raw = String((r && r.language) || '').trim().toLowerCase();
      if (!raw) return true;
      return raw.split(/[;,/|]+/).map((w: string) => w.trim()).some((w: string) => preferred.indexOf(w) >= 0);
    };
    const row = titles.map((t) => {
      const r = byTitle.get(t);
      const s = r ? F.scoreRecord(r, 'course', ctx) : null;
      return { title: t, other: r ? !readable(r) : false, fit: s ? Number(s.fit.toFixed(2)) : 0 };
    });
    const scored = all.filter((c: any) => c && !c.compact)
      .map((c: any) => F.scoreRecord(c, 'course', ctx))
      .filter((s: any) => s && s.recommended);
    const bestOther = scored.filter((s: any) => !readable(s.record)).sort((a: any, b: any) => b.fit - a.fit)[0];
    return {
      row,
      bestOtherFit: bestOther ? Number(bestOther.fit.toFixed(2)) : null,
      readableAtLeast: bestOther ? scored.filter((s: any) => readable(s.record) && s.fit >= bestOther.fit).length : 0
    };
  }, PREFERRED_LANGS);

  /* The rule needs a subject: a card in another language that the matcher would recommend for this
     profile, and a card the reader can read that scored at least as well. Without both, the loop
     below checks nothing and a green run says only that the catalogue did not exercise the rule. */
  expect(out.bestOtherFit, 'no recommended card in another language to test the rule with').not.toBeNull();
  expect(out.readableAtLeast, 'no readable card scored as well as the one in another language, so the rule had nothing to decide').toBeGreaterThan(0);
  expect(out.row.length).toBeGreaterThan(0);
  out.row.forEach((card, i) => {
    if (!card.other) return;
    const above = out.row.slice(i + 1).filter((later) => !later.other && later.fit >= card.fit);
    expect(above.length, 'a card in another language ranked above an equal-fit card the reader can read').toBe(0);
  });
});
