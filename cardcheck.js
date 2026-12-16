const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const out = {};
  for (const [name, url] of [['courses','http://127.0.0.1:8231/pages/courses.html'],['internships','http://127.0.0.1:8231/pages/internships.html']]) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e && e.message || e).slice(0, 160)));
    p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 160)); });
    await p.goto(url, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(6000);
    const cards = await p.locator('.hyt-unified-card').count();
    const titles = await p.locator('.hyt-unified-card .hyt-card-title').count();
    out[name] = { cards, titles, errors: errors.slice(0, 5) };
    if (name === 'courses') await p.locator('.hyt-unified-card').first().screenshot({ path: '/tmp/card-merged.png' }).catch(() => {});
    await p.close();
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
