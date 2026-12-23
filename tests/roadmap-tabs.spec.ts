import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';

/* His file metaphor, the part that was missing: a plus on the row of open files, and a tab dragged
 * onto another tab joining that tab's folder. The tabs and their close X were already there. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(180_000);

async function student(page: any) {
  const email = 'tb.' + Date.now() + Math.round(Math.random() * 999) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'TB', role: 'student', password: DEMO_PASSWORD }),
  });
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  const account = async () => {
    const r = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
    return (r.roadmaps || []) as any[];
  };
  return { email, token, account };
}

async function makePlan(page: any, name: string, which = 0) {
  await page.goto(SITE + '/pages/roadmap.html');
  await expect.poll(async () => page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean).length), { timeout: 30000 }).toBeGreaterThan(1);
  /* the track is chosen BEFORE the name: a plan that exists belongs to the track it was made on, so
     the menu refuses to move it afterwards - which is the page being right, and the setup being
     wrong if it chose the track after Create */
  const tracks = await page.locator('#hyt-rm-track option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  await page.locator('#hyt-rm-track').selectOption(tracks[which] || tracks[0]);
  await page.waitForTimeout(600);
  await page.evaluate(() => (window as any).HYT_ROADMAP_SURFACE.openProjectForm());
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', name);
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  await page.waitForTimeout(1200);
}

test('the row of open files carries a plus, and it opens the naming form', async ({ page }) => {
  await student(page);
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  const plus = page.locator('#hyt-open-docs-plus');
  await expect(plus).toBeVisible({ timeout: 20000 });
  await plus.click();
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
});

test('a tab dragged onto another tab joins that tab\'s folder', async ({ page }) => {
  const { account } = await student(page);
  await makePlan(page, 'Filed plan');
  await expect.poll(async () => (await account()).filter((r) => r.name === 'Filed plan').length, { timeout: 30000 }).toBe(1);
  const first = (await account()).filter((r) => r.name === 'Filed plan')[0];
  /* put it in a folder with the Move control, the way a reader does */
  await page.locator('#hyt-roadmap-move').click();
  await page.fill('#hyt-roadmap-folder', 'Certifications');
  await page.locator('#hyt-roadmap-folder').press('Enter');
  await expect.poll(async () => (await account()).filter((r) => r.projectId === first.projectId)[0].folder, { timeout: 30000 }).toBe('Certifications');

  await makePlan(page, 'Loose plan', 1);
  await expect.poll(async () => (await account()).filter((r) => r.name === 'Loose plan').length, { timeout: 30000 }).toBe(1);
  const loose = (await account()).filter((r) => r.name === 'Loose plan')[0];
  expect(loose.folder || '').toBe('');

  /* both are open as tabs; drag the loose one onto the filed one */
  /* both files are open as tabs before anything is dragged */
  await expect.poll(async () => page.locator('#hyt-open-docs [data-doc]').count(), { timeout: 20000 }).toBe(2);
  const from = page.locator('#hyt-open-docs [data-doc="' + loose.projectId + '"]');
  const onto = page.locator('#hyt-open-docs [data-doc="' + first.projectId + '"]');
  await expect(from).toBeVisible({ timeout: 20000 });
  await expect(onto).toBeVisible({ timeout: 20000 });
  await from.dragTo(onto);
  await expect.poll(async () => (await account()).filter((r) => r.projectId === loose.projectId)[0].folder, { timeout: 30000 }).toBe('Certifications');
  /* and the chip says so */
  await expect(page.locator('#hyt-open-docs [data-doc="' + loose.projectId + '"]')).toContainText('Certifications', { timeout: 20000 });
});

/* The direction people find by accident and then cannot undo: a filed tab dropped on a tab that
 * stands alone comes out of its folder. Without this, the only draggable outcome is "goes in", and
 * a misfire leaves a plan filed somewhere with no way back but the Move box. */
test('a filed tab dragged onto a standalone tab comes out of its folder', async ({ page }) => {
  const { account } = await student(page);
  await makePlan(page, 'Filed plan');
  await expect.poll(async () => (await account()).filter((r) => r.name === 'Filed plan').length, { timeout: 30000 }).toBe(1);
  const filed = (await account()).filter((r) => r.name === 'Filed plan')[0];
  await page.locator('#hyt-roadmap-move').click();
  await page.fill('#hyt-roadmap-folder', 'Certifications');
  await page.locator('#hyt-roadmap-folder').press('Enter');
  await expect.poll(async () => (await account()).filter((r) => r.projectId === filed.projectId)[0].folder, { timeout: 30000 }).toBe('Certifications');

  await makePlan(page, 'Loose plan', 1);
  await expect.poll(async () => (await account()).filter((r) => r.name === 'Loose plan').length, { timeout: 30000 }).toBe(1);
  const loose = (await account()).filter((r) => r.name === 'Loose plan')[0];
  expect(loose.folder || '').toBe('');

  await expect.poll(async () => page.locator('#hyt-open-docs [data-doc]').count(), { timeout: 20000 }).toBe(2);
  const from = page.locator('#hyt-open-docs [data-doc="' + filed.projectId + '"]');
  const onto = page.locator('#hyt-open-docs [data-doc="' + loose.projectId + '"]');
  await expect(from).toBeVisible({ timeout: 20000 });
  await expect(onto).toBeVisible({ timeout: 20000 });
  await expect(from).toContainText('Certifications', { timeout: 20000 });
  await from.dragTo(onto);
  await expect.poll(async () => (await account()).filter((r) => r.projectId === filed.projectId)[0].folder || '', { timeout: 30000 }).toBe('');
  /* the loose one did not move, and the chip dropped the folder name */
  expect((await account()).filter((r) => r.projectId === loose.projectId)[0].folder || '').toBe('');
  await expect(page.locator('#hyt-open-docs [data-doc="' + filed.projectId + '"]')).not.toContainText('Certifications', { timeout: 20000 });
});
