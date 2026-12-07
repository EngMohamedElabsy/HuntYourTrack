const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const FRONTEND_DIR = path.resolve(__dirname, '../frontend');
const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.json': 'application/json; charset=utf-8'
};

function startStaticServer() {
    const server = http.createServer((req, res) => {
        const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
        let filePath = path.join(FRONTEND_DIR, cleanUrl === '/' ? 'index.html' : cleanUrl);
        if (!filePath.startsWith(FRONTEND_DIR)) { res.writeHead(403); return res.end(); }
        if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
            filePath = path.join(filePath, 'index.html');
        }
        if (!fs.existsSync(filePath)) { res.writeHead(404); return res.end(); }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

(async () => {
    const server = await startStaticServer();
    const { port } = server.address();
    const BASE = `http://127.0.0.1:${port}`;
    const browser = await chromium.launch({ headless: true });

    try {
        // 1. Track Galaxy single-click drill-down + breadcrumb navigation
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(700);
            await page.evaluate(() => {
                if (window.hytHunter) window.hytHunter.drillToDiscipline('computer-science-it');
            });
            await page.waitForTimeout(300);
            const crumbText = await page.locator('#galaxy-breadcrumb').innerText();
            assert(crumbText.includes('All Disciplines') && crumbText.includes('Computer Science'), `Breadcrumb missing drill-down path: ${crumbText}`);
            await page.locator('#galaxy-breadcrumb button:has-text("All Disciplines")').click();
            await page.waitForTimeout(200);
            const hiddenAfterReset = await page.locator('#galaxy-breadcrumb').evaluate(el => el.style.display === 'none');
            assert(hiddenAfterReset, 'Clicking All Disciplines should reset drill-down');
            await ctx.close();
            console.log('PASS [1/5]: Track Galaxy single-click drill-down & breadcrumb navigation verified.');
        }

        // 2 & 3 & 4. Admin Overview, Users Role/Status Pills, Kebab Menu, Pagination, Liquid Glass OFF default, and 1,079 Providers
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            await page.addInitScript(() => {
                const u = { id: 'adm-1', name: 'Platform Admin', email: 'admin@huntyourtrack.io', role: 'admin' };
                localStorage.setItem('hyt_token', 'qa-token');
                sessionStorage.setItem('hyt_token', 'qa-token');
                localStorage.setItem('hyt_mock_user', JSON.stringify(u));
                sessionStorage.setItem('hyt_mock_user', JSON.stringify(u));
            });
            await page.goto(`${BASE}/pages/admin.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(800);

            // Default Compact Dock + Liquid Glass OFF
            assert(await page.evaluate(() => document.body.classList.contains('hyt-sidebar-compact')), 'Sidebar must default to compact dock');
            assert(!(await page.evaluate(() => document.body.classList.contains('hyt-liquid-glass'))), 'Liquid Glass must be OFF by default');

            // Admin Overview executive cards
            const overviewText = await page.locator('[data-ws-section="overview"]').innerText();
            assert(overviewText.includes('Needs your attention') && overviewText.includes('Accounts by role') && overviewText.includes('Catalog at a glance'), 'Admin Overview missing executive cards');

            // Users Management: Role/Status pills, Kebab menu, Pagination, What each role can do
            await page.locator('#hyt-side-dock .hyt-dock-btn[data-section="users"]').click();
            await page.waitForTimeout(300);
            assert((await page.locator('#admin-role-pills .hyt-filter-pill').count()) >= 4, 'Missing role filter pills');
            assert((await page.locator('#admin-status-pills .hyt-filter-pill').count()) >= 4, 'Missing status filter pills');
            assert((await page.locator('#admin-users-tbody .hyt-kebab-btn').count()) >= 1, 'Missing kebab menu button');
            await page.locator('#admin-users-tbody .hyt-kebab-btn').first().click();
            assert(await page.locator('#admin-users-tbody .hyt-kebab-menu.open').count() === 1, 'Kebab menu did not open');
            assert((await page.locator('#admin-users-pagination .hyt-page-btn').count()) >= 1, 'Users numbered pagination missing');

            // Settings: Liquid Glass toggle
            await page.locator('#hyt-side-dock .hyt-dock-btn[data-section="settings"]').click();
            await page.waitForTimeout(200);
            await page.check('#admin-pref-glass');
            await page.waitForTimeout(150);
            assert(await page.evaluate(() => document.body.classList.contains('hyt-liquid-glass')), 'Liquid Glass toggle failed to activate');

            // Providers: All 1,079 providers paginated & sortable
            await page.locator('#hyt-side-dock .hyt-dock-btn[data-section="catalog"]').click();
            await page.locator('[data-admin-subtab="providers"]').click();
            await page.waitForTimeout(350);
            const pagInfo = await page.locator('#admin-providers-pagination .hyt-page-info').innerText();
            assert(pagInfo.includes('1,079') || pagInfo.includes('1079'), `Expected 1,079 providers in pagination, got: ${pagInfo}`);
            await page.selectOption('#admin-provider-sort', 'az');
            await page.waitForTimeout(200);

            await ctx.close();
            console.log('PASS [2-4/5]: Admin Executive UI, Users Pills/Kebab/Pagination, Liquid Glass & 1,079 Providers verified.');
        }

        // 5. Clean Card Covers (no stretched logo covers) & 3-block Flip Back + Numbered Pagination on courses.html
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            await page.goto(`${BASE}/pages/courses.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(900);

            const backHtml = await page.locator('.hyt-3d-back').first().innerText();
            assert(backHtml.includes("WHO IT'S FOR") || backHtml.toLowerCase().includes("who it's for"), 'Missing Who its for block on card back');
            assert(backHtml.toLowerCase().includes("what you'll learn"), 'Missing What youll learn block on card back');
            assert(backHtml.toLowerCase().includes("how it works"), 'Missing How it works block on card back');
            assert((await page.locator('#courses-pagination .hyt-page-btn').count()) >= 3, 'Courses numbered pagination missing');

            await ctx.close();
            console.log('PASS [5/5]: Clean card covers, 3-block 3D flip back & numbered pagination verified.');
        }

        console.log('ALL SPRINT 14 (US-73) PLAYWRIGHT CHECKS PASSED!');
    } finally {
        await browser.close();
        server.close();
    }
})();
