import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
const API = LITE_ORIGIN + '/api/v1';

test('a proven completion ticks the plan box for its course, the proof survives a re-render, and removing the achievement puts the plan back', async ({ page }) => {
  test.setTimeout(240_000);
  const email = 'ach.' + Date.now() + '@example.com';
  await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Ach One', role: 'student', faculty: 'business', password: DEMO_PASSWORD }) });
  await signIn(page, email, { origin: LITE_ORIGIN });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(LITE_ORIGIN + '/pages/roadmap.html');
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { (window as any).HYT_ROADMAP.seedTrack('business'); });
  await page.waitForTimeout(2500);
  /* a box the student added for one catalogue course: the plan says which course it is */
  const added = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    const step = R.items().filter((c: any) => c.courses && c.courses.length)[0];
    const course = step.courses[0].id;
    R.add(course);
    return { course };
  });
  console.log('ADDED ' + JSON.stringify(added));
  await page.waitForTimeout(2000);

  const before = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    const items = R.items().filter((c: any) => !c.ach && !c.step && !c.own && String(c.id).indexOf('ach:') !== 0);
    const pick = items[0];
    const pickCourse = pick ? String(pick.id) : '';
    const addedBox = R.items().filter((c: any) => String(c.id).indexOf('course-corporate') === 0)[0];
    const addedKeys = addedBox ? Object.keys(addedBox) : null;
    const sample = R.items().map((c: any) => ({ id: String(c.id).slice(0, 40), step: !!c.step, own: !!c.own, n: Array.isArray(c.courses) ? c.courses.length : null, c0: c.courses && c.courses[0] ? String(c.courses[0].id).slice(0, 30) : null }));
    return { addedKeys, addedBox: addedBox ? { id: addedBox.id, url: addedBox.url, course: addedBox.course, kind: addedBox.kind } : null, done: JSON.parse(JSON.stringify(R.state.done || {})), ids: R.state.ids.slice(), pick: pick ? { id: pick.id, title: pick.title, course: pickCourse } : null, boxesWithOneCourse: items.length, sample, total: R.items().length, track: R.state.track };
  });
  console.log('BEFORE ' + JSON.stringify({ addedKeys: (before as any).addedKeys, addedBox: (before as any).addedBox, doneKeys: Object.keys(before.done).length, pick: before.pick, boxesWithOneCourse: before.boxesWithOneCourse, total: (before as any).total, track: (before as any).track, sample: (before as any).sample }));
  if (!before.pick) { console.log('NOPICK'); return; }

  const token0 = await (async () => {
    const res = await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: DEMO_PASSWORD }) });
    return (await res.json()).token as string;
  })();
  const storedBefore = await (await fetch(API + '/roadmap', { headers: { Authorization: 'Bearer ' + token0 } })).json();
  const token = (await (await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }) })).json()).token as string;
  const auth = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
  const madeRes = await fetch(API + '/achievements', { method: 'POST', headers: auth,
    body: JSON.stringify({ title: 'Proven completion', issuer: 'Coursera', link: 'https://www.coursera.org/verify/xyz789', course_id: before.pick.course, profile_kind: 'achievement' }) });
  const made = { status: madeRes.status, body: await madeRes.json().catch(() => null) };
  console.log('MADE ' + JSON.stringify(made).slice(0, 300));
  const achId = (made as any)?.body?.achievement?.id;
  console.log('ACHID ' + achId);
  console.log('EVID ' + JSON.stringify((made as any)?.body?.achievement?.evidence));

  await page.reload();
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  const after = await page.evaluate((boxId) => {
    const R = (window as any).HYT_ROADMAP;
    const items = (window as any).HYT_ACHIEVEMENTS ? (window as any).HYT_ACHIEVEMENTS.roadmapItems() : null;
    return { entry: (R.state.done || {})[boxId] || null, doneKeys: Object.keys(R.state.done || {}).length,
      achItems: items ? items.map((a: any) => ({ id: a.id, courseId: a.courseId, proof: a.proof })) : 'no-module' };
  }, before.pick.id);
  console.log('AFTER ' + JSON.stringify(after));
  expect(after.entry, 'the proven completion ticks the box for its own course').not.toBeNull();
  expect(after.entry.proof, 'the tick names the record that marked it').toBe('ach:' + achId);
  expect(after.entry.at, 'and carries a date').toMatch(/^\d{4}-\d{2}-\d{2}$/);

  const box = page.locator('[data-id="' + before.pick.id + '"]').first();
  if (await box.count()) { await box.scrollIntoViewIfNeeded(); await page.waitForTimeout(600); await box.screenshot({ path: '/downloads/ach-tick/box-ticked.png' }); }
  else { await page.screenshot({ path: '/downloads/ach-tick/board-ticked.png' }); }

  await page.reload();
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  const rerender = await page.evaluate((boxId) => {
    const R = (window as any).HYT_ROADMAP;
    return { entry: (R.state.done || {})[boxId] || null };
  }, before.pick.id);
  console.log('RERENDER ' + JSON.stringify(rerender));
  expect(rerender.entry, 'the proof survives a re-render of the plan').toEqual(after.entry);

  const delRes = await fetch(API + '/achievements/' + achId, { method: 'DELETE', headers: auth });
  const del = { status: delRes.status };
  console.log('DEL ' + JSON.stringify(del));
  await page.reload();
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  const storedAfter = await (await fetch(API + '/roadmap', { headers: { Authorization: 'Bearer ' + token } })).json();
  const restored = await page.evaluate((boxId) => {
    const R = (window as any).HYT_ROADMAP;
    return { entry: (R.state.done || {})[boxId] || null, done: JSON.parse(JSON.stringify(R.state.done || {})), ids: R.state.ids.slice() };
  }, before.pick.id);
  const same = JSON.stringify(restored.done) === JSON.stringify(before.done) && JSON.stringify(restored.ids) === JSON.stringify(before.ids);
  const doneOf = (p: any) => JSON.stringify((p && (p.roadmap || p.plan) && ((p.roadmap || p.plan).done)) || {});
  const storedSame = doneOf(storedBefore) === doneOf(storedAfter);
  console.log('STORED ' + JSON.stringify({ same: storedSame, before: doneOf(storedBefore).slice(0, 160), after: doneOf(storedAfter).slice(0, 160) }));
  console.log('RESTORED ' + JSON.stringify({ entry: restored.entry, same, doneKeys: Object.keys(restored.done).length }));
  expect(restored.entry, 'removing the achievement reopens the box').toBeNull();
  expect(restored.done, 'and the plan is exactly what it was before the tick').toEqual(before.done);
  expect(restored.ids, 'with the same boxes, in the same order').toEqual(before.ids);
  expect(storedSame, 'the stored plan is the same before and after').toBe(true);
  await page.screenshot({ path: '/downloads/ach-tick/board-restored.png' });
});
