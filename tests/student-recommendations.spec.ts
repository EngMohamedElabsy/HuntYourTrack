import { test, expect } from '@playwright/test';

/* "Recommended For Your Track" used to be the first four courses in catalogue order and the
 * first two opportunities, printed under a heading that told the student the site had chosen
 * them for them: the same six cards for every account on the site.
 *
 * These tests hold the two things that make the card honest, and they fail if the old shape
 * comes back:
 *   - with no profile, no faculty and no saves it shows nothing and says it knows nothing;
 *   - with a profile it shows cards the matcher chose, each carrying the reason it is there;
 *   - two different profiles do not get the same cards, and neither gets catalogue order.
 *
 * A catalogue-order fallback cannot pass all three: it would fill the empty card in the first
 * test, and its cards carry no reason in the second.
 */

const SIGNUP = {
  name: 'Recommendation Student',
  email: 'recommendations@example.com',
  password: 'HuntYourTrack2026!'
};

async function signUp(page: import('@playwright/test').Page) {
  await page.goto('/pages/auth.html');
  await page.locator('#btn-signup').click();
  await page.locator('#signup-name').fill(SIGNUP.name);
  await page.locator('#signup-email').fill(SIGNUP.email);
  await page.locator('#signup-password').fill(SIGNUP.password);
  await page.locator('#signup-role').selectOption('student');
  await page.locator('#signup-submit-btn').click();
  await page.waitForURL(/\/pages\/student\.html/, { timeout: 20000 });
  await page.waitForFunction(() => window.HYT_FOR_YOU && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
}

/* The card clears itself and then writes the sentence that says what it is based on, and a read
 * of its text can land between the two: the assertion then sees "" and reports the sentence as
 * missing when the card had not finished writing it. On CI that was this file at :59 - "Expected
 * substring: \"knows nothing\" Received string: \"\"" - with the count assertion above it passing
 * because the grid was empty for the same reason: the half of the test that had an answer was the
 * half that could pass without one.
 *
 * So nothing here reads the card until it has finished a render. Every branch of renderRecommended
 * writes the basis line (no matcher, nothing known, cards), so a non-empty basis whose card count
 * holds still across two frames is the card's own settled state. A card that never writes its
 * sentence still fails - it times out here instead of answering "" - so the assertions stay
 * exactly as strict as they were.
 */
async function cardSettled(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => {
    const basis = document.getElementById('student-recommended-basis');
    const grid = document.getElementById('student-recommended-grid');
    if (!basis || !grid) return false;
    const text = (basis.textContent || '').trim();
    if (!text) return false;
    const count = grid.querySelectorAll('.hyt-rec-item').length;
    const w = window as any;
    const prev = w.__recSettled;
    w.__recSettled = { text, count, frames: prev && prev.text === text && prev.count === count ? prev.frames + 1 : 0 };
    return w.__recSettled.frames >= 2;
  }, null, { timeout: 15000 });
}

async function setProfile(page: import('@playwright/test').Page, profile: { targetRole: string; skills: string[] }) {
  await page.evaluate((p) => window.HYT_FOR_YOU.saveProfile(p), profile);
  await page.reload();
  await page.waitForFunction(() => window.HYT_FOR_YOU && window.HYT_CATALOG
    && window.HYT_CATALOG.getAllCourses && window.HYT_CATALOG.getAllCourses().length > 0, null, { timeout: 60000 });
  await cardSettled(page);
}

async function recommended(page: import('@playwright/test').Page) {
  await cardSettled(page);
  return page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('#student-recommended-grid .hyt-rec-item'));
    return {
      count: items.length,
      titles: items.map((el) => {
        const h = el.querySelector('.hyt-card-title, h2, h3');
        return h ? (h.textContent || '').trim() : '';
      }),
      reasons: items.map((el) => el.getAttribute('data-rec-why') || ''),
      basis: (document.getElementById('student-recommended-basis') || {}).textContent || ''
    };
  });
}

test('with nothing known about the student the card shows nothing and says so', async ({ page }) => {
  await signUp(page);
  const out = await recommended(page);
  expect(out.count, 'no card may be printed from catalogue order').toBe(0);
  expect(out.basis.toLowerCase()).toContain('knows nothing');
  expect(out.basis.toLowerCase()).not.toContain('picked for you');
});

test('a profile produces cards the matcher chose, each with its reason, and not catalogue order', async ({ page }) => {
  await signUp(page);
  await setProfile(page, { targetRole: 'machine learning engineer', skills: ['Python', 'Machine Learning', 'Docker'] });
  const out = await recommended(page);
  expect(out.count).toBeGreaterThan(0);
  expect(out.basis.toLowerCase()).toContain('picked for you');
  out.reasons.forEach((r) => expect(r.trim().length, 'every card says why it is here').toBeGreaterThan(0));

  /* No two cards are one course under two numbers: a series collapses to its best-fitting
     member, so "Part 1" and "Part 4" of the same title cannot both take a slot. */
  const seriesKeys = out.titles.map((t) => t.toLowerCase()
    .replace(/(?:^|[\s,:;-])(?:part|pt\.?|volume|vol\.?|module|week|lesson|episode|chapter)\s*\.?\s*\d+\b[\s\S]*$/i, '')
    .replace(/[,\-\u2013\u2014:;.\s]+$/, '')
    .trim());
  expect(new Set(seriesKeys).size, 'two cards from the same course series: ' + JSON.stringify(out.titles)).toBe(out.titles.length);

  const catalogueFirstFour = await page.evaluate(() => (window.HYT_CATALOG.getAllCourses() || [])
    .filter((c) => c && !c.compact)
    .slice(0, 4)
    .map((c) => String(c.title || '').trim()));
  expect(out.titles.slice().sort()).not.toEqual(catalogueFirstFour.slice().sort());
});

test('two students with different profiles do not get the same recommendations', async ({ page }) => {
  await signUp(page);
  await setProfile(page, { targetRole: 'machine learning engineer', skills: ['Python', 'Machine Learning'] });
  const first = (await recommended(page)).titles;

  await setProfile(page, { targetRole: 'cybersecurity analyst', skills: ['Linux', 'Networking', 'Security'] });
  const second = (await recommended(page)).titles;

  expect(first.length).toBeGreaterThan(0);
  expect(second.length).toBeGreaterThan(0);
  expect(second.slice().sort()).not.toEqual(first.slice().sort());
});

/* The reader this product is built for reads Arabic and English, so a course in either language is a
 * match and every other language is only a preference: a card in another language gives up a little
 * fit, enough to settle a tie and never enough to lose to a worse fit.
 *
 * The assertion is the property, not a card: no card in another language may sit above a card in
 * Arabic or English that scored at least as well. The profile is seeded from whichever card in the
 * catalogue names another language, so this keeps holding as the language field fills in.
 */
const PREFERRED_LANGS = ['en', 'english', 'anglais', 'ar', 'arabic'];

test('a card in another language never outranks an equal-fit card the reader can read', async ({ page }) => {
  await signUp(page);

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

  const out = await page.evaluate((preferred: string[]) => {
    const row = Array.from(document.querySelectorAll('#student-recommended-grid .hyt-rec-item')).map((el) => ({
      lang: el.getAttribute('data-rec-lang') || '',
      fit: Number(el.getAttribute('data-rec-fit') || '0')
    }));
    /* How the matcher scored the best card in another language for the same profile, and how many
       cards the reader can read scored at least as well: the rule may only hide the first when the
       second could fill the row without it. */
    const F = window.HYT_FOR_YOU;
    const ctx = F.contextFor({});
    const scored = (window.HYT_CATALOG.getAllCourses() || [])
      .filter((c: any) => c && !c.compact)
      .map((c: any) => F.scoreRecord(c, 'course', ctx))
      .filter((s: any) => s && s.recommended);
    const readable = (r: any) => {
      const raw = String((r && r.language) || '').trim().toLowerCase();
      if (!raw) return true;
      return raw.split(/[;,/|]+/).map((w: string) => w.trim()).some((w: string) => preferred.indexOf(w) >= 0);
    };
    const bestOther = scored.filter((s: any) => !readable(s.record)).sort((a: any, b: any) => b.fit - a.fit)[0];
    return {
      row,
      bestOtherFit: bestOther ? Number(bestOther.fit.toFixed(2)) : null,
      readableAtLeast: bestOther ? scored.filter((s: any) => readable(s.record) && s.fit >= bestOther.fit).length : 0
    };
  }, PREFERRED_LANGS);

  expect(out.row.length).toBeGreaterThan(0);

  out.row.forEach((card, i) => {
    if (card.lang !== 'other') return;
    const above = out.row.slice(i + 1).filter((later) => later.lang !== 'other' && later.fit >= card.fit);
    expect(above.length, 'a card in another language ranked above an equal-fit card the reader can read').toBe(0);
  });

  /* The case the rule exists for: a card in another language that only ties the row does not take a
     slot when cards in the reader's own languages could fill it. */
  if (out.bestOtherFit !== null && out.row.length >= 4 && out.readableAtLeast >= 4) {
    const tookASlot = out.row.some((card) => card.lang === 'other' && card.fit >= (out.bestOtherFit as number));
    expect(tookASlot, 'a card in another language took a slot an equal-fit card in Arabic or English could fill').toBe(false);
  }
});
