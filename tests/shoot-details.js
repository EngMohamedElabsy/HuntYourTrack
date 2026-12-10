/*
 * Screenshot the detail page twice: through the shard fast path, and with the shard request
 * aborted so the page takes the full-catalogue fallback. The two must look the same.
 */
const { chromium } = require('playwright');

const ID = process.argv[2] || 'course-eng-civil-01';
const OUT = process.argv[3] || '/downloads';

async function shot(label, url, file, blockShard) {
    const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    if (blockShard) await page.route('**/course-shards/**', (route) => route.abort());
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    await page.waitForFunction(() => /Engineering Mechanics/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const heading = await page.locator('h1').first().innerText().catch(() => '');
    await page.screenshot({ path: file, fullPage: false });
    await browser.close();
    console.log(`${label}: ${file} | heading="${heading.trim()}"`);
}

(async () => {
    await shot('fast path', `http://127.0.0.1:8081/pages/details.html?id=${encodeURIComponent(ID)}`, `${OUT}/details-fastpath.png`, false);
    await shot('fallback (shard aborted)', `http://127.0.0.1:8081/pages/details.html?id=${encodeURIComponent(ID)}`, `${OUT}/details-fallback.png`, true);
})();
