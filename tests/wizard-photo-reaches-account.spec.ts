import { test, expect } from '@playwright/test';
import { LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import * as fs from 'node:fs';
import * as path from 'node:path';

/*
 * A photo picked in the wizard reaches the account, and it reaches it small.
 *
 * WHY THIS EXISTS. The wizard runs before there is an account: the photo waits in IndexedDB until
 * sign-up hands it over (js/pending-files.js, js/onboarding-flow.js, js/auth.js pushPendingPhoto).
 * That is two pages and one navigation, and it is the signed-out path the suite has never walked -
 * the same gap that let a broken save ship. Two things are asserted, both from the account rather
 * than from the page:
 *
 *   1. the store keeps a PREPARED photo, not the file that was picked: an account-sized data URL
 *      inside the module's 60,000-character budget and no raw Blob (6.9 MB of raw JPEG waiting in
 *      a browser for a sign-up that may never finish is somebody's storage gone);
 *   2. the account created afterwards carries that photo - GET /auth/me answers an avatarUrl that
 *      is the prepared one, not the original bytes.
 */

const PHOTO = path.join(__dirname, '..', 'docs', 'design', 'versions', 'v08-2026-12-10-build-frames', '01-landing.png');

test('a photo chosen in the wizard is prepared before it is stored, and the account carries it', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = 'wizard.photo.' + Date.now() + '@example.com';
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(LITE_ORIGIN + '/pages/onboarding.html');
  await page.waitForFunction(() => !!(window as any).HYT_PENDING_FILES, null, { timeout: 60000 });

  /* the first page asks for a photo, a name, an email and a phone number */
  const fields = page.locator('input[type=text], input[type=email], input[type=tel]');
  await expect(fields.first()).toBeVisible({ timeout: 60000 });
  const answers = ['Wizard Photo', email, '01000000000'];
  for (let i = 0; i < answers.length; i += 1) await fields.nth(i).fill(answers[i]);
  const bytes = fs.readFileSync(PHOTO).length;
  await page.locator('input[type=file]').first().setInputFiles(PHOTO);
  await page.waitForTimeout(3000);

  /* the store, read directly: a prepared record, and no Blob */
  await expect.poll(async () => page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('hyt_pending_cv', 1);
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('files')) return resolve(null);
      const get = db.transaction('files', 'readonly').objectStore('files').get('photo');
      get.onsuccess = () => resolve(get.result || null);
      get.onerror = () => resolve(null);
    };
  })), { timeout: 60000, message: 'the wizard stored no pending photo' }).not.toBeNull();

  const stored = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('hyt_pending_cv', 1);
    req.onsuccess = () => {
      const get = req.result.transaction('files', 'readonly').objectStore('files').get('photo');
      get.onsuccess = () => {
        const row: any = get.result || {};
        resolve({
          rawBytes: row.blob ? row.blob.size : 0,
          accountChars: row.prepared ? String(row.prepared.account || '').length : 0,
          thumbChars: row.prepared ? String(row.prepared.thumb || '').length : 0,
          account: row.prepared ? String(row.prepared.account || '') : '',
        });
      };
    };
  })) as any;
  console.log(`PICKED ${bytes} bytes -> stored raw ${stored.rawBytes}, account ${stored.accountChars} chars, thumb ${stored.thumbChars} chars`);
  expect(stored.rawBytes, 'the raw file is in the store, so the shrink happens somewhere else').toBe(0);
  expect(stored.accountChars).toBeGreaterThan(0);
  expect(stored.accountChars).toBeLessThanOrEqual(60000);

  /* sign up on the auth page with the photo still waiting */
  await page.goto(LITE_ORIGIN + '/pages/auth.html');
  await page.waitForTimeout(2000);
  await page.click('#btn-signup');
  await page.waitForTimeout(800);
  await page.fill('#signup-name', 'Wizard Photo');
  await page.fill('#signup-email', email);
  await page.fill('#signup-password', DEMO_PASSWORD);
  await page.fill('#signup-password-confirm', DEMO_PASSWORD);
  await page.selectOption('#signup-role', 'student');
  await page.click('#signup-submit-btn');
  await page.waitForTimeout(6000);
  await expect.poll(async () => page.evaluate(() => Boolean(localStorage.getItem('hyt_token') || sessionStorage.getItem('hyt_token'))),
    { timeout: 60000, message: 'sign-up did not leave a token' }).toBe(true);

  const token = await page.evaluate(() => localStorage.getItem('hyt_token') || sessionStorage.getItem('hyt_token'));
  const me = await request.get(LITE_ORIGIN + '/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } });
  expect(me.status()).toBe(200);
  const body = await me.json();
  const user = body.user || body.data || body;
  const avatar = String((user && user.avatarUrl) || '');
  console.log(`ACCOUNT avatar ${avatar.length} chars`);
  expect(avatar.startsWith('data:image/'), 'the account carries no photo, so the wizard lost it on the way').toBe(true);
  expect(avatar.length).toBeLessThanOrEqual(60000);
  expect(avatar, 'the account carries a different photo from the one the wizard prepared').toBe(stored.account);

  /* and the entry is consumed rather than left behind */
  const left = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('hyt_pending_cv', 1);
    req.onsuccess = () => {
      const keys = req.result.transaction('files', 'readonly').objectStore('files').getAllKeys();
      keys.onsuccess = () => resolve(keys.result || []);
    };
    req.onerror = () => resolve(['error']);
  }));
  expect(left, 'the pending entry is still in the browser after it was handed over').toEqual([]);
});
