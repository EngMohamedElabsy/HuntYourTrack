import { test, expect } from '@playwright/test';
const LITE = 'http://127.0.0.1:4322';
const PASSWORD = 'HuntYourTrack2026!';

test.beforeEach(async ({ page }) => {
  await page.addInitScript((base: string) => { try { localStorage.setItem('hytApiBase', base); } catch (e) {} }, LITE);
});

test('frame: the open wordmark at 375', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${LITE}/pages/courses.html?api=${LITE}`);
  await page.waitForTimeout(2500);
  const brand = page.locator('.landing-nav .brand-wrapper').first();
  await brand.tap();
  await page.waitForTimeout(700);
  await page.screenshot({ path: '/tmp/frame-wordmark-375.png' });
});

test('frame: the two apply controls, and what the record control does', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${LITE}/pages/auth.html?api=${LITE}`);
  await page.fill('#login-email', 'student@huntyourtrack.local');
  await page.fill('#login-password', PASSWORD);
  await page.click('#login-submit-btn');
  await page.waitForTimeout(2500);
  await page.goto(`${LITE}/pages/details.html?type=internship&id=opp-microsoft-2027&api=${LITE}`);
  await page.waitForTimeout(3000);
  const aside = page.locator('aside').first();
  await aside.screenshot({ path: '/tmp/frame-apply-controls-1440.png' });
  const btn = page.locator('#details-apply-in-app').first();
  await btn.click();
  await page.waitForTimeout(1200);
  const modal = page.locator('#hyt-opp-apply-modal');
  const visible = await modal.isVisible().catch(() => false);
  const confirmLabel = await page.locator('#confirm-apply-btn').textContent().catch(() => null);
  console.log('AFTER-CLICK', JSON.stringify({ modalVisible: visible, confirmLabel: (confirmLabel || '').trim() }));
  await page.screenshot({ path: '/tmp/frame-apply-modal-1440.png' });
  expect(visible).toBe(true);
});
