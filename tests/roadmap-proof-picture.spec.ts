import { test, expect, BrowserContext, Page } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';

/* Issue #2881: a step's proof can be a picture, not only a link.
 *
 * Every case drives the real page against the real lite API on one origin: the account is made
 * through /auth/register, the sign-in is the sign-in page, the upload is the file control inside
 * "Edit roadmap card", and the picture on the card is read from the bytes the private route
 * answers with. The account-scoping is checked the way a second person would meet it: another
 * account asks for the same address and gets nothing. */

const SITE = process.env.ROADMAP_PROOF_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
const STEP = 'step:data-ai:1:1';
const TRACK = 'data-ai';
const LINK = 'https://example.com/finished-work';

test.setTimeout(90_000);

async function account(tag: string) {
  const email = `proof.${tag}.${Date.now()}@example.com`;
  const resp = await fetch(API + '/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Roadmap Proof Student', role: 'student', password: DEMO_PASSWORD }),
  });
  expect(resp.ok, `register ${email}: ${resp.status}`).toBe(true);
  return { email, token: (await resp.json()).token };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function project(token: string) {
  const response = await fetch(API + '/roadmap/projects', {
    method: 'POST', headers: { ...auth(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Picture proof project', track: TRACK, roadmap: { ids: [STEP], track: TRACK, layout: 'layers' } }),
  });
  expect(response.status).toBe(201);
  return String((await response.json()).project.projectId);
}

async function plan(token: string, id: string) {
  const response = await fetch(API + '/roadmap/projects/' + id, { headers: auth(token) });
  expect(response.ok).toBe(true);
  return (await response.json()).project.roadmap;
}

/* A picture of "finished work": a real PNG, made by the browser, so what is uploaded and what is
   read back can be compared byte for byte. */
async function proofImage(context: BrowserContext) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 165 });
  await page.setContent('<body style="margin:0;background:#255bb1;color:#fff;display:grid;align-content:center;justify-items:center;height:100vh;font:700 25px system-ui"><span>Finished work</span><small style="font-size:14px">Sample project screenshot</small></body>');
  const png = await page.screenshot();
  await page.close();
  return png;
}

/* The bar's account control is the shared-shell chip on a content page and the topbar chip on the
   pages that draw their own; both open the same menu, and Sign out is the same row in it. */
async function signOut(page: Page) {
  await page.locator('#hyt-ws-profile-chip, #hyt-account-chip').first().click();
  await page.locator('#hyt-account-menu-signout').click();
  await expect(page).toHaveURL(/auth\.html/);
}

const cardOf = (page: Page) => page.locator(`.hyt-cnode[data-id="${STEP}"]`);
const naturalWidth = (page: Page) =>
  cardOf(page).getByRole('img', { name: /Picture proof/ }).evaluate((img: HTMLImageElement) => img.naturalWidth);

async function openPlan(page: Page, email: string) {
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(cardOf(page)).toBeVisible({ timeout: 25000 });
}

test('a picture and a link are saved from the card, drawn on it, and still there after a reload', async ({ page, context }, info) => {
  const owner = await account(info.project.name);
  const projectId = await project(owner.token);
  const png = await proofImage(context);
  await openPlan(page, owner.email);

  await cardOf(page).getByRole('button', { name: /Edit roadmap card:/ }).click({ force: true });
  const dialog = page.getByRole('dialog', { name: 'Edit roadmap card' });
  await expect(dialog.getByLabel('Proof picture')).toBeEnabled();
  await dialog.getByRole('textbox', { name: /^Proof link/ }).fill(LINK);
  await dialog.getByLabel('Proof picture').setInputFiles({ name: 'finished-work.png', mimeType: 'image/png', buffer: png });
  await dialog.screenshot({ path: shot(`roadmap-proof-${info.project.name}-upload.png`) });
  const uploaded = page.waitForResponse((res) => res.request().method() === 'PUT' && res.url().includes('/proof/'));
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await uploaded).ok()).toBe(true);
  await expect(dialog).toHaveCount(0);

  const link = cardOf(page).locator('.hyt-node-proof');
  await expect(link).toHaveAttribute('href', LINK);
  await expect.poll(() => naturalWidth(page)).toBe(320);

  /* the plan carries the id and the link, and the bytes are the bytes that were chosen */
  const saved = await plan(owner.token, projectId);
  expect(saved.proof[STEP]).toBe(LINK);
  const id = saved.proofMedia[STEP];
  expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
  const image = await fetch(API + '/roadmap/proof/' + id, { headers: auth(owner.token) });
  expect(image.status).toBe(200);
  expect(image.headers.get('cache-control')).toContain('no-store');
  expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
  /* the old public address does not answer for a private picture */
  expect((await fetch(API + '/media/' + id)).status).toBe(404);

  await page.reload();
  await expect(cardOf(page)).toBeVisible({ timeout: 25000 });
  await expect.poll(() => naturalWidth(page)).toBe(320);
  await expect(link).toHaveAttribute('href', LINK);
  /* Both themes, each one asked for and then confirmed on the document, so a frame named "light"
     is a light frame: the page's own default follows the operating system. */
  for (const theme of ['light', 'dark']) {
    await page.evaluate((wanted: string) => localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({ theme: wanted })), theme);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect.poll(() => naturalWidth(page)).toBe(320);
    await cardOf(page).screenshot({ path: shot(`roadmap-proof-${info.project.name}-${theme}.png`) });
  }
});

test('the picture is the owner\'s alone, comes back in a new session, and goes when the step goes', async ({ page, context }, info) => {
  const owner = await account('owner.' + info.project.name);
  const another = await account('other.' + info.project.name);
  const projectId = await project(owner.token);
  const png = await proofImage(context);
  const upload = await fetch(`${API}/roadmap/projects/${projectId}/proof/${encodeURIComponent(STEP)}`, {
    method: 'PUT', headers: { ...auth(owner.token), 'Content-Type': 'image/png' }, body: png,
  });
  expect(upload.status).toBe(200);
  const id = (await upload.json()).mediaId;
  const media = API + '/roadmap/proof/' + id;
  expect((await fetch(media)).status).toBe(401);
  expect((await fetch(media, { headers: auth(another.token) })).status).toBe(404);

  await openPlan(page, owner.email);
  await expect.poll(() => naturalWidth(page)).toBe(320);

  /* another account, signed in through the real menu, sees no picture of his */
  await signOut(page);
  await signIn(page, another.email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await expect(page.locator('.hyt-step-proof-picture')).toHaveCount(0);

  /* back to the owner: the picture is still his, on a session that never uploaded it */
  await signOut(page);
  await openPlan(page, owner.email);
  await expect.poll(() => naturalWidth(page)).toBe(320);

  /* removing the step removes the picture: the address stops answering and the plan forgets it */
  page.once('dialog', (d) => d.accept());
  await cardOf(page).locator('[data-remove]').click({ force: true });
  await expect(cardOf(page)).toHaveCount(0);
  await expect.poll(async () => (await fetch(media, { headers: auth(owner.token) })).status).toBe(404);
  expect((await plan(owner.token, projectId)).proofMedia).toBeUndefined();
  await page.screenshot({ path: shot(`roadmap-proof-${info.project.name}-removed.png`) });
});

test('proof bytes are removed with a plan and with an account', async ({}, info) => {
  const owner = await account('cleanup.' + info.project.name);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2kAAAAASUVORK5CYII=', 'base64');
  async function attach(projectId: string) {
    const response = await fetch(`${API}/roadmap/projects/${projectId}/proof/${encodeURIComponent(STEP)}`, {
      method: 'PUT', headers: { ...auth(owner.token), 'Content-Type': 'image/png' }, body: png,
    });
    expect(response.status).toBe(200);
    return (await response.json()).mediaId;
  }
  const deleted = await project(owner.token);
  const first = await attach(deleted);
  expect((await fetch(API + '/roadmap/projects/' + deleted, { method: 'DELETE', headers: auth(owner.token) })).status).toBe(200);
  expect((await fetch(API + '/roadmap/proof/' + first, { headers: auth(owner.token) })).status).toBe(404);
  const second = await attach(await project(owner.token));
  expect((await fetch(API + '/roadmap/proof/' + second, { headers: auth(owner.token) })).status).toBe(200);
  const response = await fetch(API + '/auth/account', {
    method: 'DELETE', headers: { ...auth(owner.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'DELETE', password: DEMO_PASSWORD }),
  });
  expect(response.status).toBe(200);
  expect((await response.json()).removed.media).toBe(1);
});

test('the editor takes a saved picture off, and clearing the plan takes the bytes too', async ({ page, context }, info) => {
  const owner = await account('editor.' + info.project.name);
  const projectId = await project(owner.token);
  const png = await proofImage(context);
  async function upload() {
    const response = await fetch(`${API}/roadmap/projects/${projectId}/proof/${encodeURIComponent(STEP)}`, {
      method: 'PUT', headers: { ...auth(owner.token), 'Content-Type': 'image/png' }, body: png,
    });
    expect(response.status).toBe(200);
    return (await response.json()).mediaId as string;
  }
  const first = await upload();
  await openPlan(page, owner.email);
  await expect.poll(() => naturalWidth(page)).toBe(320);

  /* the editor offers to take the picture off, and doing it removes the bytes, not only the id */
  await cardOf(page).getByRole('button', { name: /Edit roadmap card:/ }).click({ force: true });
  const dialog = page.getByRole('dialog', { name: 'Edit roadmap card' });
  await dialog.getByLabel('Remove saved picture').check();
  const removed = page.waitForResponse((res) => res.request().method() === 'DELETE' && res.url().includes('/proof/'));
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await removed).ok()).toBe(true);
  await expect(dialog).toHaveCount(0);
  await expect(cardOf(page).locator('.hyt-step-proof-picture')).toHaveCount(0);
  await expect.poll(async () => (await fetch(API + '/roadmap/proof/' + first, { headers: auth(owner.token) })).status).toBe(404);
  expect((await plan(owner.token, projectId)).proofMedia).toBeUndefined();

  /* Clearing the plan takes the picture with it. This is the request the Clear roadmap control
     sends - the plan with no steps on it - asserted at the route, because the control itself has a
     separate defect: on a page that has just been reloaded it sends no request at all. */
  const second = await upload();
  const cleared = await fetch(API + '/roadmap', {
    method: 'PUT', headers: { ...auth(owner.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ track: TRACK, projectId, roadmap: { ids: [], track: TRACK } }),
  });
  expect(cleared.status).toBe(200);
  await expect.poll(async () => (await fetch(API + '/roadmap/proof/' + second, { headers: auth(owner.token) })).status).toBe(404);
  expect((await plan(owner.token, projectId)).proofMedia).toBeUndefined();
});
