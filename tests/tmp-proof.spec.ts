import { test, expect } from '@playwright/test';
import { signIn, LITE_ORIGIN, DEMO_PASSWORD } from './support/sign-in';
const API = LITE_ORIGIN + '/api/v1';

test('proof section and board counts on one account', async ({ page }) => {
  test.setTimeout(240_000);
  const email = 'proof.' + Date.now() + '@example.com';
  await fetch(API + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Proof One', role: 'student', faculty: 'business', password: DEMO_PASSWORD }) });
  await signIn(page, email, { origin: LITE_ORIGIN });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(LITE_ORIGIN + '/pages/roadmap.html');
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const course = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    R.seedTrack('business');
    const step = R.items().filter((c: any) => c.courses && c.courses.length)[0];
    const id = step.courses[0].id;
    R.add(id);
    return id;
  });
  await page.waitForTimeout(2500);
  const token = (await (await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }) })).json()).token as string;
  const made = await (await fetch(API + '/achievements', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ title: 'Business Valuation Certificate', issuer: 'Coursera', link: 'https://www.coursera.org/verify/abc123', course_id: course, profile_kind: 'achievement' }) })).json();
  const achId = made.achievement.id;

  await page.reload();
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForTimeout(4500);
  const box = page.locator('[data-id="' + course + '"]').first();
  const txt = (await box.innerText()).replace(/\s+/g, ' ').trim();
  const proofHtml = await box.evaluate((el) => {
    const all = Array.from(el.querySelectorAll('*')).map((n) => ({ tag: n.tagName, cls: String((n as HTMLElement).className).slice(0, 30), text: (n.textContent || '').trim().slice(0, 60) }));
    return all.filter((n) => /proof/i.test(n.text) || /proof/i.test(n.cls)).slice(0, 6);
  });
  console.log('BOXTEXT ' + txt);
  console.log('PROOFNODES ' + JSON.stringify(proofHtml));
  const progress = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    const p = R.progress ? R.progress() : null;
    return { progress: p, done: Object.keys(R.state.done || {}).length, ids: R.state.ids.length };
  });
  console.log('PROGRESS1 ' + JSON.stringify(progress));
  await page.screenshot({ path: '/downloads/ach-tick/board-ticked.png', fullPage: false });
  await box.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  await box.screenshot({ path: '/downloads/ach-tick/box-ticked.png' });

  await fetch(API + '/achievements/' + achId, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
  await page.reload();
  await page.waitForFunction(() => !!(window as any).HYT_ROADMAP, null, { timeout: 60000 });
  await page.waitForTimeout(4500);
  const progress2 = await page.evaluate(() => {
    const R = (window as any).HYT_ROADMAP;
    return { progress: R.progress ? R.progress() : null, done: Object.keys(R.state.done || {}).length, ids: R.state.ids.length };
  });
  const who = await page.evaluate(() => { const e = document.querySelector('[data-account-email], .hyt-account-email'); return e ? e.textContent : (document.body.innerText.match(/Proof One/) ? 'Proof One in page' : 'no name found'); });
  console.log('PROGRESS2 ' + JSON.stringify(progress2) + ' WHO ' + who);
  await page.screenshot({ path: '/downloads/ach-tick/board-restored.png' });
});
