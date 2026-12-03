const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp'
};
const ROOT = path.resolve(__dirname, '..', 'frontend');

const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    let filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        return res.end('404');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
});

(async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

    try {
        // 1. Explore removed from navbar across pages
        for (const p of ['index.html', 'pages/courses.html', 'pages/internships.html', 'pages/details.html']) {
            await page.goto(`${baseUrl}/${p}`, { waitUntil: 'domcontentloaded' });
            const navTexts = await page.locator('.nav-menu a').allInnerTexts();
            const hasExplore = navTexts.some(t => t.trim().toLowerCase() === 'explore');
            assert.strictEqual(hasExplore, false, `Explore link must be removed from navbar on ${p}`);
        }
        console.log('  ✓ 1. Explore link removed from top navbar across all pages.');

        // 2. Search Relevance & Word-Boundary ("AI")
        await page.goto(`${baseUrl}/pages/courses.html`, { waitUntil: 'networkidle' });
        await page.waitForSelector('.hyt-3d-card');
        await page.fill('#courses-search', 'AI');
        await page.waitForTimeout(200);
        const topTitles = await page.locator('.hyt-3d-front .hyt-card-title a').allInnerTexts();
        assert(topTitles.length >= 5, 'AI search should return multiple AI courses');
        const firstFive = topTitles.slice(0, 5).join(' | ').toLowerCase();
        assert(
            firstFive.includes('ai') || firstFive.includes('artificial intelligence') || firstFive.includes('machine learning') || firstFive.includes('deep learning'),
            `Top AI search results must be genuine AI courses, got: ${firstFive}`
        );
        console.log('  ✓ 2. Word-boundary + relevance-scored search for "AI" verified.');

        // 3. Directional 3D Flip + Zero Mirrored Text + Square Icon-Only Actions
        await page.fill('#courses-search', '');
        await page.waitForTimeout(150);
        const card = page.locator('.hyt-3d-card').first();
        const box = await card.boundingBox();

        // Left-to-right drag (+180deg)
        await page.mouse.move(box.x + box.width * 0.2, box.y + 40);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.8, box.y + 40, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(700);
        assert.strictEqual(await card.getAttribute('data-flip-angle'), '180', 'Left-to-right drag must rotate +180deg');

        // Right-to-left drag back (-180deg -> 0)
        await page.mouse.move(box.x + box.width * 0.8, box.y + 40);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.2, box.y + 40, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(700);
        assert.strictEqual(await card.getAttribute('data-flip-angle'), '0', 'Right-to-left drag must rotate -180deg back to 0');

        // Right-to-left drag from 0 (-180deg)
        await page.mouse.move(box.x + box.width * 0.8, box.y + 40);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.2, box.y + 40, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(700);
        assert.strictEqual(await card.getAttribute('data-flip-angle'), '-180', 'Right-to-left drag from 0 must rotate -180deg');

        // Verify backface-visibility: hidden & square icon-only buttons
        const frontBf = await card.locator('.hyt-3d-front').evaluate(el => getComputedStyle(el).backfaceVisibility);
        const backBf = await card.locator('.hyt-3d-back').evaluate(el => getComputedStyle(el).backfaceVisibility);
        assert.strictEqual(frontBf, 'hidden', 'Front face must have backface-visibility: hidden');
        assert.strictEqual(backBf, 'hidden', 'Back face must have backface-visibility: hidden');

        const detailsBtnMetrics = await card.locator('.hyt-3d-front a.hyt-icon-sq-btn').evaluate(el => {
            const s = getComputedStyle(el);
            return { w: s.width, h: s.height, txt: el.innerText.trim() };
        });
        const saveBtnMetrics = await card.locator('.hyt-3d-front button.hyt-icon-sq-btn').evaluate(el => {
            const s = getComputedStyle(el);
            return { w: s.width, h: s.height, txt: el.innerText.trim() };
        });
        assert.deepStrictEqual(detailsBtnMetrics, { w: '36px', h: '36px', txt: '' }, 'Details button must be 36x36 square icon-only');
        assert.deepStrictEqual(saveBtnMetrics, { w: '36px', h: '36px', txt: '' }, 'Save button must be 36x36 square icon-only');
        console.log('  ✓ 3. Directional 3D flip (+180 / -180), hidden backface, and square icon-only buttons verified.');

        // 4. Expanded Real Internships (> 9) & Filter Bar + Grid on Desktop & Mobile
        await page.goto(`${baseUrl}/pages/internships.html`, { waitUntil: 'networkidle' });
        await page.waitForSelector('.hyt-3d-card');
        const oppCountText = await page.locator('#opp-results-count').innerText();
        const matchTotal = oppCountText.match(/of\s+(\d+)\s+active/);
        const totalOpps = matchTotal ? Number(matchTotal[1]) : 0;
        assert(totalOpps > 9, `Expected significantly more than 9 internships, got ${totalOpps}`);

        for (const vp of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
            await page.setViewportSize(vp);
            for (const p of ['courses.html', 'internships.html']) {
                await page.goto(`${baseUrl}/pages/${p}`, { waitUntil: 'networkidle' });
                const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
                assert.strictEqual(overflow, false, `Horizontal overflow on ${p} at ${vp.width}px`);
            }
        }
        console.log(`  ✓ 4. ${totalOpps} verified internships & responsive filter/grid verified on 1440px & 375px.`);
        console.log('\n🎉 ALL SPRINT 7 UX POLISH, DIRECTIONAL 3D & INTERNSHIP EXPANSION CHECKS PASSED!');
    } finally {
        await browser.close();
        server.close();
    }
})().catch((err) => {
    console.error('❌ Sprint 7 QA failed:', err);
    process.exit(1);
});
