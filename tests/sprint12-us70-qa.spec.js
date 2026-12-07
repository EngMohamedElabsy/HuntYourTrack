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
        // 1. Smart Fuzzy Search: cnna -> ccna on search.html returns > 0 results with banner
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            await page.goto(`${BASE}/pages/search.html?q=cnna`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(700);
            const bannerText = await page.locator('#hyt-typo-banner').innerText();
            assert(bannerText.toLowerCase().includes('no exact match') && bannerText.toLowerCase().includes('ccna'), `Typo banner missing ccna: ${bannerText}`);
            const total = Number(await page.locator('#tab-count-all').innerText());
            assert(total > 0, `Expected > 0 results for cnna -> ccna, got ${total}`);
            await ctx.close();
            console.log(`PASS 1: Smart Damerau-Levenshtein search (cnna -> ccna) returned ${total} results`);
        }

        // 2. Obsidian Track Galaxy zoom/expand + details.html multi-domain Python links
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(500);
            await page.evaluate(() => {
                if (window.hytHunter) {
                    window.hytHunter.zoomIn();
                    window.hytHunter.focusTrack('cs-ai');
                }
            });
            await page.waitForTimeout(250);
            const panelText = await page.locator('#hooked-track-panel').innerText();
            assert(panelText.includes('Layer 1:'), `Track Galaxy did not expand sub-track layers: ${panelText}`);

            await page.goto(`${BASE}/pages/details.html?type=course&id=course-ai-02`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(500);
            const crossText = await page.locator('#cross-domain-links').innerText();
            assert(crossText.includes('AI & Deep Learning') && crossText.includes('Full-Stack Web') && crossText.includes('Math & Scientific Graphing'), `Missing cross-domain Python links: ${crossText}`);
            await ctx.close();
            console.log('PASS 2: Obsidian Track Galaxy semantic zoom + cross-domain Python skill links');
        }

        // 3 & 4. Student reports course issue -> Admin sees it in Providers, Reported Courses & Support Messages
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            const stuUser = { id: 'stu-qa', name: 'Nour Student', email: 'nour@huntyourtrack.io', role: 'student' };
            await page.addInitScript((u) => {
                if (!window.localStorage.getItem('hyt_mock_user')) {
                    window.localStorage.setItem('hyt_token', 'qa-token');
                    window.sessionStorage.setItem('hyt_token', 'qa-token');
                    window.localStorage.setItem('hyt_mock_user', JSON.stringify(u));
                    window.sessionStorage.setItem('hyt_mock_user', JSON.stringify(u));
                }
            }, stuUser);

            await page.goto(`${BASE}/pages/details.html?type=course&id=course-ai-02`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(450);
            await page.click('#details-report-btn');
            await page.selectOption('#hyt-report-reason', 'Broken Link');
            await page.fill('#hyt-report-msg', 'Enrollment URL returned 404 in lab.');
            await page.click('#hyt-report-form button[type="submit"]');
            await page.waitForTimeout(300);

            // Switch to Admin session in same context (shares localStorage)
            const admUser = { id: 'adm-qa', name: 'QA Admin', email: 'admin@huntyourtrack.io', role: 'admin' };
            await page.evaluate((u) => {
                window.localStorage.setItem('hyt_mock_user', JSON.stringify(u));
                window.sessionStorage.setItem('hyt_mock_user', JSON.stringify(u));
            }, admUser);

            await page.goto(`${BASE}/pages/admin.html#providers`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(500);
            const provRows = await page.locator('#admin-providers-tbody tr').count();
            assert(provRows > 10, `Expected > 10 providers in Admin Providers table, got ${provRows}`);
            await page.locator('#admin-providers-tbody button:has-text("Pause")').first().click();
            await page.waitForTimeout(150);
            const firstStatus = await page.locator('#admin-providers-tbody tr').first().innerText();
            assert(firstStatus.includes('Paused'), `Provider Pause did not update status: ${firstStatus}`);

            await page.locator('.hyt-dock-btn[data-section="reports"]').click();
            await page.waitForTimeout(200);
            const repText = await page.locator('#admin-reports-list').innerText();
            assert(repText.includes('Broken Link') && repText.includes('404 in lab'), `Reported course missing in Admin Reports: ${repText}`);

            await page.locator('.hyt-dock-btn[data-section="messages"]').click();
            await page.waitForTimeout(200);
            const chatText = await page.locator('#admin-support-chats-list').innerText();
            assert(chatText.includes('Nour Student') && chatText.includes('404 in lab'), `Support chat missing in Admin Messages: ${chatText}`);

            await ctx.close();
            console.log('PASS 3 & 4: Admin Providers Pause/Resume + Course Report -> Admin Reports & Support Chat');
        }
    } finally {
        await browser.close();
        server.close();
    }
})();
