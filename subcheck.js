const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://127.0.0.1:8233/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(9000);
  const sub = await p.locator('#hyt-map-subtitle').innerText().catch(() => '(missing)');
  const hint = await p.evaluate(() => { const h = document.querySelector('.hyt-galaxy-hint, #hyt-galaxy-hint'); return h ? h.innerText : '(no hint el)'; });
  console.log('SUBTITLE:', sub);
  console.log('CAPTION :', hint);
  const shot = await p.locator('#hunter-radar-section').screenshot({ path: '/tmp/map-sub.png' }).then(() => 'shot ok').catch((e) => 'shot failed: ' + e.message);
  console.log(shot);
  await b.close();
})();
