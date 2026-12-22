const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://127.0.0.1:8232/pages/courses.html', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(6000);
  const card = p.locator('.hyt-unified-card').first();
  const anchors = await card.evaluate((el) => Array.from(el.querySelectorAll('a')).map((a) => ({
    cls: a.className, aria: a.getAttribute('aria-label'), title: a.getAttribute('title'), href: a.getAttribute('href'), face: a.closest('[class*=face]') ? a.closest('[class*=face]').className : ''
  })));
  console.log(JSON.stringify(anchors, null, 1));
  await b.close();
})();
