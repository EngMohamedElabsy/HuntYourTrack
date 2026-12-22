import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(90_000);
test('dump the prose on the roadmap page', async ({ page }) => {
  const email = 'prose.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'P', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await page.waitForTimeout(2500);
  const dump = await page.evaluate(() => {
    const out: any[] = [];
    document.querySelectorAll('main p, main h1, main h2, main h3, section p, .hyt-surface p, [class*="hyt"] p').forEach((el) => {
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!t) return;
      const r = el.getBoundingClientRect();
      const vis = getComputedStyle(el).display !== 'none' && r.height > 0;
      if (!vis) return;
      out.push({ tag: el.tagName.toLowerCase(), cls: el.className, text: t.slice(0, 220), top: Math.round(r.top) });
    });
    return out;
  });
  dump.forEach((d: any) => console.log('P | ' + d.tag + ' | ' + d.cls + ' | ' + d.top + ' | ' + d.text));
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll('button[aria-expanded]')).map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) + ' :: ' + (b.getAttribute('aria-label') || '')));
  console.log('EXPANDABLE ' + JSON.stringify(btns));
});
