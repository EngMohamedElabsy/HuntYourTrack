const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://127.0.0.1:8234/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(9000);
  const one = await p.locator('p[data-i18n="hunterSub"]').innerText().catch(() => '(missing)');
  const two = await p.locator('#hyt-map-figures').innerText().catch(() => '(missing)');
  console.log('SENTENCE 1:', one);
  console.log('SENTENCE 2:', two);
  await p.locator('#hunter-radar-section').screenshot({ path: '/tmp/map-sub2.png' }).catch(() => {});
  await b.close();
})();
