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
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
await page.goto(SITE + '/pages/roadmap.html#map', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#hyt-map-panel', { timeout: 20000 });
await page.waitForTimeout(4500);

const state = async () => page.evaluate(() => {
  const level = document.getElementById('hyt-map-zoom-level');
  const nodes = document.querySelectorAll('#hyt-map .hyt-map-node, #hyt-map [data-node]');
  const world = document.querySelector('#hyt-map .hyt-map-world, #hyt-map > div');
  return {
    level: level ? level.textContent.trim() : null,
    nodeCount: nodes.length,
    worldTransform: world ? getComputedStyle(world).transform : null,
    controls: Array.from(document.querySelectorAll('#hyt-map-panel button, #hyt-map-panel select, #hyt-map-panel input'))
      .map((b) => (b.id || b.className || b.tagName) + ':' + (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 40)),
  };
});

console.log('--- on open:', JSON.stringify(await state()).slice(0, 1400));
await page.screenshot({ path: OUT + '/m1-map-1280-light.png' });

const before = await state();
await page.click('#hyt-map-zoom-in').catch((e) => console.log('zoom-in click failed:', String(e).slice(0, 80)));
await page.waitForTimeout(400);
const afterBtn = await state();
console.log('--- zoom button:', before.level, '->', afterBtn.level);

const box = await page.locator('#hyt-map').boundingBox();
if (box) {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(400);
}
const afterWheel = await state();
console.log('--- wheel zoom:', afterBtn.level, '->', afterWheel.level);
await page.screenshot({ path: OUT + '/m2-map-zoomed-1280-light.png' });

const card = page.locator('#hyt-map .hyt-map-node, #hyt-map [data-node]').first();
const hasCard = await card.count();
console.log('--- cards found:', hasCard);
if (hasCard) {
  const b1 = await card.boundingBox();
  await card.click({ force: true }).catch(() => {});
  await page.waitForTimeout(600);
  const rail = await page.evaluate(() => (document.getElementById('hyt-map-rail') || {}).innerText || '');
  console.log('--- rail after a card press (first 400):', JSON.stringify(rail.slice(0, 400)));
  await page.screenshot({ path: OUT + '/m3-map-card-pressed-1280-light.png' });
  if (b1) {
    await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
    await page.mouse.down();
    await page.mouse.move(b1.x + b1.width / 2 + 90, b1.y + b1.height / 2 + 60, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const b3 = await card.boundingBox();
    console.log('--- drag a card: before', JSON.stringify({ x: Math.round(b1.x), y: Math.round(b1.y) }),
      'after', JSON.stringify(b3 ? { x: Math.round(b3.x), y: Math.round(b3.y) } : null));
  }
}

const legibility = await page.evaluate(() => {
  const host = document.getElementById('hyt-map');
  if (!host) return null;
  const world = host.querySelector('[style*="scale"], .hyt-map-world') || host.firstElementChild;
  let scale = 1;
  if (world) {
    const t = getComputedStyle(world).transform;
    const m = /matrix\(([^)]+)\)/.exec(t || '');
    if (m) scale = parseFloat(m[1].split(',')[0]) || 1;
  }
  let smallest = 99, sample = '';
  host.querySelectorAll('*').forEach((el) => {
    const text = (el.textContent || '').trim();
    if (!text || el.children.length) return;
    const px = parseFloat(getComputedStyle(el).fontSize) || 0;
    const drawn = px * scale;
    if (drawn && drawn < smallest) { smallest = drawn; sample = text.slice(0, 40); }
  });
  return { scale: Math.round(scale * 100) / 100, smallestTextPx: Math.round(smallest * 10) / 10, sample };
});
console.log('--- legibility:', JSON.stringify(legibility));

await page.evaluate(() => { localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({ theme: 'dark' })); document.documentElement.setAttribute('data-theme', 'dark'); });
await page.waitForTimeout(600);
await page.screenshot({ path: OUT + '/m4-map-1280-dark.png' });

await page.setViewportSize({ width: 375, height: 812 });
await page.waitForTimeout(1200);
await page.screenshot({ path: OUT + '/m5-map-375-dark.png' });
await page.evaluate(() => { localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({ theme: 'light' })); document.documentElement.setAttribute('data-theme', 'light'); });
await page.waitForTimeout(500);
await page.screenshot({ path: OUT + '/m6-map-375-light.png' });
console.log('--- page errors:', errs.length ? JSON.stringify(errs.slice(0, 4)) : 'none');
await browser.close();
