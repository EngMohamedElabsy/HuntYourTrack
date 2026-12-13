/*
 * Measure what pages/details.html actually pulls, the same way on the live site and locally,
 * and prove the fallback: with the shard request aborted the page must still render the course.
 */
const { chromium } = require('playwright');

const ID = process.argv[2] || 'course-eng-civil-01';

async function run(label, url, options = {}) {
    const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const page = await browser.newPage();
    const entries = [];
    let catalogRequested = false;
    let shardRequested = false;
    page.on('response', async (res) => {
        const u = res.url();
        let bytes = 0;
        try {
            const sizes = res.request().sizes ? await res.request().sizes() : null;
            bytes = sizes && sizes.responseBodySize ? sizes.responseBodySize : (await res.body()).length;
        } catch (e) { /* body unavailable */ }
        entries.push({ url: u, bytes });
        if (/courses-catalog\.json/.test(u)) catalogRequested = true;
        if (/course-shards\//.test(u)) shardRequested = true;
    });
    if (options.blockShard) await page.route('**/course-shards/**', (route) => route.abort());
    const logs = [];
    page.on('console', (m) => logs.push(m.type() + ': ' + m.text().slice(0, 160)));
    let navError = null;
    try {
        await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    } catch (e) { navError = e.message; }
    await page.waitForTimeout(4000);
    const body = await page.locator('body').innerText().catch(() => '');
    const heading = await page.locator('h1').first().innerText().catch(() => '');
    await browser.close();
    const total = entries.reduce((n, e) => n + e.bytes, 0);
    const biggest = entries.slice().sort((a, b) => b.bytes - a.bytes).slice(0, 4)
        .map((e) => `${e.url.split('/').pop()} ${(e.bytes / 1024).toFixed(0)} KB`);
    return {
        label,
        url,
        navError,
        requests: entries.length,
        totalKB: Math.round(total / 1024),
        catalogRequested,
        shardRequested,
        biggest,
        heading: (heading || '').trim().slice(0, 70),
        rendersCourse: body.includes('Engineering Mechanics I'),
        bodySample: body.replace(/\s+/g, ' ').slice(0, 160),
        shardUrls: entries.filter((e) => /course-shards\//.test(e.url)).map((e) => e.url.split('/').pop() + ' ' + Math.round(e.bytes / 1024) + 'KB'),
        logs: logs.slice(0, 6),
    };
}

(async () => {
    const results = [];
    if (process.env.LIVE) {
        results.push(await run('live (local app)', `${process.env.HYT_BASE || 'http://127.0.0.1:3000'}/pages/details.html?id=${encodeURIComponent(ID)}`));
    }
    results.push(await run('local static, Pages-shaped (fast path)', `http://127.0.0.1:8081/pages/details.html?id=${encodeURIComponent(ID)}`));
    results.push(await run('local static (shard aborted -> fallback)', `http://127.0.0.1:8081/pages/details.html?id=${encodeURIComponent(ID)}`, { blockShard: true }));
    for (const r of results) {
        console.log('=== ' + r.label);
        console.log(JSON.stringify(r, null, 1));
    }
})();
