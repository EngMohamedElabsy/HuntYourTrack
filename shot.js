const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://127.0.0.1:8098/pages/courses.html', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(5000);
  const card = p.locator('.hyt-unified-card').first();
  await card.waitFor({ timeout: 20000 });
  const txt = await card.evaluate(el => el.innerText.replace(/\n+/g,' | ').slice(0,300));
  console.log('CARD TEXT:', txt);
  await card.screenshot({ path: '/tmp/p1/card-header.png' });
  await b.close();
})();
