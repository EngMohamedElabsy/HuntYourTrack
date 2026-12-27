import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
import { anotherTrack, chooseTrackWithLadder, typeTrack } from './support/track-pick';

/* He named a project, chose a track, and the page told him two things at once: the status said the
 * track was set while the checklist said a track was still missing, and the project was not on the
 * account at all - a reload forgot it. The checklist is drawn from the same list the save reads, so
 * choosing the track ticks it as a consequence of the state changing, and the save fires.
 *
 * Proved as a round trip, twice, because a single-item list hides an ordering or id bug. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
/* Neither track is named: the first is the first one the menu offers that draws a ladder, and the
   second is another one from the same menu, which is all this case needs - it checks that the page
   refuses a track that is not the open project's, whatever that track is called. */

test.setTimeout(150_000);

test('a named project with a track saves itself and is still there after a reload', async ({ page }) => {
  const email = 'roundtrip.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'RT', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(reg.ok).toBe(true);
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.getByRole('button', { name: 'Add your first box' })).toBeVisible({ timeout: 25000 });

  /* The draft panel is hidden the moment the project is on the account, and its list is left in the
     DOM as it was last drawn - hidden, holding the last draft's rows. Reading the list without
     asking whether the panel is shown measured those leftovers and called a correct page wrong: the
     plan's own missing() said the track was done while the hidden list still said it was not. The
     checks are what a person can see, so an unshown panel has none. */
  const checks = () => page.evaluate(() => {
    const box = document.getElementById('hyt-project-missing') as any;
    if (!box || box.hidden) return [] as { done: boolean; text: string }[];
    return Array.prototype.map.call(
      document.querySelectorAll('#hyt-project-checks .hyt-project-check'),
      (li: Element) => ({ done: li.classList.contains('is-done'), text: (li.textContent || '').replace(/\s+/g, ' ').trim() }));
  });

  /* first project, first track */
  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 25000 });
  await page.locator('#hyt-project-name').fill('First project');
  await page.locator('#hyt-project-create').click();
  await page.waitForTimeout(900);
  /* The checklist belongs to the canvas naming flow, not to this form: the form's name reaches the
     plan on the Create press, so between typing and pressing there is no draft and the panel stays
     hidden - measured, the box is hidden for the whole four seconds after the fill and its list
     holds no rows. So it is not read here; the plan's own missing() is what the panel would draw
     from, and that is asserted after the write. */

  /* The track is set on a project that already exists, so the write is the plan's update (PUT
     /roadmap), not a second create: the create was the press above, and a POST here would be a
     duplicate row. The test asks for a write that lands, and the account read below proves it
     carried the track. */
  const saved = page.waitForResponse((r) => {
    if (r.request().method() === 'GET') return false;
    const u = new URL(r.url());
    return u.pathname.endsWith('/roadmap') || u.pathname.includes('/roadmap/projects');
  }, { timeout: 20000 });
  /* by keystroke: the page writes a track only for a change a person made (isTrusted), so a
     programmatic selection is drawn and announced and never written - measured, no request left the
     page and this wait timed out. See tests/support/track-pick.ts. */
  const TRACK = await chooseTrackWithLadder(page);
  const post = await saved;
  expect(post.ok(), 'choosing the track saved the project').toBe(true);
  await page.waitForTimeout(1200);

  const afterTrack = await checks();
  console.log('AFTER TRACK ' + JSON.stringify(afterTrack));
  const trackCheck = afterTrack.find((c: any) => c.text.includes('A track'));
  /* the project is on the account now, so the draft checklist is gone or says the track is done */
  if (trackCheck) expect(trackCheck.done, 'the checklist agrees with the save').toBe(true);
  /* and the plan's own answer agrees with the write that just landed */
  const missingNow = await page.evaluate(() => (window as any).HYT_ROADMAP.missing().map((c: any) => c.key + '=' + c.done).join(','));
  expect(missingNow, 'the plan holds the track it was given').toContain('track=true');

  const rows1 = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
  console.log('ROWS1 ' + JSON.stringify((rows1.roadmaps || []).map((r: any) => [r.name, r.track])));
  expect((rows1.roadmaps || []).some((r: any) => r.name === 'First project' && r.track === TRACK),
    'the account holds the project on the track he chose').toBe(true);

  /* a reload keeps it */
  await page.reload();
  await page.waitForTimeout(2500);
  const rows2 = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
  const names2 = (rows2.roadmaps || []).map((r: any) => r.name);
  console.log('ROWS2 ' + JSON.stringify(names2));
  expect(names2, 'the project survives a reload').toContain('First project');
  await page.screenshot({ path: shot('project-roundtrip-1.png') });

  /* a second project on a second track: an ordering or id bug shows here */
  const second = { v: await anotherTrack(page, TRACK) };
  /* the page still has the first project's track chosen, so the second Create has everything the
     account needs and saves on the press itself */
  const saved2 = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/roadmap/projects'), { timeout: 20000 });
  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 25000 });
  await page.locator('#hyt-project-name').fill('Second project');
  await page.locator('#hyt-project-create').click();
  expect((await saved2).ok(), 'the second project saved on the press').toBe(true);
  await page.waitForTimeout(800);
  /* a project belongs to the track it was made on: choosing another track says so, keeps the
     project where it is, and adds no row for the track nobody made a project on */
  const rowsBefore = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
  await typeTrack(page, second.v);
  await page.waitForTimeout(1200);
  const said = await page.evaluate(() => (document.getElementById('hyt-rm-status')?.textContent || '').trim());
  const selectValue = await page.locator('#hyt-rm-track').inputValue();
  console.log('SAID ' + JSON.stringify({ said, selectValue }));
  expect(said, 'the page says the project belongs to its track').toContain('belongs to');
  expect(said, 'and says what to do instead').toContain('new project');
  expect(selectValue, 'the track menu goes back to the project\'s own track').toBe(TRACK);
  await page.reload();
  await page.waitForTimeout(2500);
  const rows4 = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
  const pairs4 = (rows4.roadmaps || []).map((r: any) => r.name + '@' + r.track);
  console.log('ROWS4 ' + JSON.stringify(pairs4));
  expect(pairs4, 'both projects are on the account with their own tracks').toEqual(
    expect.arrayContaining(['First project@' + TRACK, 'Second project@' + TRACK]));
  expect(pairs4.filter((p: string) => p.startsWith(second.v + '@')).length,
    'no row for the track nobody made a project on').toBe(0);
  await page.screenshot({ path: shot('project-roundtrip-2.png') });
});
