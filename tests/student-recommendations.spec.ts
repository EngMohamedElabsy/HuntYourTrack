import { randomUUID } from 'node:crypto';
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
  password: 'HuntYourTrack2026!'
};

/* The suite's lite server, where the API lives (playwright.config.ts). The static host serves the
   files with nothing behind them, so a sign-up form submitted there never left auth.html and every
   test in this file timed out on the line below - twelve failures with no recommendation in them.
   The account is registered against the API and the form signs in there, which is the route every
   other spec in this suite takes (tests/support/sign-in.ts). The address is unique per call: the
   two projects share one lite server, and the "two students" test makes a second account in the
   same run. */
const LITE = 'http://127.0.0.1:4322';

async function signUp(page: import('@playwright/test').Page) {
  const email = `recommendations-${randomUUID()}@example.test`;
  const registration = await page.request.post(`${LITE}/api/v1/auth/register`, {
    data: { name: SIGNUP.name, email, password: SIGNUP.password, role: 'student' }
  });
  expect(registration.status(), 'the account is registered against the lite API').toBe(201);
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(SIGNUP.password);
  await page.locator('#login-submit-btn').click();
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

/* The overview settles when its figures row has filled from the reads it owns, and it is read only
 * then: a page caught between the dash and the number reports a figure as missing that had not been
 * written yet.
 *
 * THIS WAIT USED TO GATE ON THE RECOMMENDATIONS PANEL - #student-recommended-basis and
 * #student-recommended-grid - because that panel was the last thing the overview drew. The panel is
 * gone (29 December: the three rows that named My Courses / My Internships / My Jobs belong to My
 * Track, and the dashboard's answer is one Saved figure), so the wait reads the row that is there.
 * What it waits for is unchanged in kind: the overview's own last write. */
async function overviewSettled(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => {
    const row = document.getElementById('sf-figures');
    return !!row && row.getAttribute('data-sf-filled') === '1';
  }, null, { timeout: 30000 });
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

test('with nothing known the dashboard carries its four figures and no recommendation panel, and the tab says nothing fits', async ({ page }) => {
  await signUp(page);
  await overviewSettled(page);
  const overview = await page.evaluate(() => ({
    panel: document.querySelectorAll('#student-recommended-panel, #student-recommended-basis, #student-recommended-grid').length,
    figures: Array.from(document.querySelectorAll('#sf-figures .hyt-kpi-label')).map((n) => (n.textContent || '').trim()),
  }));
  /* The landing's recommendations panel is gone, and this holds its absence rather than dropping
     the case: a panel coming back here is a second door to My Track on the dashboard, which is
     what the owner had removed. */
  expect(overview.panel, 'the landing carries no recommendations panel').toBe(0);
  expect(overview.figures, 'the four figures are the overview, in his order').toEqual(['Saved', 'Roadmaps', 'CV overlap', 'Badges']);

  await openTab(page, 'courses');
  /* and For you still holds all three lists: the feature moved nowhere, it lost its second door.
     The tabs are built when the section opens, which is why they are read here and not at load. */
  const tabs = await page.evaluate(() => ['courses', 'internships', 'jobs']
    .map((t) => !!document.getElementById('hyt-fy-tab-' + t)));
  expect(tabs, 'For you still holds My Courses, My Internships and My Jobs').toEqual([true, true, true]);
  const tab = await readTab(page, 'courses');
  expect(tab.count, 'an empty tab may not be filled from catalogue order').toBe(0);
  expect(tab.empty.toLowerCase()).toContain('nothing');
});

test('a profile fills the tabs, each card with its fit chip, and not in catalogue order', async ({ page }) => {
  await signUp(page);
  await setProfile(page, { targetRole: 'machine learning engineer', skills: ['Python', 'Machine Learning', 'Docker'] });
  await overviewSettled(page);

  const overview = await page.evaluate(() => ({
    panel: document.querySelectorAll('#student-recommended-panel, #student-recommended-basis, #student-recommended-grid').length,
    figures: document.querySelectorAll('#sf-figures .hyt-kpi-card').length,
  }));
  /* A profile changes the tabs' lists, not the landing: the dashboard still carries its four
     figures and no recommendations panel, and all three lists are still in For you. Asserted here
     as well as in the empty case, because "no panel" is a property of the page and not of an
     account with nothing in it. */
  expect(overview.panel, 'the landing carries no recommendations panel, profile or not').toBe(0);
  expect(overview.figures, 'the landing carries its four figures').toBe(4);

  await openTab(page, 'courses');
  const tabs = await page.evaluate(() => ['courses', 'internships', 'jobs']
    .map((t) => !!document.getElementById('hyt-fy-tab-' + t)));
  expect(tabs, 'For you still holds My Courses, My Internships and My Jobs').toEqual([true, true, true]);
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
 * This test used to seed a profile from the first other-language course it could find and then look
 * for one in the grid. The precondition passed and the grid held none, so the assertion ran against
 * an empty set and failed on expect(null).not.toBeNull() - on main at 80d3736 and 90ace46, on both
 * viewports, while passing on commits that never touched the file. A test that hopes the catalogue
 * produces its subject is not testing the rule, it is testing the catalogue.
 *
 * The rule is asserted on the ranking itself now, with two records that differ in nothing but
 * language. scoreList is the function the tab orders its cards with, so this is the same path the
 * grid takes, with a precondition the test states rather than one it hopes for. The grid is read
 * afterwards and every other-language card in it is held to the same rule; when it holds none there
 * is nothing to check, and the test says that instead of failing.
 */
const PREFERRED_LANGS = ['en', 'english', 'anglais', 'ar', 'arabic'];

test('a card in another language never outranks an equal-fit card the reader can read', async ({ page }) => {
  await signUp(page);

  const fixed = await page.evaluate(() => {
    const F = (window as any).HYT_FOR_YOU;
    F.saveProfile({ targetRole: 'Data Analyst', skills: ['Excel', 'SQL'] });
    const ctx = F.contextFor({ faculty: 'data' });
    const base = { track: 'data-science', faculty: 'data', skills: ['Excel', 'SQL'], country: 'Egypt' };
    /* the same record twice, and the only field that differs is the language */
    const run = (readableLanguage: string) => {
      /* The title is the same on both, so the role words, the track and the skills score the same
         and the language is the only field that differs. */
      const other = Object.assign({}, base, { id: 'other', title: 'Data Analysis', language: 'Spanish' });
      const readable = Object.assign({}, base, { id: 'readable', title: 'Data Analysis', language: readableLanguage });
      const list = F.scoreList([other, readable], 'course', ctx);
      const fitOf = (id: string) => {
        const hit = list.filter((m: any) => m.record.id === id)[0];
        return hit ? hit.fit : null;
      };
      return {
        order: Array.from(list, (m: any) => m.record.id),
        otherFit: fitOf('other'),
        readableFit: fitOf('readable')
      };
    };
    return { english: run('English'), arabic: run('Arabic') };
  });

  for (const label of ['english', 'arabic'] as const) {
    const out = fixed[label];
    expect(out.order.length, 'both records are scored, so there is something to rank').toBe(2);
    expect(out.order[0], 'the card the reader can read comes first, against a ' + label + ' one').toBe('readable');
    expect(out.otherFit, 'the other-language card still carries a fit').not.toBeNull();
    expect(out.readableFit - (out.otherFit as number),
      'the penalty is enough to settle a tie and no more')
      .toBeGreaterThan(0);
    expect(out.readableFit - (out.otherFit as number),
      'the penalty is small enough that a better card still wins')
      .toBeLessThanOrEqual(0.05);
  }

  /* The grid is still read, because the promise is about what a reader sees. A grid with no card in
   * another language in it has nothing to check, and that is a fact about the page, not a failure. */
  await page.evaluate(() => {
    window.location.hash = 'for-you';
    const tab = document.getElementById('hyt-fy-tab-courses');
    if (tab) (tab as HTMLElement).click();
  });
  await page.waitForFunction(() => {
    const grid = document.getElementById('hyt-fy-grid-courses');
    return !!grid && (grid.children.length > 0 || /nothing/i.test(grid.textContent || ''));
  }, null, { timeout: 60000 });

  const grid = await page.evaluate((preferred: string[]) => {
    const F = (window as any).HYT_FOR_YOU;
    const rows = Array.from(document.querySelectorAll('#hyt-fy-grid-courses .hyt-unified-card')) as HTMLElement[];
    const all = (window as any).HYT_CATALOG.getAllCourses() || [];
    const byTitle = new Map(all.map((c: any) => [String(c.title || '').trim(), c]));
    const ctx = F.contextFor({});
    const readable = (r: any) => {
      const raw = String((r && r.language) || '').trim().toLowerCase();
      if (!raw) return true;
      return raw.split(/[;,/|]+/).map((w: string) => w.trim()).some((w: string) => preferred.indexOf(w) >= 0);
    };
    const cards = rows.map((el) => {
      const h = el.querySelector('.hyt-card-title, h2, h3');
      const title = h ? (h.textContent || '').trim() : '';
      const record = byTitle.get(title);
      return { title, other: record ? !readable(record) : false, fit: record ? F.scoreRecord(record, 'course', ctx).fit : 0 };
    });
    const violations: string[] = [];
    cards.forEach((card, i) => {
      if (!card.other) return;
      const above = cards.slice(i + 1).filter((later) => !later.other && later.fit >= card.fit);
      if (above.length) violations.push(card.title);
    });
    return { cards: cards.length, others: cards.filter((c) => c.other).length, violations };
  }, PREFERRED_LANGS);

  expect(grid.cards, 'the tab drew its cards').toBeGreaterThan(0);
  expect(grid.violations, 'a card in another language ranked above an equal-fit card the reader can read').toEqual([]);
});

/* A student who has set a faculty and saved a course, and has written no target role and no
 * skill, used to be told by all three tabs that nothing could fit yet: the gate every surface
 * reads before it scores anything was the profile alone (js/for-you.js, buildContext). The
 * dashboard above the tabs listed the faculty as something the card knew and sent them here, so
 * the two surfaces disagreed and the one that could pick refused. These two tests hold the
 * account's own records open as evidence: a short list, and a line saying what it was picked
 * from, with no fit percentage the matcher cannot support. */

test('a faculty and nothing else fills the courses tab from that faculty, and says so', async ({ page }) => {
  await signUp(page);
  /* the same call the Settings form makes (js/api.js updateProfile), so this is the account's
     own faculty and not a field set on the page */
  await page.evaluate(async () => {
    await (window as any).HYT_API.updateProfile({ faculty: 'computers' });
  });
  await page.reload();
  await page.waitForFunction(() => (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses && (window as any).HYT_CATALOG.getAllCourses().length > 0
    && typeof (window as any).HYT_CATALOG.catalogueLoaded === 'function' && (window as any).HYT_CATALOG.catalogueLoaded(),
  null, { timeout: 60000 });

  await overviewSettled(page);
  /* The panel that pointed at the three lists is gone from the landing (29 December); what it
     pointed at is the tab this test then opens and reads. */
  expect(await page.locator('#student-recommended-panel').count(), 'the landing carries no recommendations panel').toBe(0);

  await openTab(page, 'courses');
  const tab = await readTab(page, 'courses');
  expect(tab.count, 'a faculty alone is six picks, not an empty tab').toBeGreaterThan(0);
  expect(tab.count, 'the list is short: the faculty holds hundreds of courses').toBeLessThanOrEqual(6);
  await expect(page.locator('#hyt-fy-count-courses')).toHaveText(/Picked from your faculty \(/);
  tab.chips.forEach((chip, i) => expect(chip, 'card ' + i + ' names the record it was picked from').toBe('in your faculty'));
  expect(tab.empty, 'the tab may not say nothing fits on a faculty that fills it').not.toContain('Nothing can fit yet');
});

test('one saved course and nothing else fills the courses tab from its track', async ({ page }) => {
  await signUp(page);
  const saved = await page.evaluate(() => {
    const store = (window as any).HYT_CATALOG;
    const c = store.getAllCourses().find((x: any) => x && x.track && x.faculty && x.title);
    store.toggleFavorite('course', c.id);
    return { track: c.track };
  });
  await page.reload();
  await page.waitForFunction(() => (window as any).HYT_CATALOG
    && (window as any).HYT_CATALOG.getAllCourses && (window as any).HYT_CATALOG.getAllCourses().length > 0
    && typeof (window as any).HYT_CATALOG.catalogueLoaded === 'function' && (window as any).HYT_CATALOG.catalogueLoaded(),
  null, { timeout: 60000 });

  await openTab(page, 'courses');
  const tab = await readTab(page, 'courses');
  expect(tab.count, 'the track of the course they saved is a reason to list something').toBeGreaterThan(0);
  await expect(page.locator('#hyt-fy-count-courses')).toHaveText(/Picked from the tracks? of the courses? you saved/);
  expect(tab.chips[0], 'the chip names the saved track, not a percentage the matcher cannot know').toBe('in the track you saved');
  expect(saved.track.length).toBeGreaterThan(0);
});
