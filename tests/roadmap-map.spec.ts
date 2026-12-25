import { test, expect, Page } from '@playwright/test';
import { shot } from './support/shots';

/* The connection map on the Roadmap page.
 *
 * What these hold, and why each one is a test rather than a screenshot:
 *
 *   - the map draws something with an empty store. That is the case a judge meets, and an
 *     empty canvas there is the whole feature invisible;
 *   - every node the map drew from the catalogue says "Sample", so the map never claims a
 *     save that did not happen;
 *   - every line carries a sentence, and hovering one prints it: an unexplained line is
 *     worse than no line;
 *   - the layout is a function of the data, so a reload puts every card back where it was;
 *   - a saved course joins the map and is drawn as saved, not as a sample;
 *   - the plan canvas is still on the page, untouched, behind the first tab.
 */

import fs from 'node:fs';
import path from 'node:path';

/* The plan is stored per track, and the page picks the track from the first catalogue row when
   the URL names none. Read that row rather than hard-coding a track name that a data refresh
   would move out from under this test. */
const FIRST_TRACK = (() => {
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
  const rows = Array.isArray(file) ? file : (file.courses || []);
  return String(rows[0].track || '');
})();
// a real course from the shipped catalogue that lists its skills (Python, Docker)
const SAVED_COURSE = 'coursera-iGYdtQA7EfGQkhLpkq4N-Q';

/* The session these cases run on is the one the product issues: the sign-in form on the lite
   server, the student seat the demo publishes and its published password. Nothing in this file
   writes a user object, a token or a session user into storage. A case that needs a signed-in
   student signs one in, the way a person does, and the save it needs is then made on that account
   through the same endpoint the page itself calls. */
const LITE = 'http://127.0.0.1:4322';
const DEMO_PASSWORD = 'HuntYourTrack2026!';

/* A first-time student, made through the product's own sign-up form. The dashboard case below is
   about the surface a student meets before they have chosen a track, and an account that has
   already picked one opens on it - the demo seat acquires a track the first time that case picks
   one, so a fresh address per run is what keeps the case true and keeps it repeatable. */
async function signUpStudent(page: Page) {
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.click('#btn-signup');
  await page.fill('#signup-name', 'Map Spec Student');
  await page.fill('#signup-email', `map.spec.${Date.now()}@huntyourtrack.local`);
  await page.fill('#signup-password', DEMO_PASSWORD);
  await page.fill('#signup-password-confirm', DEMO_PASSWORD);
  await page.click('#signup-submit-btn');
  await page.waitForFunction(() => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')), null, { timeout: 20000 });
}

/* The switch ?api= leaves behind, for the cases that read saves without signing in: with no server
   a browser list is not a save, and the map draws a sample instead. */
async function useLiteServer(page: Page) {
  await page.addInitScript((base: string) => {
    try { window.localStorage.setItem('hytApiBase', base); } catch (e) { /* storage blocked */ }
  }, LITE);
}

/* A save on the account, made through the endpoint the page itself uses. It is refused for an id
   the catalogue does not carry, which is why the two cases that need one of those run as a
   visitor instead: see the note above seedGuestSaves. */
async function saveOnAccount(page: Page, itemType: 'course' | 'internship', id: string) {
  const res = await page.evaluate(async ({ itemType, id }) => {
    const base = (window as any).HYT_API_CONFIG.baseUrl;
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const r = await fetch(base + '/saves', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ itemType, id }),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, { itemType, id });
  expect(res.status, `the account refused the ${itemType} save for ${id}: ${JSON.stringify(res.body)}`).toBeLessThan(300);
  return res;
}

/* The account's rows arrive after the page has drawn itself, and the map redraws when they do.
   Waiting for the store to hold them is what keeps a case from reading the sample map: it is a
   fixture wait, and it asserts nothing the case does not already assert. */
async function waitForAccountSaves(page: Page, count: number) {
  await page.waitForFunction((want) => {
    const store = (window as any).HYT_CATALOG;
    const favs = store && store.getFavorites ? store.getFavorites() : null;
    if (!favs) return false;
    return (favs.courses || []).length + (favs.opportunities || []).length === want;
  }, count, { timeout: 30000 });
}

async function openMap(page: Page, options: { origin?: string; saves?: number } = {}) {
  await page.goto(`${options.origin || ''}/pages/roadmap.html`);
  if (options.saves !== undefined) await waitForAccountSaves(page, options.saves);
  /* the catalogue graph lives on Explore now: Join boxes draws the student's own project */
  await page.locator('#hyt-tab-explore').click();
  await expect(page.locator('#hyt-map-panel')).toBeVisible();
  await expect.poll(async () => page.locator('.hyt-map-node').count(), { timeout: 45000 }).toBeGreaterThan(3);
  await expect.poll(async () => page.locator('.hyt-map-edge-hit').count(), { timeout: 20000 }).toBeGreaterThan(2);
}

test('with nothing saved the map still draws, and every card says it is a sample', async ({ page }) => {
  await openMap(page);

  const kinds = await page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP_MAP.graph;
    return {
      kinds: g.nodes.reduce((a: Record<string, number>, n: any) => (a[n.kind] = (a[n.kind] || 0) + 1, a), {}),
      sample: g.meta.sample,
      own: g.meta.own,
      edges: g.edges.length,
    };
  });
  expect(kinds.own).toBe(false);
  expect(kinds.sample).toBe(true);
  // all four kinds are present: the map is the bridge, not one column of it
  for (const kind of ['provider', 'course', 'skill', 'job']) {
    expect(kinds.kinds[kind] || 0, `no ${kind} on the map`).toBeGreaterThan(0);
  }
  expect(kinds.edges).toBeGreaterThan(0);

  // nothing claims a save: every card carries the Sample chip and none carries Saved
  await expect(page.locator('.hyt-map-card .hyt-map-chip.is-saved')).toHaveCount(0);
  const cards = await page.locator('.hyt-map-card').count();
  await expect(page.locator('.hyt-map-card .hyt-map-chip.is-sample')).toHaveCount(cards);

  /* The rail no longer carries the sentence about nothing being saved - the copy pass took the
     paragraphs that described the screen. What it must not do is claim a save: the legend is drawn
     and no orphan note appears, which is the same fact the sentence carried. */
  await expect(page.locator('#hyt-map-rail')).toContainText('Reading this map');
  await expect(page.locator('#hyt-map-rail .hyt-map-orphans')).toHaveCount(0);
});

test('every line explains itself when it is pointed at', async ({ page }) => {
  await openMap(page);

  /* The map now opens at the size its words can be read at, which is 129% at this width, so only
     part of the graph is on screen - and a line whose middle is off the canvas cannot be pointed
     at. Fit is the view that holds every line, and it is one press: the person doing this would
     press it too. */
  await page.click('#hyt-map-zoom-fit');
  await page.waitForTimeout(400);

  const why = await page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP_MAP.graph;
    return g.edges.map((e: any) => e.why);
  });
  expect(why.length).toBeGreaterThan(2);
  for (const sentence of why) {
    expect(sentence, 'an edge with no reason').toMatch(/teaches|asks for|publishes/);
  }

  /* a pointer points at a line; a thumb presses it. Both have to work, and they are
     different events, so the mobile project presses and the desktop project hovers. */
  const edge = page.locator('.hyt-map-edge-hit').first();
  if (test.info().project.name === 'mobile') {
    /* a thumb lands on the stroke, not on the middle of the path's bounding box: press a
       point that is actually on the line */
    await page.locator('#hyt-map-cv').scrollIntoViewIfNeeded();
    const point = await page.evaluate(() => {
      const cv = (document.getElementById('hyt-map-cv') as HTMLElement).getBoundingClientRect();
      const paths = Array.from(document.querySelectorAll('.hyt-map-edge-hit')) as SVGPathElement[];
      for (const path of paths) {
        const at = path.getPointAtLength(path.getTotalLength() / 2);
        const m = path.getScreenCTM();
        if (!m) continue;
        const x = at.x * m.a + at.y * m.c + m.e;
        const y = at.x * m.b + at.y * m.d + m.f;
        // a line whose middle is actually inside the canvas and on screen
        if (x > cv.left + 24 && x < cv.right - 24 && y > cv.top + 24 && y < cv.bottom - 24 && y > 0 && y < window.innerHeight - 24) {
          return { x, y };
        }
      }
      return null;
    });
    expect(point).toBeTruthy();
    await page.mouse.click(point!.x, point!.y);
  } else {
    await edge.hover({ force: true });
  }
  const tip = page.locator('#hyt-map-tip');
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText(/teaches|asks for|publishes/);
});

test('pressing a card lists what it is joined to, with the reason for each line', async ({ page }) => {
  await openMap(page);

  const skillId = await page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP_MAP.graph;
    const skill = g.nodes.filter((n: any) => n.kind === 'skill' && n.taught > 0)[0];
    return skill && skill.id;
  });
  expect(skillId).toBeTruthy();
  await page.locator(`[data-node="${skillId}"]`).click();

  const rail = page.locator('#hyt-map-rail');
  await expect(rail).toContainText('What this is joined to');
  const reasons = rail.locator('.hyt-map-why li');
  await expect.poll(async () => reasons.count()).toBeGreaterThan(0);
  await expect(reasons.first()).toContainText(/teaches|asks for|publishes/);
});

test('the same graph redraws in the same place', async ({ page }) => {
  await openMap(page);
  const first = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.hyt-map-node')).map((n) => (n as HTMLElement).style.transform));

  await page.reload();
  /* the catalogue graph is the Explore tab now, so that is the tab this reloads onto: the case is
     about the drawing being a function of the data, not about which tab draws it */
  await page.locator('#hyt-tab-explore').click();
  await expect.poll(async () => page.locator('.hyt-map-node').count(), { timeout: 45000 }).toBeGreaterThan(3);
  const second = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.hyt-map-node')).map((n) => (n as HTMLElement).style.transform));

  expect(second.length).toBe(first.length);
  expect(second).toEqual(first);
});

test('a saved course joins the map, and it is the only card that says Saved', async ({ page }) => {
  await signUpStudent(page);
  await saveOnAccount(page, 'course', SAVED_COURSE);
  await openMap(page, { origin: LITE, saves: 1 });

  const saved = page.locator('.hyt-map-card .hyt-map-chip.is-saved');
  await expect.poll(async () => saved.count(), { timeout: 15000 }).toBe(1);
  const course = page.locator(`[data-node="c:${SAVED_COURSE}"]`);
  await expect(course).toHaveCount(1);
  await expect(course).toContainText('Saved');

  const meta = await page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP_MAP.graph;
    return { savedCourses: g.meta.savedCourses, own: g.meta.own };
  });
  expect(meta.own).toBe(true);
  expect(meta.savedCourses).toBe(1);
});

/* The map used to say four things at once that could not all be true: that it held two saved
 * courses, that it had failed to match none of them, that nothing on the canvas was saved, and that
 * none of your saved courses was on the map. All four were "correct" in the sense that each read a
 * different number, and a reader could not tell which one described the picture. The page now
 * counts what it draws, and names every save it cannot draw with the reason.
 *
 * A merged-away id is the case that shows it: all 201 ids the term merge moved onto survivors
 * resolve to a course the catalogue lists no skills for, so the map can match the save and still
 * have nothing to join it to. That is a fact about the course, and the rail says so.
 */
const ALIAS_PAIR = (() => {
  const registry = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'database', 'registry', 'merged-course-ids.json'), 'utf8'));
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
  const rows = Array.isArray(file) ? file : (file.courses || []);
  const present = new Set(rows.map((r: any) => String(r.id)));
  const entry = Object.entries(registry.alias as Record<string, string>)
    .find(([alias, survivor]) => present.has(survivor) && !present.has(alias));
  if (!entry) throw new Error('no merged-away id in the registry still has a surviving row');
  return { alias: entry[0], survivor: entry[1] };
})();

/* A save this browser holds as a visitor, for the two cases whose ids the catalogue cannot carry.
 *
 * Both are about a save that outlived the row it names: an id a term merge moved onto a survivor,
 * and a course the catalogue no longer lists. The server will not record either one - POST /saves
 * answers "Course not found" for an id the catalogue does not have - so there is no account on
 * which these two saves can exist. What does exist is the list a signed-out visitor's saves go
 * into, which is the product's own store for them, and the map reads it as the reader's saves. So
 * these two cases run with no session at all: no user object is invented, and the only fixture is
 * the save row itself. */
async function seedGuestSaves(page: Page, courses: string[]) {
  await page.addInitScript((ids) => {
    localStorage.setItem('hyt_favorites_v1_guest', JSON.stringify({ courses: ids, opportunities: [] }));
  }, courses as const);
}

test('an id merged away and its survivor are one save, and the page says it cannot draw it', async ({ page }) => {
  await useLiteServer(page);
  await seedGuestSaves(page, [ALIAS_PAIR.alias, ALIAS_PAIR.survivor]);
  await openMap(page, { origin: LITE });

  const meta = await page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP_MAP.graph;
    return { savedCourses: g.meta.savedCourses, savedCourseNodes: g.meta.savedCourseNodes,
      foldedSaves: g.meta.foldedSaves, undrawn: g.meta.undrawn, unmatched: g.meta.unmatched.course };
  });
  // two ids, one course: the count says one, and it is not counted as a card it did not draw
  expect(meta.savedCourses).toBe(1);
  expect(meta.foldedSaves).toBeGreaterThan(0);
  expect(meta.savedCourseNodes).toBe(0);
  expect(meta.unmatched).toBe(0);
  // and the reason is carried, with the course named
  expect(meta.undrawn.length).toBe(1);
  expect(meta.undrawn[0].why).toBe('no-skills');

  // the rail names it instead of leaving the reader to reconcile the numbers
  const rail = page.locator('#hyt-map-rail');
  await expect(rail).toContainText('1 saved item is not on this map');
  await expect(rail).toContainText('the catalog lists no skills for');
  await expect(rail).toContainText(meta.undrawn[0].title);

  // the status line counts cards, not saves
  await expect(page.locator('#hyt-map-status')).toContainText('Drawn from 0 saved courses');
  await expect(page.locator('#hyt-map-status')).toContainText('sample course');
});

test('a saved course with no skills is named rather than dropped in silence', async ({ page }) => {
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
  const rows = Array.isArray(file) ? file : (file.courses || []);
  const bare = rows.find((r: any) => r && r.id && r.title && (!Array.isArray(r.skills) || !r.skills.filter(Boolean).length));
  if (!bare) throw new Error('the catalogue has no course without skills to test with');

  await signUpStudent(page);
  await saveOnAccount(page, 'course', String(bare.id));
  await openMap(page, { origin: LITE, saves: 1 });

  const meta = await page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP_MAP.graph;
    return { savedCourses: g.meta.savedCourses, savedCourseNodes: g.meta.savedCourseNodes, undrawn: g.meta.undrawn };
  });
  expect(meta.savedCourses).toBe(1);
  expect(meta.savedCourseNodes).toBe(0);
  expect(meta.undrawn.some((u: any) => u.why === 'no-skills')).toBe(true);

  const rail = page.locator('#hyt-map-rail');
  await expect(rail).toContainText('1 saved item is not on this map');
  await expect(rail).toContainText('the catalog lists no skills for');
});

test('the plan canvas is still there, on the first tab', async ({ page }) => {
  await page.goto('/pages/roadmap.html');
  await expect(page.locator('#hyt-plan-panel')).toBeVisible();
  await expect(page.locator('#hyt-map-panel')).toBeHidden();
  // the plan canvas's own controls are untouched
  await expect(page.locator('#hyt-graph')).toHaveCount(1);
  await expect(page.locator('#hyt-rm-track')).toHaveCount(1);
});

/* The student dashboard's Roadmap section is this same surface, mounted rather than copied.
 * It used to be a hardcoded four-faculty ladder of milestone prose that shared nothing with
 * this page and never read a save, so a signed-in student pressing Roadmap saw a picture of a
 * roadmap while the real one was outside. This is the test that would have caught that: the
 * mounted plan draws, the mounted map draws, and the ladder's own fields are gone. */
test('the student dashboard mounts the same roadmap, Plan and Map', async ({ page }) => {
  await signUpStudent(page);
  await page.goto(`${LITE}/pages/student.html`);
  // the dock's Roadmap entry is a section, not a link; on a phone the side dock is not on screen,
  // so ask the workspace for the section instead of pressing a button that may be hidden
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('roadmap'));
  /* The mounted surface opens on no track chosen, which is the empty plan: one band, no boxes.
     Choosing a track is what draws the plan, so the case proves both halves. */
  const surfaceTrack = page.locator('#hyt-roadmap-surface #hyt-rm-track');
  await expect(surfaceTrack).toBeVisible({ timeout: 30000 });
  await expect(surfaceTrack.locator('option:checked')).toHaveText('Choose a track');
  await expect(page.locator('#hyt-roadmap-surface #hyt-graph g.hyt-band')).toHaveCount(0);
  await surfaceTrack.selectOption(FIRST_TRACK);
  /* choosing a track offers its ladder on the band; the offer is what draws the steps */
  await page.locator('#hyt-roadmap-surface #hyt-graph')
    .getByRole('button', { name: /Put all \d+ steps on my plan/ }).click();
  await expect(page.locator('#hyt-roadmap-surface #hyt-graph .hyt-cnode').first()).toBeVisible({ timeout: 45000 });
  // the ladder is deleted, not hidden
  await expect(page.locator('#student-faculty-select')).toHaveCount(0);
  await expect(page.locator('#student-roadmap-list')).toHaveCount(0);

  await page.locator('#hyt-tab-map').click();
  await expect.poll(async () => page.locator('#hyt-map-panel .hyt-map-node').count(), { timeout: 45000 }).toBeGreaterThan(3);
});

/* The four cases below are the ones where the map was quietly wrong rather than empty: a save the
   catalogue could not name vanished with no line, an internship was read and thrown away, and a
   plan lost a box without saying so. Each assertion is the sentence a person would have wanted to
   read on the page. */

const DEAD_COURSE = 'course-gone-forever';
/* The saved internship has to be one the shipped file still carries.
 *
 * This was a hard-coded id, opp-gh-figma-6178851004, and that row was archived out of
 * opportunities.json when the closed postings left the catalogue (332 rows became 310). The map
 * cannot draw a posting the data no longer has, so the node never appeared and this test went red
 * on main - and stayed red through four merges, each one waived with "the only failure is
 * roadmap-map:317". A fixture naming a row the data is allowed to drop is a test that fails for a
 * reason that has nothing to do with the map, and a red everyone has learned to read past is the
 * one that hides a real regression.
 *
 * Read the file the page reads, the way FIRST_TRACK above already does, and save a row that is in
 * it: a posting that lists skills where there is one, because the map draws the skill edges from
 * that field, and the first row otherwise. */
const SAVED_INTERNSHIP = (() => {
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'opportunities.json'), 'utf8'));
  const rows = Array.isArray(file) ? file : (file.opportunities || []);
  const withSkills = rows.find((row: any) => row && Array.isArray(row.skills) && row.skills.length > 0);
  const row = withSkills || rows[0];
  if (!row || !row.id) throw new Error('opportunities.json carries no row this test can save');
  return String(row.id);
})();

test('a saved course the catalogue no longer has is counted, and said out loud', async ({ page }) => {
  await useLiteServer(page);
  await seedGuestSaves(page, [DEAD_COURSE]);
  await openMap(page, { origin: LITE });

  const meta = await page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP_MAP.graph;
    return { unmatched: g.meta.unmatched, own: g.meta.own, savedCourseNodes: g.meta.savedCourseNodes };
  });
  expect(meta.unmatched.course).toBe(1);
  expect(meta.own).toBe(true);
  expect(meta.savedCourseNodes).toBe(0);

  // the rail does not claim the saves it cannot draw
  const rail = page.locator('#hyt-map-rail');
  await expect(rail).toContainText('1 saved item is not on this map');
  await expect(rail).toContainText(/no longer in the catalog\b/);
  await expect(rail).toContainText('The save itself is kept');
  // and nothing on the canvas pretends to be that save
  await expect(page.locator('.hyt-map-card .hyt-map-chip.is-saved')).toHaveCount(0);
});

test('a saved internship joins the map, marked Saved, and counts as a save', async ({ page }) => {
  await signUpStudent(page);
  await saveOnAccount(page, 'internship', SAVED_INTERNSHIP);
  await openMap(page, { origin: LITE, saves: 1 });

  const card = page.locator(`[data-node="j:${SAVED_INTERNSHIP}"]`);
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Saved');

  const meta = await page.evaluate(() => {
    const g = (window as any).HYT_ROADMAP_MAP.graph;
    return { own: g.meta.own, unmatched: g.meta.unmatched, savedJobs: g.meta.savedJobs };
  });
  expect(meta.own).toBe(true);
  expect(meta.unmatched.internship).toBe(0);
  expect(meta.savedJobs).toBe(1);

  /* nothing is missing from this map, so the rail says nothing about a save it cannot draw -
     the internship is drawn, marked Saved, and there is no orphan note to explain */
  await expect(page.locator('#hyt-map-rail .hyt-map-orphans')).toHaveCount(0);
});

test('the plan keeps a box whose course left the catalogue, and says so', async ({ page }) => {
  await signUpStudent(page);
  /* The plan is the account's own record and the page keeps it on the account, so the box under
     test is written through the endpoint the canvas itself saves with: a real plan, holding an id
     the catalogue no longer carries. The key it is read back from is the account's own -
     hyt_roadmap_v2::<account id>::<track> - not a key named after a made-up user. */
  const writePlan = await page.evaluate(async ({ track, deadId }) => {
    const base = (window as any).HYT_API_CONFIG.baseUrl;
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/roadmap', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ track, roadmap: {
        ids: [deadId], pos: {}, edges: [], notes: {}, custom: {}, layers: 1, layout: 'canvas', track
      } }),
    });
    if (res.status !== 200) throw new Error('the account refused the plan: ' + res.status);
    return res.status;
  }, { track: FIRST_TRACK, deadId: DEAD_COURSE });
  expect(writePlan).toBe(200);
  /* What the account holds for this track. The page keeps a signed-in plan on the account, so the
     plan is read back from there: the same question the browser key answered before, asked of the
     record the page now writes. */
  const accountPlanIds = () => page.evaluate(async (track) => {
    const base = (window as any).HYT_API_CONFIG.baseUrl;
    const token = sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token');
    const res = await fetch(base + '/roadmap?track=' + encodeURIComponent(track), {
      headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
    });
    const body = await res.json();
    return ((body && body.roadmap && body.roadmap.ids) || []).length;
  }, FIRST_TRACK);
  /* the plan is stored per track, so the page has to be told which one it is opening */
  await page.goto(`${LITE}/pages/roadmap.html?track=` + encodeURIComponent(FIRST_TRACK) + '&api=' + LITE);
  await expect(page.locator('#hyt-plan-panel')).toBeVisible();

  const notice = page.locator('#hyt-rm-orphans');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(/no longer in the catalog\b/);
  await expect(notice).toContainText('The box is kept');
  /* the picture he reads: the notice on screen with the plan under it, at 1440 and at 375 */
  const wide = (page.viewportSize()?.width || 0) >= 1000;
  await page.setViewportSize(wide ? { width: 1440, height: 900 } : { width: 375, height: 812 });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const n = document.getElementById('hyt-rm-orphans');
    if (n) window.scrollTo(0, Math.max(0, n.getBoundingClientRect().top + window.scrollY - 160));
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot(wide ? 'orphan-notice-1440.png' : 'orphan-notice-375.png') });

  // kept: the id is still in the saved plan, not silently pruned on the next render
  await expect.poll(accountPlanIds, { timeout: 15000 }).toBe(1);

  // and the person can clear it themselves
  await notice.getByRole('button', { name: 'Remove it' }).click();
  await expect(notice).toBeHidden();
  await expect.poll(accountPlanIds, { timeout: 15000 }).toBe(0);
});
