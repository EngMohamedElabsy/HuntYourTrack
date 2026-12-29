import { test, expect, Page } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* His 4:40 model: no box under the strip. The strip carries what you are in - a chip per open
 * roadmap, with an icon that says whether it stands on its own or sits inside a folder - and the
 * picker is a select in the same strip, grouped by folder. Choosing a roadmap opens it into the plan;
 * the tools bar follows the chips directly. Move and + New Roadmap stay in the strip.
 *
 * Also held here: the select's first line is about the read (reading, failed, empty are three
 * different sentences), the press decides which roadmap opens, and a read that lands after the press
 * does not take the page back off it. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';

test.setTimeout(150_000);


/* The picker is a combobox since 23 December: #hyt-roadmap-pick opens it, the plans are rows in
 * #hyt-roadmap-pick-list (data-pick="doc" with data-id, or data-pick="first" for the way out), and a
 * plan opens by pressing its row. These helpers read and press those rows, so every case below keeps
 * the fact it was written for - the values offered and their order, choosing one opens it - without
 * depending on the shape of the control. */
const openPicker = async (page: Page) => {
  const list = page.locator('#hyt-roadmap-pick-list');
  if (await list.isVisible().catch(() => false)) return;
  await page.locator('#hyt-roadmap-pick').click();
  await expect(list).toBeVisible({ timeout: 20000 });
};

const pickerValues = async (page: Page) => {
  await openPicker(page);
  return page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-row[data-pick="doc"]')
    .evaluateAll((els: Element[]) => els.map((e) => (e as HTMLElement).dataset.id || '').filter(Boolean));
};

/* A read the account refused and a control that does not work look identical downstream: with no
 * rows drawn, a press lands on nothing and the case fails saying "the plan did not open", which
 * names the control and not the refusal. The picker says which it is in its own words
 * (roadmap-list.js:331), so the presses check for that sentence first and fail naming the refusal.
 * It lives here rather than in openPicker because one case exists to read the refusal itself. */
const refuseIfUnread = async (page: Page) => {
  const note = page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-note');
  if (!(await note.count())) return;
  const said = (await note.first().innerText()).trim();
  const rows = await page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-row[data-pick="doc"]').count();
  if (!rows && /could not be read/i.test(said)) {
    throw new Error(`the account's roadmaps were not read, so nothing could be pressed: "${said}"`);
  }
};

const choosePlan = async (page: Page, id: string) => {
  await openPicker(page);
  await refuseIfUnread(page);
  await page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-row[data-id="' + id + '"]').first().click();
};

const chooseFirstRoadmap = async (page: Page) => {
  await openPicker(page);
  await refuseIfUnread(page);
  await page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-row[data-pick="first"]').click();
};

const EMPTY = { ids: [], pos: {}, notes: {}, custom: {}, done: {}, placed: {}, cardText: {}, cards: [], nums: {}, seq: 0, edges: [], view: { x: 0, y: 0, k: 1 } };

async function freshStudent(page: Page) {
  const email = 'strip.' + Date.now() + Math.round(Math.random() * 1000) + '@example.com';
  const reg = await fetchOnceMoreOn429(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'ST', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });
  /* The track menu is filled after the page loads - from the catalogue and from the API's own track
     list - and until it is filled it holds only the "Choose a track" placeholder, disabled. Reading
     the first option here without waiting took the placeholder's empty value as the track, so the
     create call below was refused with 400 "track is required" and the five cases that call it never
     reached the assertion they were written for. Wait for a real option, not for the page's button:
     the button is drawn before the menu is filled. */
  await page.waitForFunction(() => {
    const sel = document.getElementById('hyt-rm-track') as HTMLSelectElement | null;
    if (!sel || sel.disabled) return false;
    return Array.prototype.some.call(sel.options, (o: HTMLOptionElement) => !!o.value);
  }, null, { timeout: 30000 });
  const track = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))[0]);
  return { token, track };
}

/* The API refuses more than 120 requests a minute from one client, and a spec that makes several
 * roadmaps in a row reaches that ceiling: the create came back 429 and the test failed at the door
 * with "the roadmap was made", measuring nothing. The refusal is the server working as designed, and
 * its own envelope says what a client does about it - wait the number of seconds in retryAfter and
 * retry once - so that is what this does, once, and only for 429. Any other refusal still fails the
 * test on the line it always did. */
async function fetchOnceMoreOn429(url: string, init: RequestInit) {
  const first = await fetch(url, init);
  if (first.status !== 429) return first;
  const body = await first.clone().json().catch(() => ({} as { retryAfter?: number }));
  const wait = Math.min(5, Math.max(1, Number(body && body.retryAfter) || 1));
  await new Promise((resolve) => setTimeout(resolve, wait * 1000));
  return fetch(url, init);
}

async function make(token: string, track: string, name: string, folder = '') {
  const res = await fetchOnceMoreOn429(API + '/roadmap/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ name, track, folder, roadmap: EMPTY }),
  });
  expect(res.ok, 'the roadmap was made').toBe(true);
  return String((await res.json()).project.projectId);
}

test('the strip carries the open roadmap, and the picker is a select in it', async ({ page }) => {
  /* WHAT ADOPTED OR OPENED THE PROJECT ID, IF THIS CASE GOES RED. The page records it only when
     window.__HYT_ADOPT_LOG is set before the page loads - a flag no page sets, only a spec - so the
     next red names the write or the read that moved the page instead of only the id it ended on. */
  await page.addInitScript(() => { (window as any).__HYT_ADOPT_LOG = true; });
  const { token, track } = await freshStudent(page);
  const alpha = await make(token, track, 'Alpha plan');
  const beta = await make(token, track, 'Beta plan');
  await page.reload();

  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  /* nothing opens as a panel under the row */
  await expect(page.locator('#hyt-roadmap-menu')).toHaveCount(0);
  const beside = await page.evaluate(() => {
    const plan = document.getElementById('hyt-tab-plan')!.getBoundingClientRect();
    const sel = document.getElementById('hyt-roadmap-pick')!.getBoundingClientRect();
    return { planRight: Math.round(plan.right), pickLeft: Math.round(sel.left), sameRow: Math.abs(plan.top - sel.top) < 12 };
  });
  /* On a desktop the picker sits on the same line as My plan, to its right. On a phone the strip
     wraps - it has to, or the list it opens is clipped by a scroll container - so the picker is on
     the line under My plan. What has to hold at every width is that it is inside the strip. */
  const vw = page.viewportSize()!.width;
  if (vw >= 720) {
    expect(beside.sameRow, 'the picker is in the strip, on the same line as My plan').toBe(true);
    expect(beside.pickLeft).toBeGreaterThanOrEqual(beside.planRight - 2);
  } else {
    const inStrip = await page.evaluate(() => {
      const strip = document.querySelector('.hyt-rm-tabs')!.getBoundingClientRect();
      const sel = document.getElementById('hyt-roadmap-pick')!.getBoundingClientRect();
      return sel.left >= strip.left - 2 && sel.right <= strip.right + 2 && sel.top >= strip.top - 2;
    });
    expect(inStrip, 'the picker is inside the strip').toBe(true);
  }

  /* BOTH FILES ARE OFFERED, OLDEST FIRST, AND PICKING ONE OPENS IT.
     The page's rule, from frontend/js/roadmap-list.js (byCreation): "Oldest first: the row reads
     left to right as the account was built, so the project just made lands at the right-hand end,
     beside the control that made it. The rule before this sorted newest-first by the id's digits,
     which put the newest project at the left and the control that made it at the other end of the
     row." The stamp is the account's creation time, so opening a plan does not move it, and the id
     is the tie-break for two plans made inside one second. This assertion used to say newest-first;
     it described the rule the page had deliberately replaced, not the page. */
  const values = await pickerValues(page);
  expect(values).toEqual([alpha, beta]);
  await choosePlan(page, alpha);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(alpha);

  /* the strip carries what is open as chips, and the one you are in is marked */
  const chips = page.locator('#hyt-open-docs .hyt-doc');
  await expect(chips.filter({ hasText: 'Alpha plan' })).toHaveCount(1, { timeout: 20000 });
  await expect(page.locator('#hyt-open-docs .hyt-doc.is-on')).toHaveCount(1);
  await expect(page.locator('#hyt-open-docs .hyt-doc.is-on')).toContainText('Alpha plan');

  /* choosing "Leave this plan" leaves the document you are in - the tabs you had stay open, and
     none of them is the one you are in any more */
  const openBefore = await chips.count();
  await chooseFirstRoadmap(page);
  try {
    await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe('');
  } catch (err) {
    /* the ids alone cannot say which write or read put the id back: the page's own log can */
    console.log('ADOPT ' + JSON.stringify(await page.evaluate(() => (window as any).HYT_ROADMAP.adoptLog())));
    throw err;
  }
  await expect(page.locator('#hyt-open-docs .hyt-doc.is-on')).toHaveCount(0);
  await expect(chips).toHaveCount(openBefore);
  /* AND THE RECORD THAT WILL BE READ IF THIS CASE EVER GOES RED IS PROVED TO FIRE HERE. An
     instrument nobody has seen write is a claim, not coverage: this asserts the page logged the
     leave, so the dump on the next red is known to hold at least the press that started it. */
  const leaveLogged = await page.evaluate(() => ((window as any).HYT_ROADMAP.adoptLog() || [])
    .some((e: any) => e && e.path === 'leave'));
  expect(leaveLogged, 'the page recorded the leave the next red will read').toBe(true);
  /* and the plan and its tools are still the page you are on */
  await expect(page.locator('#hyt-graph')).toBeVisible();
  await expect(page.locator('#hyt-tidy')).toBeVisible();
});

test('a roadmap in a folder and one outside it: the chip says which, the picker groups them', async ({ page }) => {
  const { token, track } = await freshStudent(page);
  const filed = await make(token, track, 'Filed plan', 'Spring');
  const loose = await make(token, track, 'Loose plan');
  await page.reload();

  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await openPicker(page);
  /* three rows: the way out, then the two plans */
  await expect(page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-row')).toHaveCount(3, { timeout: 30000 });
  /* the filed plan is grouped under its folder and the loose one stands outside any group - the same
     fact the select's two optgroups carried */
  const order = await page.locator('#hyt-roadmap-pick-list > *').evaluateAll((els: Element[]) => els.map((e) => ({
    group: e.classList.contains('hyt-roadmap-pick-group') ? (e.textContent || '').trim() : '',
    id: (e as HTMLElement).dataset.id || '',
  })));
  expect(order.filter((o) => o.group).map((o) => o.group)).toEqual(['Spring']);
  const groupAt = order.findIndex((o) => o.group === 'Spring');
  const filedAt = order.findIndex((o) => o.id === filed);
  const looseAt = order.findIndex((o) => o.id === loose);
  expect(groupAt).toBeGreaterThanOrEqual(0);
  expect(filedAt, 'the filed plan sits under its folder heading').toBeGreaterThan(groupAt);
  expect(looseAt, 'and the loose one stands outside it').toBeGreaterThan(filedAt);

  await choosePlan(page, filed);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(filed);
  /* the chip says the roadmap is inside a folder - the icon and the folder's own tag. The chip is
     found by its name rather than by position: the combobox paints the open documents in its own
     order, and which chip stands first is not the fact this case is about. */
  const chip = page.locator('#hyt-open-docs .hyt-doc', { hasText: 'Filed plan' });
  await expect(chip).toContainText('Filed plan');
  await expect(chip.locator('.hyt-doc-folder')).toHaveText('Spring');
  await expect(chip.locator('.hyt-ico')).toHaveCount(1);
  await page.screenshot({ path: shot('roadmap-strip-1280.png'), fullPage: false });

  /* the same chip on a phone */
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(chip).toContainText('Filed plan', { timeout: 20000 });
  await page.screenshot({ path: shot('roadmap-strip-375.png'), fullPage: false });
});

test('Move writes the open roadmap into a folder, and + New Roadmap is still in the strip', async ({ page }) => {
  const { token, track } = await freshStudent(page);
  const one = await make(token, track, 'Alpha plan');
  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await choosePlan(page, one);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(one);

  /* Move is in the strip, and the folder is typed there - a folder exists by receiving a roadmap */
  await expect(page.locator('#hyt-roadmap-move')).toBeVisible();
  await page.locator('#hyt-roadmap-move').click();
  await page.locator('#hyt-roadmap-folder').fill('Autumn');
  await page.locator('#hyt-roadmap-folder').press('Enter');
  await expect(page.locator('#hyt-open-docs .hyt-doc-folder')).toHaveText('Autumn', { timeout: 30000 });
  await openPicker(page);
  await expect(page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-group')).toHaveCount(1);
  await page.locator('#hyt-roadmap-pick').click();

  /* and taking it out again leaves no folder behind */
  await page.locator('#hyt-roadmap-move').click();
  await page.locator('#hyt-roadmap-folder').fill('');
  await page.locator('#hyt-roadmap-folder').press('Enter');
  await expect(page.locator('#hyt-open-docs .hyt-doc-folder')).toHaveCount(0, { timeout: 30000 });
  await openPicker(page);
  await expect(page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-group')).toHaveCount(0);
  await page.locator('#hyt-roadmap-pick').click();

  /* the create action is still reachable from the strip */
  await expect(page.locator('#hyt-roadmap-new')).toBeVisible();
  await page.locator('#hyt-roadmap-new').click();
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
});

test('the picker says the read failed instead of claiming the account is empty', async ({ page }) => {
  await freshStudent(page);
  await page.route('**/api/v1/roadmaps', (route) => route.fulfill({ status: 500, body: 'nope' }));
  await page.reload();
  await openPicker(page);
  const note = page.locator('#hyt-roadmap-pick-list .hyt-roadmap-pick-note').first();
  await expect(note).toContainText('could not be read', { timeout: 30000 });
  await expect(note).not.toContainText('No roadmaps yet');
});

test('the press decides which roadmap opens, whatever the strip does before the release', async ({ page }) => {
  /* WHAT ADOPTED OR OPENED THE PROJECT ID, IF THIS CASE GOES RED. The page records it only when
     window.__HYT_ADOPT_LOG is set before the page loads - a flag no page sets, only a spec - so the
     next red names the write or the read that moved the page instead of only the id it ended on. */
  await page.addInitScript(() => { (window as any).__HYT_ADOPT_LOG = true; });
  const { token, track } = await freshStudent(page);
  const first = await make(token, track, 'Pressed plan');
  const second = await make(token, track, 'Other plan');
  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await choosePlan(page, first);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(first);
  await choosePlan(page, second);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(second);

  /* pointerdown on the first chip and click on the second: the one pressed is the one opened */
  const chips = page.locator('#hyt-open-docs .hyt-doc-name');
  const firstChip = page.locator('#hyt-open-docs [data-open="' + first + '"]');
  const secondChip = page.locator('#hyt-open-docs [data-open="' + second + '"]');
  await expect(chips).toHaveCount(2);
  /* WHAT THE STRIP HEARD, AND WHETHER THE NODE WAS STILL THERE WHEN IT WAS PRESSED. Two different
     faults end on the same assertion here and the log could not tell them apart: a press that never
     reached the strip (the chip was replaced by a repaint between resolving it and dispatching on it,
     so the host never heard it and the click's own id wins) and a press the page heard and then
     undid (a read still out from the previous open landing after it). This records both facts at the
     moment of the press, so the next red says which side failed instead of naming a number. */
  await page.evaluate(() => {
    const w = window as any;
    w.__hytPressHeard = null;
    const host = document.getElementById('hyt-open-docs');
    if (host && !w.__hytPressWired) {
      w.__hytPressWired = true;
      host.addEventListener('pointerdown', (e) => {
        const chip = (e.target as HTMLElement)?.closest?.('[data-open]');
        w.__hytPressHeard = chip ? String(chip.getAttribute('data-open') || '') : '';
      }, true);
    }
  });
  const chipWasConnected = await firstChip.evaluate((n) => n.isConnected);
  await firstChip.dispatchEvent('pointerdown', { bubbles: true });
  const heard = await page.evaluate(() => (window as any).__hytPressHeard);
  await secondChip.dispatchEvent('click', { bubbles: true });
  let opened = '';
  try {
    await expect.poll(async () => {
      opened = await page.evaluate(() => (window as any).HYT_ROADMAP.projectId());
      return opened;
    }, { timeout: 30000 }).toBe(first);
  } catch (err) {
    /* which adoption or open moved the page after the press: the page's own log, in order */
    console.log('ADOPT ' + JSON.stringify(await page.evaluate(() => (window as any).HYT_ROADMAP.adoptLog())));
    throw new Error(`the press opened ${opened} instead of ${first}; the strip's host heard press=${String(heard)} `
      + `and the chip was connected when it was dispatched: ${chipWasConnected}`);
  }
});

test('a press is not thrown away by a read the page was still waiting on', async ({ page }) => {
  /* THE FAILURE THIS CASE EXISTS FOR, MEASURED ON 2026-12-26. In a full run of the suite the two
     cases above failed in the browser job: "the strip carries the open roadmap" polled for '' and
     saw p18 until it timed out, and "the press decides which roadmap opens" never left the plan it
     started on. Both passed alone, and both passed on a re-run of the same shard - the fault needed
     the suite to be slower than one spec on its own.

     What was actually wrong was not the picker's aim and not the shared lite store. The page keeps a
     counter of its own writes so a read that answers late cannot land on top of the person's work,
     and the press's answer was compared against that same counter. The boot finishes by saving the
     plan it adopted - a derived write, the page positioning its own canvas - so when the boot's save
     landed while the press's read was still out, the counter moved and the answer to the press was
     dropped: asked at revision 0, answered at 1, and the page stayed on the plan it had been on, for
     good. Alone the boot is finished before a person can press; in a shard, against one lite server
     that rewrites its whole state document on every write, it is not.

     So the read is delayed on purpose here: the press happens while the boot's own writes are still
     landing, which is the state the suite was in when it failed. Nothing is relaxed - the same two
     presses, the same assertions, with the page under the load that used to break them. */
  const { token, track } = await freshStudent(page);
  const alpha = await make(token, track, 'Alpha plan');
  const beta = await make(token, track, 'Beta plan');

  /* every read the page makes is answered 1.2 seconds late, which is the window the boot's save and
     the person's press were sharing */
  await page.route('**/api/v1/roadmap**', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return route.continue();
  });

  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });

  await choosePlan(page, alpha);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(alpha);

  await choosePlan(page, beta);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(beta);

  await chooseFirstRoadmap(page);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe('');
});

test('a read that lands after the press does not put the page back on another roadmap', async ({ page }) => {
  const { token, track } = await freshStudent(page);
  const pressed = await make(token, track, 'Pressed plan');
  const other = await make(token, track, 'Late plan');

  await page.route('**/api/v1/roadmap?**', async (route) => {
    const answer = await route.fetch();
    const body = await answer.json().catch(() => null);
    if (body && body.roadmap) { body.roadmap.projectId = other; body.projectId = other; }
    await new Promise((r) => setTimeout(r, 900));
    await route.fulfill({ response: answer, body: JSON.stringify(body || {}) });
  });

  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await choosePlan(page, pressed);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(pressed);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as any).HYT_ROADMAP.projectId())).toBe(pressed);
});

test('an answer that arrives after a newer press does not put the page back', async ({ page }) => {
  /* THE WINDOW THE REVISION CHECK ADMITS IT CANNOT SEE. An open issued before a press is still out
     when the press lands, and when its answer arrives its revision is current - so the page adopted
     it and went back to the roadmap the person had just left. Measured on a loaded mobile shard:
     roadmap-projects:125 expected an empty track and got the other project's.

     The read is held by replacing window.fetch for one project id, not by page.route: a route handler
     that waits deadlocks this case, and the hold has to be released from inside the test at a moment
     of its choosing. */
  const { token, track } = await freshStudent(page);
  const standing = await make(token, track, 'Standing plan');
  const held = await make(token, track, 'Held plan');
  const pressed = await make(token, track, 'Pressed plan');
  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await choosePlan(page, standing);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(standing);

  await page.evaluate((heldId) => {
    const w = window as any;
    const real = w.fetch.bind(window);
    w.__heldAsked = false;
    w.__heldRelease = null;
    w.fetch = function (url: any, opts: any) {
      if (String(url).indexOf('/projects/' + heldId) !== -1) {
        w.__heldAsked = true;
        return new Promise((resolve, reject) => {
          w.__heldRelease = function () { real(url, opts).then(resolve, reject); };
        });
      }
      return real(url, opts);
    };
  }, held);

  /* The two opens are issued through the page's own function, not by clicking the strip: a held
     open also holds the strip's repaint, so a click on the next chip waits for an element that keeps
     being replaced - the case would be measuring the strip, not the guard. */
  /* not awaited: the held open does not resolve until the test lets it, and awaiting it here
     would hold the case at this line for ever */
  await page.evaluate((id) => { (window as any).HYT_ROADMAP.openProject(id); }, held);
  await expect.poll(async () => page.evaluate(() => (window as any).__heldAsked), { timeout: 20000 }).toBe(true);
  /* the newer open, while the older read is still held */
  await page.evaluate((id) => { (window as any).HYT_ROADMAP.openProject(id); }, pressed);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 20000 }).toBe(pressed);
  /* let the older answer land, and it must not take the page back */
  await page.evaluate(() => (window as any).__heldRelease());
  await page.waitForTimeout(2000);
  const after = await page.evaluate(() => (window as any).HYT_ROADMAP.projectId());
  expect(after, `the held answer for ${held} landed on top of the newer press for ${pressed}`).toBe(pressed);
});

test('a plan pressed while its own answer is still out opens, and the page stays on it', async ({ page }) => {
  /* THE OTHER HALF OF THE PRESS RULE. The case above presses one plan and then another while the
     first answer is out. This one holds the answer to the press itself: the person presses a plan,
     nothing has answered, and the answer arrives afterwards. The press is the newest thing the
     person said, so the page must end on the plan that was pressed - not on the one it was on, and
     not on whatever the strip painted in between.

     The answer is held by replacing window.fetch for one project id, the way the case below does it:
     a route handler that waits deadlocks this one, and the hold has to be released from inside the
     test at a moment of its choosing. */
  const { token, track } = await freshStudent(page);
  const first = await make(token, track, 'First plan');
  const second = await make(token, track, 'Second plan');
  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await choosePlan(page, first);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(first);

  await page.evaluate((id) => {
    const w = window as any;
    const real = w.fetch.bind(window);
    w.__heldAsked = false;
    w.__heldRelease = null;
    w.fetch = function (url: any, opts: any) {
      if (String(url).indexOf('/projects/' + id) !== -1 && !w.__heldRelease) {
        w.__heldAsked = true;
        return new Promise((resolve, reject) => {
          w.__heldRelease = function () { real(url, opts).then(resolve, reject); };
        });
      }
      return real(url, opts);
    };
  }, second);

  await choosePlan(page, second);
  await expect.poll(async () => page.evaluate(() => (window as any).__heldAsked), { timeout: 20000 }).toBe(true);
  await page.evaluate(() => { const w = window as any; if (w.__heldRelease) w.__heldRelease(); });
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(second);
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), 'the press decides, and it stays decided').toBe(second);
});

test('an open the server asks us to slow down on is asked once more, and the plan opens', async ({ page }) => {
  /* THE 429 THE LITE SERVER ANSWERS WHEN IT IS BUSY. The suite's own setup calls carry the retry
     (fetchOnceMoreOn429 above) because this server refuses under load; the page's open had none, so
     a press that met a 429 was answered "That roadmap could not be opened just now" and the page
     stayed on the roadmap the person had pressed away from - which reads, from the outside, exactly
     like a press that was ignored. Measured on a loaded mobile shard on 29 December: press the
     second plan, and the page stayed on the first for the whole thirty seconds the case waits.

     One refusal, then the real answer: the press must survive one. */
  await page.addInitScript(() => { (window as any).__HYT_ADOPT_LOG = true; });
  const { token, track } = await freshStudent(page);
  const first = await make(token, track, 'First plan');
  const second = await make(token, track, 'Second plan');
  await page.reload();
  const pick = page.locator('#hyt-roadmap-pick');
  await expect(pick).toBeVisible({ timeout: 30000 });
  await choosePlan(page, first);
  await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(first);

  let asked = 0;
  await page.route('**/api/v1/roadmap/projects/' + second, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    asked += 1;
    if (asked === 1) {
      return route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'slow down', retryAfter: 1 }),
      });
    }
    return route.continue();
  });

  await choosePlan(page, second);
  try {
    await expect.poll(async () => page.evaluate(() => (window as any).HYT_ROADMAP.projectId()), { timeout: 30000 }).toBe(second);
  } catch (err) {
    const log = await page.evaluate(() => (window as any).HYT_ROADMAP.adoptLog());
    throw new Error(`the press did not open ${second} after one refusal; asks=${asked}; adoptions=${JSON.stringify(log)}`);
  }
  expect(asked, 'the open was asked again after the refusal').toBeGreaterThan(1);
});
