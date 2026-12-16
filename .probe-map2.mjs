import { chromium } from 'playwright';
const API = 'http://127.0.0.1:4322/api/v1';
const SITE = 'http://127.0.0.1:4321';
const OUT = '/downloads/map-frames';
const login = await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' }) });
const auth = await login.json();
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(([token, user]) => {
  try {
    localStorage.setItem('hyt_token', token);
    localStorage.setItem('hyt_session_user', JSON.stringify(user));
    localStorage.setItem('hytApiBase', 'http://127.0.0.1:4322/api/v1');
    localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({ theme: 'light' }));
  } catch (e) {}
}, [auth.token, auth.user]);
const page = await ctx.newPage();
await page.goto(SITE + '/pages/roadmap.html#map', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#hyt-map-panel', { timeout: 20000 });
await page.waitForTimeout(4500);

const cards = page.locator('#hyt-map .hyt-map-card[data-node]');
console.log('cards drawn:', await cards.count());
const kinds = await page.evaluate(() => {
  const out = {};
  document.querySelectorAll('#hyt-map .hyt-map-card[data-node]').forEach((c) => {
    const k = (c.className.match(/is-(\w+)/) || [])[1] || '?';
    out[k] = (out[k] || 0) + 1;
  });
  return out;
});
console.log('cards by kind:', JSON.stringify(kinds));
console.log('zoom on open:', await page.locator('#hyt-map-zoom-level').textContent());

const measure = () => page.evaluate(() => {
  const host = document.getElementById('hyt-map');
  const world = host.querySelector('.hyt-map-cv') || host.firstElementChild;
  let scale = 1;
  const t = world ? getComputedStyle(world).transform : '';
  const m = /matrix\(([^)]+)\)/.exec(t || '');
  if (m) scale = parseFloat(m[1].split(',')[0]) || 1;
  let smallest = 99, sample = '';
  host.querySelectorAll('.hyt-map-card *').forEach((el) => {
    const text = (el.textContent || '').trim();
    if (!text || el.children.length) return;
    const px = parseFloat(getComputedStyle(el).fontSize) || 0;
    if (px && px * scale < smallest) { smallest = px * scale; sample = text.slice(0, 30); }
  });
  return { scale: Math.round(scale * 100) / 100, smallestPx: Math.round(smallest * 10) / 10, sample };
});
console.log('at open:', JSON.stringify(await measure()));
await page.screenshot({ path: OUT + '/m1-map-1280-light.png' });

// press a course card: the rail should name what it is joined to
const course = page.locator('#hyt-map .hyt-map-card.is-course[data-node]').first();
await course.click({ force: true });
await page.waitForTimeout(700);
const rail = await page.evaluate(() => (document.getElementById('hyt-map-rail') || {}).innerText || '');
console.log('rail after pressing a course (first 500):', JSON.stringify(rail.slice(0, 500)));
const dimmed = await page.evaluate(() => document.querySelectorAll('#hyt-map .hyt-map-card.is-dim').length);
console.log('cards dimmed by the press:', dimmed, 'of', await cards.count());
await page.screenshot({ path: OUT + '/m3-map-card-pressed-1280-light.png' });

// three steps in, how legible does it get?
for (let i = 0; i < 3; i += 1) { await page.click('#hyt-map-zoom-in'); await page.waitForTimeout(250); }
console.log('after 3 zoom-ins:', await page.locator('#hyt-map-zoom-level').textContent(), JSON.stringify(await measure()));
await page.screenshot({ path: OUT + '/m2-map-zoomed-1280-light.png' });

await page.evaluate(() => { localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({ theme: 'dark' })); document.documentElement.setAttribute('data-theme', 'dark'); });
await page.waitForTimeout(500);
await page.screenshot({ path: OUT + '/m4-map-1280-dark.png' });

await page.setViewportSize({ width: 375, height: 812 });
await page.waitForTimeout(1200);
console.log('phone:', await page.locator('#hyt-map-zoom-level').textContent(), JSON.stringify(await measure()));
await page.screenshot({ path: OUT + '/m5-map-375-dark.png' });
await page.evaluate(() => { localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({ theme: 'light' })); document.documentElement.setAttribute('data-theme', 'light'); });
await page.waitForTimeout(400);
await page.screenshot({ path: OUT + '/m6-map-375-light.png' });
await browser.close();
