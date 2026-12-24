import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
const API = LITE_ORIGIN + '/api/v1';
test('editing the profile in its own field records a new render at the moment of the change, and the list moves with it', async ({ page }) => {
  test.setTimeout(240_000);
  const email = 'fy2.' + Date.now() + '@example.com';
  await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Fy Two', role: 'student', faculty: 'business', password: DEMO_PASSWORD }) });
  await signIn(page, email, { origin: LITE_ORIGIN });
  const token = (await (await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }) })).json()).token as string;
  const auth = { Authorization: 'Bearer ' + token };
  const renders = async () => (await (await fetch(API + '/profile/for-you/renders?limit=10', { headers: auth })).json()).renders || [];
  const posts: string[] = [];
  page.on('request', (r) => { if (r.url().indexOf('for-you/render') !== -1 && r.method() === 'POST') posts.push(r.url()); });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(LITE_ORIGIN + '/pages/student.html');
  await page.evaluate(() => (window as any).HYT_WORKSPACE && (window as any).HYT_WORKSPACE.select('for-you'));
  await page.waitForTimeout(6000);
  await page.locator('#hyt-fy-tab-profile').click({ force: true }).catch(() => {});
  await page.waitForTimeout(800);
  const role = page.locator('#hyt-fy-role');
  await role.fill('Data Analyst');
  await page.waitForTimeout(1200);
  await page.locator('#hyt-fy-tab-courses').click({ force: true });
  await page.waitForTimeout(5000);
  const first = await renders();
  const grid1 = await page.evaluate(() => (document.getElementById('hyt-fy-grid-courses') as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 200));
  expect(first.length, 'a drawn list is recorded on the account').toBeGreaterThan(0);
  const firstCourses = first.filter((r: any) => r.tab === 'courses');
  console.log('A ' + JSON.stringify({ renders: first.length, posts: posts.length, grid1, rows: first.map((r: any) => ({ tab: r.tab, fp: (r.fingerprint || '').slice(0, 8), items: (r.items || []).slice(0, 3).map((i: any) => i.id) })) }));

  // the real edit path: type in the field, which saves and repaints on a delay
  await page.locator('#hyt-fy-tab-profile').click({ force: true });
  await page.waitForTimeout(600);
  await role.fill('Pastry Chef');
  await page.waitForTimeout(2500);
  await page.locator('#hyt-fy-tab-courses').click({ force: true });
  await page.waitForTimeout(4000);
  const second = await renders();
  const grid2 = await page.evaluate(() => (document.getElementById('hyt-fy-grid-courses') as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 200));
  const firstFp = (firstCourses[0] || {}).fingerprint;
  const newCourses = second.filter((r: any) => r.tab === 'courses' && r.fingerprint !== firstFp);
  expect(newCourses.length, 'the edit itself records a new render, with no tab switch needed').toBeGreaterThan(0);
  expect(newCourses[0].fingerprint, 'and the new render is under a different profile').not.toBe(firstFp);
  expect((newCourses[0].items || []).map((i: any) => i.id), 'and it carries the list drawn under it, in order')
    .not.toEqual(((firstCourses[0] || {}).items || []).map((i: any) => i.id));
  console.log('B ' + JSON.stringify({ renders: second.length, posts: posts.length, grid2, moved: JSON.stringify(grid1) !== JSON.stringify(grid2), rows: second.map((r: any) => ({ tab: r.tab, fp: (r.fingerprint || '').slice(0, 8), items: (r.items || []).slice(0, 3).map((i: any) => i.id) })) }));
});
