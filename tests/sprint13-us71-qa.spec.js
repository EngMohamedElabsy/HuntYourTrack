/*
 * Historical: the Playwright config picks up .spec.ts files only, so this .spec.js file is not run by
 * `npx playwright test`. It is kept as the record of the Sprint 13 QA run, not as a suite that runs.
 */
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
        // 1. Track Galaxy on index.html: clean counters, no Layer prefix, official favicon.svg
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(700);
            const counterText = await page.locator('#hunter-tracks-counter').innerText();
            assert(counterText.includes('12 Master Disciplines') && counterText.includes('2,536 Tracks'), `Unexpected galaxy counter: ${counterText}`);
            await page.evaluate(() => {
                if (window.hytHunter) {
                    window.hytHunter.zoomIn();
                    window.hytHunter.zoomIn();
                    window.hytHunter.focusTrack('cs-ai');
                }
            });
            await page.waitForTimeout(300);
            const inspectorText = await page.locator('#hooked-track-panel').innerText();
            assert(!/Layer\s+\d+:/i.test(inspectorText), `Inspector should not contain Layer N: prefix: ${inspectorText}`);

            const logoSrc = await page.locator('link[rel="icon"]').first().getAttribute('href');
            assert(logoSrc && logoSrc.includes('favicon.svg'), 'Official favicon.svg logo missing on index.html');
            await ctx.close();
            console.log('PASS [1/4]: Track Galaxy counters, zero Layer labels, zoom & favicon.svg verified.');
        }

        // 2. Admin Executive Overview, Unified Catalog & Providers + K8s Health, and Sidebar Prefs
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

            // Official favicon.svg preserved
            const dockLogo = await page.locator('img[src*="favicon.svg"]').first().getAttribute('src');
            assert(dockLogo && dockLogo.includes('favicon.svg'), 'Admin workspace must preserve official favicon.svg');

            // Overview Needs your attention + Recent admin activity (no megaphone card)
            const overviewText = await page.locator('[data-ws-section="overview"]').innerText();
            assert(overviewText.includes('Needs your attention') && overviewText.toLowerCase().includes('recent admin activity'), 'Admin Overview missing Needs your attention or Recent admin activity');
            assert(!overviewText.includes('Keep up the great work'), 'AI-slop megaphone card must not exist');

            // Unified Catalog & Providers (no separate providers dock item)
            assert.strictEqual(await page.locator('#hyt-side-dock .hyt-dock-btn[data-section="providers"]').count(), 0, 'Separate providers dock button must be merged');
            await page.locator('#hyt-side-dock .hyt-dock-btn[data-section="catalog"]').click();
            await page.waitForTimeout(300);
            await page.locator('[data-admin-subtab="providers"]').click();
            await page.waitForTimeout(300);
            const provRows = await page.locator('#admin-providers-tbody tr').count();
            assert(provRows > 0, 'Providers Registry sub-tab should render providers');

            await page.locator('[data-admin-subtab="health"]').click();
            await page.waitForTimeout(300);
            await page.locator('#admin-run-sync-btn').click();
            await page.waitForTimeout(400);
            const syncMsg = await page.locator('#admin-sync-status').innerText();
            assert(syncMsg.toLowerCase().includes('sync'), `Sync status did not update: ${syncMsg}`);

            // Sidebar Mode starts compact and toggles to expanded
            assert(await page.evaluate(() => document.body.classList.contains('hyt-sidebar-compact')), 'Sidebar should default to compact');
            await page.locator('#hyt-side-dock .hyt-dock-btn[data-section="settings"]').click();
            await page.selectOption('#admin-pref-sidebar', 'expanded');
            await page.waitForTimeout(200);
            assert(await page.evaluate(() => document.body.classList.contains('hyt-sidebar-expanded')), 'Sidebar should switch to expanded mode');

            await ctx.close();
            console.log('PASS [2/4]: Admin Executive Overview, Unified Catalog+Providers+K8s Health, and Sidebar modes verified.');
        }

        // 3. Follow System & Topbar Notifications Bell (courses.html -> student.html)
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            await page.addInitScript(() => {
                const u = { id: 'stu-1', name: 'Demo Student', email: 'student@huntyourtrack.io', role: 'student', faculty: 'computers' };
                localStorage.setItem('hyt_token', 'qa-token');
                sessionStorage.setItem('hyt_token', 'qa-token');
                localStorage.setItem('hyt_mock_user', JSON.stringify(u));
                sessionStorage.setItem('hyt_mock_user', JSON.stringify(u));
            });
            await page.goto(`${BASE}/pages/courses.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(900);

            const firstFollow = page.locator('.hyt-follow-btn').first();
            assert((await firstFollow.count()) > 0, 'Follow button missing on courses.html cards');
            await firstFollow.click();
            await page.waitForTimeout(300);
            const btnText = (await firstFollow.innerText()).trim();
            assert(btnText.includes('Following'), `Follow button should toggle to Following, got: ${btnText}`);

            // Navigate to student.html and check Notifications Bell & Followed Updates widget
            await page.goto(`${BASE}/pages/student.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(700);
            const badgeText = await page.locator('.hyt-notif-badge').first().innerText();
            assert(Number(badgeText) >= 1, `Expected unread notification badge >= 1, got: ${badgeText}`);

            await page.locator('#hyt-ws-notif-btn').click();
            await page.waitForTimeout(200);
            const ddOpen = await page.locator('.hyt-notif-dropdown').first().evaluate(el => !el.hidden);
            assert(ddOpen, 'Workspace notification dropdown should open on bell click');

            const followedText = await page.locator('#student-followed-updates-list').innerText();
            assert(followedText.includes('Following'), `Student Overview should show followed provider, got: ${followedText}`);
            assert.strictEqual(await page.locator('#hyt-side-dock .hyt-dock-btn').count(), 6, 'Student dock button count must remain 6');

            await ctx.close();
            console.log('PASS [3/4]: Follow System, Topbar Notifications Bell & Student Followed Updates verified.');
        }

        // 4. Employer Executive Overview & Followers KPI + Settings Sidebar Prefs
        {
            const ctx = await browser.newContext();
            const page = await ctx.newPage();
            await page.addInitScript(() => {
                const u = { id: 'emp-1', name: 'Demo Partner', email: 'partner@huntyourtrack.io', role: 'employer' };
                localStorage.setItem('hyt_token', 'qa-token');
                sessionStorage.setItem('hyt_token', 'qa-token');
                localStorage.setItem('hyt_mock_user', JSON.stringify(u));
                sessionStorage.setItem('hyt_mock_user', JSON.stringify(u));
            });
            await page.goto(`${BASE}/pages/employer.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(700);

            const empOverview = (await page.locator('[data-ws-section="overview"]').innerText()).toLowerCase();
            /* The strip used to carry a High-Match and a Followers cell that printed a sentence instead
               of a figure. Both are gone; it counts live postings, total applicants, applicants to
               review and postings in review. On this no-account path the applicant read cannot
               answer, so the third cell hides itself - the four labels are still in the DOM, and
               every cell that is on screen carries a figure or a note, never nothing. */
            const strip = await page.evaluate(() => {
                const grid = document.querySelector('[data-ws-section="overview"] .hyt-kpi-grid');
                if (!grid) return null;
                const cards = Array.from(grid.querySelectorAll('.hyt-kpi-card'));
                const read = (el) => (el ? el.textContent.trim() : '');
                return cards.map((card) => {
                    const valueEl = card.querySelector('.hyt-kpi-value');
                    return {
                        label: read(card.querySelector('.hyt-kpi-label')).toLowerCase(),
                        visible: getComputedStyle(card).display !== 'none',
                        value: valueEl && !valueEl.hidden ? read(valueEl) : '',
                        note: read(card.querySelector('.hyt-kpi-note')),
                    };
                });
            });
            assert(strip && strip.length === 4, 'Employer Overview strip does not have four cells');
            for (const label of ['live postings', 'total applicants', 'applicants to review', 'postings in review']) {
                assert(strip.some((c) => c.label === label), `Employer Overview strip is missing its "${label}" cell`);
            }
            for (const cell of strip.filter((c) => c.visible)) {
                assert(/^\d+$/.test(cell.value) || cell.note.length > 0, `Employer Overview strip shows "${cell.label}" with neither a figure nor a note`);
            }
            assert(!empOverview.includes('follower') && !empOverview.includes('high-match'), 'Employer Overview still explains a metric the strip does not show');
            assert(empOverview.includes('pending applicant reviews') && empOverview.includes('recent employer activity'), 'Employer Overview missing executive widgets');
            await page.locator('#hyt-side-dock .hyt-dock-btn[data-section="settings"]').click();
            assert((await page.locator('#emp-pref-sidebar').count()) === 1, 'Employer Settings missing sidebar preference control');

            await ctx.close();
            console.log('PASS [4/4]: Employer Executive Overview, four-figure KPI strip & Settings verified.');
        }

        console.log('ALL SPRINT 13 (US-72) PLAYWRIGHT CHECKS PASSED!');
    } finally {
        await browser.close();
        server.close();
    }
})();
