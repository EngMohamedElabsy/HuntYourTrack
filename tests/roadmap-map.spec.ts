import { test, expect, Page } from '@playwright/test';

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

const EMAIL = 'map.spec@huntyourtrack.local';
// a real course from the shipped catalogue that lists its skills (Python, Docker)
const SAVED_COURSE = 'coursera-iGYdtQA7EfGQkhLpkq4N-Q';

async function openMap(page: Page) {
  await page.goto('/pages/roadmap.html');
  await page.locator('#hyt-tab-map').click();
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

  // and the rail says so in words
  await expect(page.locator('#hyt-map-rail')).toContainText('Nothing saved yet');
});

test('every line explains itself when it is pointed at', async ({ page }) => {
  await openMap(page);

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
  await page.locator('#hyt-tab-map').click();
  await expect.poll(async () => page.locator('.hyt-map-node').count(), { timeout: 45000 }).toBeGreaterThan(3);
  const second = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.hyt-map-node')).map((n) => (n as HTMLElement).style.transform));

  expect(second.length).toBe(first.length);
  expect(second).toEqual(first);
});

test('a saved course joins the map, and it is the only card that says Saved', async ({ page }) => {
  await page.addInitScript(([email, courseId]) => {
    localStorage.setItem('hyt_session_user', JSON.stringify({ id: 'u-map', email, name: 'Map Spec' }));
    localStorage.setItem('hyt_favorites_v1_' + email, JSON.stringify({ courses: [courseId], opportunities: [] }));
  }, [EMAIL, SAVED_COURSE]);
  await openMap(page);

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
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ user: { id: 1, email: 'student@damanhour.edu.eg', name: 'Student Test', role: 'student' } }),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('hyt_session_user', JSON.stringify({ id: 1, email: 'student@damanhour.edu.eg', name: 'Student Test', role: 'student' }));
  });
  await page.goto('/pages/student.html');
  // the dock's Roadmap entry is a section, not a link; on a phone the side dock is not on screen,
  // so ask the workspace for the section instead of pressing a button that may be hidden
  await page.evaluate(() => (window as any).HYT_WORKSPACE.select('roadmap'));
  await expect(page.locator('#hyt-roadmap-surface #hyt-graph .hyt-cnode').first()).toBeVisible({ timeout: 30000 });
  // the ladder is deleted, not hidden
  await expect(page.locator('#student-faculty-select')).toHaveCount(0);
  await expect(page.locator('#student-roadmap-list')).toHaveCount(0);

  await page.locator('#hyt-tab-map').click();
  await expect.poll(async () => page.locator('#hyt-map-panel .hyt-map-node').count(), { timeout: 45000 }).toBeGreaterThan(3);
});
