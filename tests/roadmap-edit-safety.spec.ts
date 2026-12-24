import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';

/* Three presses the walk found doing the wrong thing, driven the way a reader drives them.
 *
 * Move into a folder that the plan is already in used to splice the new text into the middle of the
 * old one and write that to the account; Delete on a selected box did nothing at all; and importing
 * a plan with no track said "into ." - a sentence with the place missing. */

const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(180_000);

async function student(page: any) {
  const email = 'es.' + Date.now() + Math.round(Math.random() * 999) + '@example.com';
  const reg = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'ES', role: 'student', password: DEMO_PASSWORD }),
  });
  const token = (await reg.json()).token as string;
  await signIn(page, email, { origin: SITE });
  const account = async () => {
    const r = await (await fetch(API + '/roadmaps', { headers: { Authorization: 'Bearer ' + token } })).json();
    return (r.roadmaps || []) as any[];
  };
  return { email, token, account };
}

async function namedPlan(page: any, name: string, withLadder = false) {
  await page.goto(SITE + '/pages/roadmap.html');
  const sel = page.locator('#hyt-rm-track');
  await expect.poll(async () => sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean).length), { timeout: 30000 }).toBeGreaterThan(1);
  const tracks = await sel.locator('option').evaluateAll((els: Element[]) =>
    (els as HTMLOptionElement[]).map((o) => o.value).filter(Boolean));
  await sel.selectOption(tracks.indexOf('agriculture') >= 0 ? 'agriculture' : tracks[1]);
  /* the track is written as the plan is made; if the menu was rebuilt under the press, choose again */
  await expect.poll(async () => page.evaluate(() => String(((window as any).HYT_ROADMAP.state || {}).track || '')), { timeout: 15000 }).not.toBe('');
  await page.waitForTimeout(1200);
  console.log('NAMEDPLAN form=' + await page.locator('#hyt-project-form').isVisible() + ' track=' + await page.evaluate(() => String(((window as any).HYT_ROADMAP.state || {}).track || '')));
  await expect(page.locator('#hyt-project-form')).toBeVisible({ timeout: 20000 });
  await page.fill('#hyt-project-name', name);
  await page.getByRole('button', { name: /^Create$/ }).first().click();
  if (withLadder) {
    const put = page.getByRole('button', { name: /Put all \d+ steps on my plan/ });
    if (await put.count()) await put.first().click();
    await expect(page.locator('.hyt-node').first()).toBeVisible({ timeout: 20000 });
  }
}

test('moving a plan into the folder it is already in does not splice the name into itself', async ({ page }) => {
  const { account } = await student(page);
  await namedPlan(page, 'SQL path');
  /* first move: into Certifications */
  await page.locator('#hyt-roadmap-move').click();
  await expect(page.locator('#hyt-roadmap-folder')).toHaveValue('');
  await page.locator('#hyt-roadmap-folder').fill('Certifications');
  await page.locator('#hyt-roadmap-folder').press('Enter');
  await expect.poll(async () => (await account()).map((r) => r.folder).join('|'), { timeout: 30000 }).toBe('Certifications');
  /* second move: the field starts empty and typing the same name again leaves it exactly that */
  await page.locator('#hyt-roadmap-move').click();
  const field = page.locator('#hyt-roadmap-folder');
  await expect(field).toHaveValue('');
  await expect(field).toHaveAttribute('placeholder', /now: Certifications/);
  await field.type('Certifications', { delay: 20 });
  await field.press('Enter');
  await expect.poll(async () => (await account()).map((r) => r.folder).join('|'), { timeout: 30000 }).toBe('Certifications');
  expect((await account())[0].folder).not.toContain('CertificatCertifications');
});

test('Delete on a selected box removes it', async ({ page }) => {
  await student(page);
  await namedPlan(page, 'Delete me', true);
  const before = await page.locator('.hyt-node').count();
  expect(before).toBeGreaterThan(1);
  await page.locator('.hyt-node').first().click();
  await page.keyboard.press('Delete');
  await expect.poll(async () => page.locator('.hyt-node').count(), { timeout: 20000 }).toBe(before - 1);
});

test('an import with no track says where the boxes went', async ({ page }) => {
  await student(page);
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('#hyt-rm-q')).toBeVisible({ timeout: 30000 });
  /* the file the page exports: a format and version it reads, and the plan under "plan" */
  const plan = JSON.stringify({
    format: 'hyt_roadmap', version: 2,
    plan: { ids: [], cards: [], pos: {}, notes: {}, custom: {}, done: {}, placed: {}, cardText: {}, nums: {}, seq: 0, edges: [], track: '', view: { x: 0, y: 0, k: 1 } },
  });
  await page.setInputFiles('#hyt-rm-import-file', { name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(plan) });
  await page.waitForTimeout(2500);
  console.log('IMPORT SAID ' + JSON.stringify(await page.evaluate(() => (document.getElementById('hyt-rm-status') || {}).textContent || '')));
  await expect.poll(async () => page.evaluate(() => {
    const el = document.getElementById('hyt-rm-status');
    return el ? el.textContent || '' : '';
    /* The import lands on the account now, so the sentence names the save rather than a new plan:
       measured, "Saved to your account as "My first roadmap". Name it whatever you like." The old
       words described an import that made a separate plan. */
  }), { timeout: 20000 }).toContain('Saved to your account as');
  const said = await page.evaluate(() => (document.getElementById('hyt-rm-status') || {}).textContent || '');
  console.log('IMPORT SAID ' + JSON.stringify(said));
  expect(said).not.toMatch(/into\s*\./);
});

test('Clear roadmap empties the plan, and Undo brings it back', async ({ page }) => {
  await student(page);
  await namedPlan(page, 'Clear me', true);
  const before = await page.locator('.hyt-node').count();
  expect(before).toBeGreaterThan(1);
  await page.locator('#hyt-rm-clear').click();
  await expect.poll(async () => page.locator('.hyt-node').count(), { timeout: 20000 }).toBe(0);
  await expect.poll(async () => page.evaluate(() => (document.getElementById('hyt-rm-status') || {}).textContent || ''), { timeout: 10000 })
    .toContain('Roadmap cleared');
  /* the press is undoable, and undo puts the boxes back */
  await page.getByRole('button', { name: /^Undo$/ }).first().click();
  await expect.poll(async () => page.locator('.hyt-node').count(), { timeout: 20000 }).toBe(before);
});
