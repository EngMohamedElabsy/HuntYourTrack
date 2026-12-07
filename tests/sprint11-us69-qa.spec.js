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
        if (!filePath.startsWith(FRONTEND_DIR)) {
            res.writeHead(403);
            return res.end('Forbidden');
        }
        if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
            filePath = path.join(filePath, 'index.html');
        }
        if (!fs.existsSync(filePath)) {
            res.writeHead(404);
            return res.end('Not Found');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const STUDENT_SESSION = {
    id: 'qa-student-1',
    name: 'Nour Hassan',
    email: 'nour.hassan@huntyourtrack.edu',
    role: 'student',
    faculty: 'Computing & AI'
};

(async () => {
    const server = await startStaticServer();
    const { port } = server.address();
    const BASE = `http://127.0.0.1:${port}`;
    const browser = await chromium.launch({ headless: true });

    try {
        // 1. Logged-in state persists across index, courses, internships, profile with zero console/404 errors
        {
            const context = await browser.newContext();
            const page = await context.newPage();
            const errors = [];
            page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
            page.on('response', (res) => {
                const url = res.url();
                if (url.startsWith(BASE) && !url.includes('/api/') && res.status() >= 400) {
                    errors.push(`HTTP ${res.status()}: ${url}`);
                }
            });
            await page.addInitScript((user) => {
                window.localStorage.setItem('hyt_token', 'qa-token-us69');
                window.sessionStorage.setItem('hyt_token', 'qa-token-us69');
                window.localStorage.setItem('hyt_mock_user', JSON.stringify(user));
                window.sessionStorage.setItem('hyt_mock_user', JSON.stringify(user));
                window.localStorage.setItem('hyt_session_user', JSON.stringify(user));
            }, STUDENT_SESSION);

            for (const p of ['/index.html', '/pages/courses.html', '/pages/internships.html', '/pages/profile.html']) {
                await page.goto(`${BASE}${p}`, { waitUntil: 'domcontentloaded' });
                await page.waitForTimeout(350);
                const authSel = p === '/index.html' ? '#nav-auth-actions' : '#subpage-auth-actions';
                const text = await page.locator(authSel).innerText();
                const signOutCount = await page.locator(`${authSel} [aria-label="Sign Out"], ${authSel} .hyt-signout-btn, ${authSel} .signout-item`).count();
                assert(!text.includes('Sign In'), `${p} reverted to Sign In: ${text}`);
                assert(signOutCount > 0, `${p} missing Sign Out control`);
                assert(text.includes('Nour'), `${p} missing user name: ${text}`);
            }
            assert.deepStrictEqual(errors, [], `Console/page errors found: ${errors.join('; ')}`);
            await context.close();
            console.log('PASS 1: Cross-page auth persistence + zero console/404 errors');
        }

        // 2. Unified Topbar inline search dropdown + recent searches + Did you mean typo fix for pythn
        {
            const context = await browser.newContext();
            const page = await context.newPage();
            await page.addInitScript(() => {
                window.localStorage.setItem('hyt_recent_searches_v1', JSON.stringify(['Machine Learning', 'Cybersecurity']));
            });
            await page.goto(`${BASE}/pages/courses.html`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(600);
            assert.strictEqual(await page.locator('#courses-search').count(), 0, 'Cramped #courses-search still exists');
            const input = page.locator('#hyt-topbar-search-input');
            const dropdown = page.locator('#hyt-topbar-search-dropdown');
            await input.focus();
            await dropdown.waitFor({ state: 'visible', timeout: 3000 });
            const recentText = await dropdown.innerText();
            assert(recentText.toLowerCase().includes('recent searches') && recentText.includes('Machine Learning'), `Recent searches missing: ${recentText}`);

            await input.fill('pythn');
            await page.waitForTimeout(200);
            const typoText = await dropdown.innerText();
            assert(typoText.includes('Did you mean:') && typoText.toLowerCase().includes('python'), `Typo suggestion missing: ${typoText}`);

            await page.goto(`${BASE}/pages/internships.html`, { waitUntil: 'domcontentloaded' });
            assert.strictEqual(await page.locator('#opp-search').count(), 0, 'Cramped #opp-search still exists');
            assert.strictEqual(await page.locator('#hyt-topbar-search-input').count(), 1, 'Topbar search missing on internships.html');
            await context.close();
            console.log('PASS 2: Unified Topbar inline search + recent searches + Did you mean (pythn -> python)');
        }

        // 3. profile.html shows only Saved Favorites with zero Explore / Notifications / Profile & Settings clutter
        {
            const context = await browser.newContext();
            const page = await context.newPage();
            await page.goto(`${BASE}/pages/profile.html`, { waitUntil: 'domcontentloaded' });
            const bodyText = await page.locator('body').innerText();
            assert(!bodyText.includes('SCREEN 9'), 'SCREEN 9 badge still present');
            assert(!bodyText.includes('Enrolled Courses'), 'Enrolled Courses tab still present');
            assert(!bodyText.includes('Notifications'), 'Notifications tab still present');
            assert(!bodyText.includes('Profile & Settings'), 'Profile & Settings tab still present');
            assert.strictEqual(await page.locator('a[href="explore.html"]').count(), 0, 'Legacy explore.html link still present');
            await context.close();
            console.log('PASS 3: Clean profile.html Saved Favorites only + zero Explore clutter');
        }

        // 4. Workspaces render official favicon.svg on a clean light container in Light Mode
        {
            const context = await browser.newContext();
            const page = await context.newPage();
            await page.addInitScript((user) => {
                window.localStorage.setItem('hyt_theme', 'light');
                window.localStorage.setItem('hyt_token', 'qa-token-us69');
                window.sessionStorage.setItem('hyt_token', 'qa-token-us69');
                window.localStorage.setItem('hyt_mock_user', JSON.stringify(user));
                window.sessionStorage.setItem('hyt_mock_user', JSON.stringify(user));
            }, STUDENT_SESSION);

            for (const ws of ['/pages/student.html', '/pages/employer.html', '/pages/admin.html']) {
                const role = ws.includes('admin') ? 'admin' : (ws.includes('employer') ? 'employer' : 'student');
                await page.addInitScript((r) => {
                    const u = { id: 'qa-1', name: 'QA User', email: 'qa@huntyourtrack.edu', role: r };
                    window.localStorage.setItem('hyt_mock_user', JSON.stringify(u));
                    window.sessionStorage.setItem('hyt_mock_user', JSON.stringify(u));
                }, role);
                await page.goto(`${BASE}${ws}`, { waitUntil: 'domcontentloaded' });
                await page.waitForTimeout(300);
                const src = await page.locator('#hyt-shared-topbar .brand-mark img').getAttribute('src');
                assert(src && src.includes('assets/favicon.svg'), `${ws} missing favicon.svg img: ${src}`);
                const bg = await page.locator('#hyt-shared-topbar .brand-mark').evaluate((el) => getComputedStyle(el).backgroundImage);
                assert(!bg.includes('rgb(6, 24, 48)'), `${ws} still has dark logo container: ${bg}`);
            }
            await context.close();
            console.log('PASS 4: Official favicon.svg light-mode container across student, employer, admin');
        }

        // 5. Side Dock updates window.location.hash and deep-links cleanly on reload
        {
            const context = await browser.newContext();
            const page = await context.newPage();
            await page.addInitScript((user) => {
                window.localStorage.setItem('hyt_token', 'qa-token-us69');
                window.sessionStorage.setItem('hyt_token', 'qa-token-us69');
                window.localStorage.setItem('hyt_mock_user', JSON.stringify(user));
                window.sessionStorage.setItem('hyt_mock_user', JSON.stringify(user));
            }, STUDENT_SESSION);
            await page.goto(`${BASE}/pages/student.html#settings`, { waitUntil: 'domcontentloaded' });
            await page.waitForTimeout(350);
            assert(await page.locator('.hyt-dock-btn[data-section="settings"]').evaluate(el => el.classList.contains('active')), 'Deep link #settings did not activate dock');
            assert(await page.locator('.hyt-ws-section[data-ws-section="settings"]').evaluate(el => el.classList.contains('active')), 'Deep link #settings did not activate section');
            await page.locator('.hyt-dock-btn[data-section="roadmap"]').click();
            assert(page.url().endsWith('#roadmap'), `Click did not update hash: ${page.url()}`);
            await context.close();
            console.log('PASS 5: Side Dock hash routing & deep-linking');
        }
    } finally {
        await browser.close();
        server.close();
    }
})();
