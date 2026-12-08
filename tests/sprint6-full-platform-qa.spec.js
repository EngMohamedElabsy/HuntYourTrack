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

function createStaticServer() {
    return http.createServer((req, res) => {
        const urlPath = (req.url || '/').split('?')[0];
        let filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
            res.writeHead(404);
            return res.end('Not found');
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
    });
}

async function auditPageHealth(page, label, checkImages = true) {
    const metrics = await page.evaluate((shouldCheckImgs) => {
        const bodyText = document.body ? document.body.innerText : '';
        const hasArabic = /[\u0600-\u06FF]/.test(bodyText);
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;

        let brokenImgs = [];
        if (shouldCheckImgs) {
            brokenImgs = Array.from(document.querySelectorAll('img'))
                .filter(img => {
                    const style = window.getComputedStyle(img);
                    if (style.display === 'none' || style.visibility === 'hidden') return false;
                    const src = img.getAttribute('src') || '';
                    if (!src || src.startsWith('http')) return false; // audit local assets strictly
                    return !img.complete || img.naturalWidth === 0;
                })
                .map(img => img.getAttribute('src'));
        }

        const emptySvgs = Array.from(document.querySelectorAll('svg'))
            .filter(svg => svg.children.length === 0)
            .length;

        return { hasArabic, overflow, brokenImgs, emptySvgs };
    }, checkImages);

    assert.strictEqual(metrics.hasArabic, false, `${label}: Arabic text leaked into DOM`);
    assert.strictEqual(metrics.overflow, false, `${label}: Horizontal overflow detected`);
    assert.strictEqual(metrics.brokenImgs.length, 0, `${label}: Broken local images: ${metrics.brokenImgs.join(', ')}`);
    assert.strictEqual(metrics.emptySvgs, 0, `${label}: Empty/broken SVG elements found`);
}

async function run() {
    const server = createStaticServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch({ headless: true });

    const consoleErrors = [];
    const pageErrors = [];
    const local404s = [];

    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();

        page.on('console', msg => {
            if (msg.type() === 'error') {
                const txt = msg.text();
                if (!txt.includes('localhost:3000')) consoleErrors.push(txt);
            }
        });
        page.on('pageerror', err => pageErrors.push(err.message));
        page.on('response', res => {
            if (res.status() === 404 && res.url().startsWith(baseUrl)) {
                local404s.push(res.url());
            }
        });

        console.log('--- [1/4] Auditing 3D Interactive Unified Cards (Drag-to-Flip & Gold Save Flip) ---');
        await page.goto(`${baseUrl}/pages/courses.html`, { waitUntil: 'networkidle' });
        await page.waitForSelector('.hyt-3d-card');

        // Verify zero cc-logo.webp fallback and zero logo overlays on thumbnails
        assert.strictEqual(await page.locator('img[src*="cc-logo.webp"]').count(), 0, 'cc-logo.webp fallback must be 0');
        assert.strictEqual(await page.locator('.hyt-card-media .hyt-logo-box').count(), 0, 'No logo overlay on thumbnail');

        // Test horizontal mouse drag-to-flip on first card
        const firstCard = page.locator('.hyt-3d-card').first();
        const box = await firstCard.boundingBox();
        assert(box, 'First 3D card must have bounding box');
        await page.mouse.move(box.x + box.width * 0.75, box.y + 40);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.15, box.y + 40, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(250);
        const flippedAfterDrag = await firstCard.evaluate(el => el.classList.contains('is-flipped'));
        assert.strictEqual(flippedAfterDrag, true, 'Horizontal drag must flip 3D card to backface');
        const backVisible = await firstCard.locator('.hyt-back-details-panel').isVisible();
        assert.strictEqual(backVisible, true, 'Backface details panel must be visible when flipped');

        // Flip back via backface button
        await firstCard.locator('.hyt-3d-back .hyt-flip-trigger').click();
        await page.waitForTimeout(250);
        assert.strictEqual(await firstCard.evaluate(el => el.classList.contains('is-flipped')), false, 'Flip-back button must return card to front');

        // Test Gold Save Celebration Flip
        await firstCard.locator('.hyt-3d-front .hyt-fav-toggle').click();
        await page.waitForTimeout(150);
        const isGoldFlipping = await firstCard.evaluate(el =>
            el.classList.contains('is-gold-celebration') && el.classList.contains('is-flipped')
        );
        assert.strictEqual(isGoldFlipping, true, 'Clicking Save must trigger gold 3D flip celebration');
        await page.waitForTimeout(1800);
        const returnedToFront = await firstCard.evaluate(el => !el.classList.contains('is-flipped'));
        assert.strictEqual(returnedToFront, true, 'Card must smoothly flip back to front after gold celebration');
        const isFavActive = await firstCard.locator('.hyt-3d-front .hyt-fav-toggle').evaluate(el => el.classList.contains('active'));
        assert.strictEqual(isFavActive, true, 'Save button must remain highlighted in gold after flip-back');
        console.log('  ✓ 3D Drag-to-Flip, Backface Actions, and Gold Save Celebration verified.');

        console.log('--- [2/4] Auditing All Public & Catalog Pages (Desktop 1440px & Mobile 375px) ---');
        const publicPages = [
            'index.html',
            'pages/courses.html',
            'pages/internships.html',
            'pages/explore.html',
            'pages/details.html?type=course&id=course-web-02',
            'pages/onboarding.html',
            'pages/auth.html',
            'pages/profile.html'
        ];
        for (const p of publicPages) {
            await page.setViewportSize({ width: 1440, height: 900 });
            await page.goto(`${baseUrl}/${p}`, { waitUntil: 'networkidle' });
            await page.waitForTimeout(250);
            await auditPageHealth(page, `Desktop ${p}`);

            await page.setViewportSize({ width: 375, height: 812 });
            await page.waitForTimeout(150);
            await auditPageHealth(page, `Mobile ${p}`);
        }
        console.log(`  ✓ All ${publicPages.length} public/catalog pages passed Desktop & Mobile DOM/Image/Overflow audits.`);

        console.log('--- [3/4] Auditing Student, Employer & Admin Dashboards & Sidebars ---');
        const roleDashboards = [
            { role: 'student', pagePath: 'pages/student.html', tabSelector: '.student-tab-btn, .sidebar-nav-item, [data-tab]' },
            { role: 'employer', pagePath: 'pages/employer.html', tabSelector: '.sidebar-nav-item, .nav-tab-btn, [data-section], button' },
            { role: 'admin', pagePath: 'pages/admin.html', tabSelector: '.admin-tab-btn, .sidebar-nav-item, [data-tab]' }
        ];

        for (const dash of roleDashboards) {
            const userObj = {
                id: `qa-${dash.role}`,
                email: `${dash.role}@huntyourtrack.io`,
                name: `QA ${dash.role}`,
                role: dash.role,
                faculty: 'computers',
                department: 'ai'
            };
            const simToken = `simulated-token-${dash.role}-${Buffer.from(JSON.stringify(userObj)).toString('base64')}`;

            await page.setViewportSize({ width: 1440, height: 900 });
            await page.goto(`${baseUrl}/pages/auth.html`, { waitUntil: 'domcontentloaded' });
            await page.evaluate(({ token, user }) => {
                sessionStorage.setItem('hyt_token', token);
                sessionStorage.setItem('hyt_mock_user', JSON.stringify(user));
                localStorage.setItem('hyt_token', token);
                localStorage.setItem('hyt_mock_user', JSON.stringify(user));
            }, { token: simToken, user: userObj });

            await page.goto(`${baseUrl}/${dash.pagePath}`, { waitUntil: 'networkidle' });
            await page.waitForTimeout(300);
            assert(page.url().includes(dash.pagePath), `Authenticated ${dash.role} must stay on ${dash.pagePath}`);
            await auditPageHealth(page, `Desktop ${dash.pagePath}`);

            const tabCount = await page.locator(dash.tabSelector).count();
            assert(tabCount >= 1, `${dash.pagePath} must render interactive sidebar/tab controls`);

            await page.setViewportSize({ width: 375, height: 812 });
            await page.waitForTimeout(150);
            await auditPageHealth(page, `Mobile ${dash.pagePath}`);
        }
        console.log('  ✓ Student, Employer & Admin dashboards, route guards & sidebars passed Desktop & Mobile audits.');

        console.log('--- [4/4] Verifying Zero Console Errors, Page Errors & Local 404s ---');
        assert.strictEqual(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
        assert.strictEqual(local404s.length, 0, `Local 404 responses: ${local404s.join(' | ')}`);
        assert.strictEqual(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);
        console.log('  ✓ Zero console errors, zero uncaught page errors, zero local 404s.');

        console.log('\n🎉 SPRINT 6 FULL-PLATFORM QA & 3D CARD AUDIT PASSED 100%!');
    } finally {
        await browser.close();
        server.close();
    }
}

run().catch((err) => {
    console.error('❌ Sprint 6 QA failed:', err);
    process.exit(1);
});
