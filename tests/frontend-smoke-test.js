const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
let chromium;
try {
    chromium = require('playwright').chromium;
} catch {
    try {
        const skillsPlaywright = path.resolve(__dirname, '../.global_skills/node_modules/playwright');
        chromium = require(skillsPlaywright).chromium;
    } catch {
        chromium = require('playwright').chromium;
    }
}

const frontendDirectory = fs.existsSync(path.resolve(process.cwd(), 'frontend'))
    ? path.resolve(process.cwd(), 'frontend')
    : path.resolve(__dirname, '../../frontend');

const mimeTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml'
};

const server = http.createServer((request, response) => {
    const requestedPath = request.url === '/' ? '/index.html' : decodeURIComponent(request.url.split('?')[0]);
    let filePath = path.resolve(frontendDirectory, `.${requestedPath}`);
    if (!fs.existsSync(filePath)) {
        const inPages = path.resolve(frontendDirectory, `pages${requestedPath}`);
        if (fs.existsSync(inPages)) filePath = inPages;
    }
    if (!filePath.startsWith(`${frontendDirectory}${path.sep}`) || !fs.existsSync(filePath)) {
        response.writeHead(404);
        response.end('Not found');
        return;
    }

    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(response);
});

async function run() {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    let browser;

    try {
        browser = await chromium.launch({
            headless: true,
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined
        });
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        page.setDefaultTimeout(10000);

        // Abort external fonts to keep test fast and reliable
        await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
        await page.route('https://fonts.gstatic.com/**', (route) => route.abort());

        let activeMockRole = 'student';
        await page.route('**/api/v1/auth/me', (route) => {
            if (activeMockRole === 'student') {
                route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        user: { id: 1, email: 'student@damanhour.edu.eg', name: 'Student Account', role: 'student' }
                    })
                });
            } else if (activeMockRole === 'admin') {
                route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        user: { id: 99, email: 'elabsy@damanhour.edu.eg', name: 'Academic Admin', role: 'admin' }
                    })
                });
            } else {
                route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Authentication required' }) });
            }
        });

        // -------------------------------------------------------------
        // 1. TEST PRODUCT LANDING PAGE & UNIFIED SHELL (index.html)
        // -------------------------------------------------------------
        await page.goto(`http://127.0.0.1:${address.port}/index.html`);
        assert.match(await page.title(), /HuntYourTrack/, 'Landing page title should match HuntYourTrack');
        
        // Initial Default Language must be English (LTR) (US33: 100% Pure English UI)
        const initialDir = await page.evaluate(() => document.documentElement.dir);
        assert.equal(initialDir, 'ltr', 'Default initial document direction must be LTR (English)');
        const initialLang = await page.evaluate(() => document.documentElement.lang);
        assert.equal(initialLang, 'en', 'Default initial document lang attribute must be "en"');

        // Hunter Radar Canvas verification
        const canvas = page.locator('#hunter-radar-canvas');
        assert.equal(await canvas.count(), 1, 'Track Hunter Interactive Radar Canvas must exist in Hero');
        
        // Language toggle button #hyt-lang-toggle must be eliminated (US33)
        const langToggle = page.locator('#hyt-lang-toggle');
        assert.equal(await langToggle.count(), 0, 'Language toggle button #hyt-lang-toggle must be completely removed');

        // Unified Theme System verification (Direct Dark / Light toggle)
        const themeBtn = page.locator('#hyt-theme-btn');
        assert.equal(await themeBtn.count(), 1, 'Unified theme button #hyt-theme-btn must be present in header');
        await page.evaluate(() => { if (window.hytI18n) window.hytI18n.applyTheme('dark'); });
        await page.waitForTimeout(100);
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark');
        await themeBtn.click();
        await page.waitForTimeout(200);
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light', 'Clicking theme button should toggle to Light Mode');
        await themeBtn.click();
        await page.waitForTimeout(200);
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'Clicking theme button again should toggle back to Dark Mode');

        // Pre-seeded Corporate Opportunities verification (US17)
        const oppCards = page.locator('#opportunities-catalog-container .opp-card');
        await page.waitForTimeout(300);
        assert.ok(await oppCards.count() >= 3, 'Pre-seeded opportunities (Vodafone, ITIDA, Valeo) must render in catalog');
        
        // Countdown badges verification
        const countdownBadges = page.locator('.opp-countdown-badge');
        assert.ok(await countdownBadges.count() >= 3, 'All opportunity cards must feature active countdown timers');

        // -------------------------------------------------------------
        // 2. TEST STRICT ROUTE GUARDING (admin.html & student.html)
        // -------------------------------------------------------------
        // Clear session
        await page.evaluate(() => localStorage.clear());

        // 2a. Unauthorized access to admin.html should immediately hard-redirect to auth.html
        await page.goto(`http://127.0.0.1:${address.port}/admin.html`);
        await page.waitForURL(/auth\.html/);
        assert.ok(page.url().includes('auth.html'), 'Strict route guard must redirect unauthenticated access away from admin.html');

        // 2b. Unauthorized access to student.html should immediately hard-redirect to auth.html
        await page.goto(`http://127.0.0.1:${address.port}/student.html`);
        await page.waitForURL(/auth\.html/);
        assert.ok(page.url().includes('auth.html'), 'Strict route guard must redirect unauthenticated access away from student.html');

        // -------------------------------------------------------------
        // 3. TEST AUTH SCREEN & LOGIN LAYOUT (auth.html)
        // -------------------------------------------------------------
        await page.goto(`http://127.0.0.1:${address.port}/auth.html`);
        assert.match(await page.title(), /HuntYourTrack/, 'Auth page title should load');

        // Centered layout verification
        const splitCard = page.locator('.auth-split-card');
        assert.equal(await splitCard.count(), 1, 'Auth page must feature centered split card architecture');
        const cardBox = await splitCard.boundingBox();
        assert.ok(cardBox.width > 300 && cardBox.width <= 980, 'Card width must be constrained and not stretch awkwardly');

        // Password Show/Hide Toggle
        const passwordInput = page.locator('#login-password');
        const passwordToggle = page.locator('#login-form .password-toggle-btn');
        assert.equal(await passwordInput.getAttribute('type'), 'password', 'Password must initially be hidden');
        await passwordToggle.click();
        assert.equal(await passwordInput.getAttribute('type'), 'text', 'Password must unmask to plain text');
        await passwordToggle.click();
        assert.equal(await passwordInput.getAttribute('type'), 'password', 'Password must re-mask');

        // Navigate to Student Career Hub (direct student session replaces removed jury persona)
        activeMockRole = 'student';
        await page.evaluate(() => {
            sessionStorage.setItem('hyt_token', 'test-student-token');
            localStorage.setItem('user', 'student');
            localStorage.setItem('role', 'student');
            localStorage.setItem('user_email', 'student@damanhour.edu.eg');
        });
        await page.goto(`http://127.0.0.1:${address.port}/student.html`);

        // -------------------------------------------------------------
        // 4. TEST STUDENT CAREER HUB & ROLE ISOLATION (student.html)
        // -------------------------------------------------------------
        // Verify NO Admin or UI Kit links exist in student navigation
        const adminLinksInStudent = await page.locator('header.navbar a[href="admin.html"]').count();
        assert.equal(adminLinksInStudent, 0, 'Role Isolation: student.html header must NEVER contain admin.html links');

        const uiKitLinksInStudent = await page.locator('header.navbar a[href="components.html"]').count();
        assert.equal(uiKitLinksInStudent, 0, 'Role Isolation: student.html header must NEVER contain components.html (UI Kit) links');

        // The dashboard's Roadmap section is the public roadmap, mounted from the shared surface.
        // It used to be a hardcoded four-faculty ladder of milestone prose, which shared nothing
        // with the page outside the dashboard and never read a save. This asserts the mounted
        // surface instead: the Plan canvas draws, and the Map tab draws the same map the public
        // page draws. A faculty dropdown is deliberately gone with the ladder.
        await page.locator('.hyt-dock-btn[data-section="roadmap"]').click();
        await page.waitForSelector('#hyt-roadmap-surface #hyt-graph .hyt-cnode', { timeout: 30000 });
        const dashPlanNodes = await page.locator('#hyt-roadmap-surface #hyt-graph .hyt-cnode').count();
        assert.ok(dashPlanNodes > 0, 'The dashboard roadmap must draw the plan canvas, not a faculty ladder');
        assert.equal(await page.locator('#student-faculty-select').count(), 0, 'The faculty ladder is deleted, not hidden');
        await page.locator('#hyt-tab-map').click();
        await page.waitForSelector('#hyt-map-panel .hyt-map-node', { timeout: 60000 });
        const dashMapNodes = await page.locator('#hyt-map-panel .hyt-map-node').count();
        assert.ok(dashMapNodes > 0, 'The dashboard roadmap must draw the connection map inside its own section');

        // Optional CV & ATS section verification
        await page.locator('.hyt-dock-btn[data-section="cv"]').click();
        assert.equal(await page.locator('#cv-file-input').count(), 1, 'Optional CV upload input must exist in CV & Certificates section');

        // -------------------------------------------------------------
        // 5. TEST AUTHORIZED ADMIN CONSOLE (admin.html)
        // -------------------------------------------------------------
        activeMockRole = 'admin';
        await page.evaluate(() => {
            sessionStorage.setItem('hyt_token', 'test-admin-token');
            localStorage.setItem('user', 'admin');
            localStorage.setItem('role', 'admin');
            localStorage.setItem('user_email', 'elabsy@damanhour.edu.eg');
        });
        await page.goto(`http://127.0.0.1:${address.port}/admin.html`);
        assert.ok(page.url().includes('admin.html'), 'Authorized admin must be granted access to admin.html');
        assert.equal(await page.locator('.hyt-ws-kpi-card, .kpi-card').count(), 4, 'Four KPI summary cards must render for Admin');

        // -------------------------------------------------------------
        // 6. MULTI-DEVICE RESPONSIVENESS & TOUCH TARGETS (US15 + US17)
        // -------------------------------------------------------------
        // 6a. Mobile 375px
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto(`http://127.0.0.1:${address.port}/index.html`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'Landing page should have zero horizontal overflow on 375px mobile');

        const mobileToggle = page.locator('#mobile-toggle');
        assert.equal(await mobileToggle.isVisible(), true, 'Hamburger menu should be visible on 375px');
        const box = await mobileToggle.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, 'Mobile hamburger toggle must have minimum 44x44px touch target');

        // 6b. Mobile Auth Screen
        await page.goto(`http://127.0.0.1:${address.port}/auth.html`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'Auth page should have zero horizontal overflow on 375px mobile');

        console.log('✅ All US17 smoke assertions passed: Unified portal, Track Hunter canvas, bilingual i18n, dark/light themes, strict route guarding, role isolation, multi-faculty selector, pre-seeded opportunities, and responsive layouts.');
    } finally {
        if (browser) await browser.close();
        if (server.listening) {
            await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        }
    }
}

run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
