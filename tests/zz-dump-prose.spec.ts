import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
import { shot } from './support/shots';
const SITE = process.env.ROADMAP_CREATE_TEST_ORIGIN || LITE_ORIGIN;
const API = SITE + '/api/v1';
test.setTimeout(90_000);
test('dump the prose on the roadmap page', async ({ page }) => {
  const email = 'prose2.' + Date.now() + '@example.com';
  const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'P', role: 'student', password: DEMO_PASSWORD }) });
  expect(reg.ok).toBe(true);
  await signIn(page, email, { origin: SITE });
  await page.goto(SITE + '/pages/roadmap.html');
  await page.waitForTimeout(2500);
  const dump = await page.evaluate(() => {
    const out: any[] = [];
    const walk = (el: Element) => {
      if (el.children.length === 0) {
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t.length > 40) {
          const r = el.getBoundingClientRect();
          if (getComputedStyle(el).display !== 'none' && r.height > 0 && !el.closest('.hyt-sr-only')) {
            out.push({ tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().slice(0, 40), top: Math.round(r.top + window.scrollY), text: t.slice(0, 260) });
          }
        }
        return;
      }
      Array.prototype.forEach.call(el.children, walk);
    };
    walk(document.body);
    return out;
  });
  dump.sort((a: any, b: any) => a.top - b.top).forEach((d: any) => console.log('T | ' + d.top + ' | ' + d.tag + '.' + d.cls + ' | ' + d.text));
  await page.screenshot({ path: shot('roadmap-page-top.png'), fullPage: false });
});
