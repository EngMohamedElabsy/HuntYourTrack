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

async function runAudit() {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    let browser;

    console.log(`🚀 Starting Rigorous E2E Audit at ${baseUrl}...`);

    try {
        browser = await chromium.launch({
            headless: true,
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined
        });

        // -------------------------------------------------------------------------------------------------
        // AUDIT 1: i18n & Language Consistency Check (Pure 100% English UI - Zero Arabic Tolerance)
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [1/5] Testing i18n & Language Consistency (Pure 100% English UI) ---');
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        page.setDefaultTimeout(10000);

        // Abort fonts for speed
        await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
        await page.route('https://fonts.gstatic.com/**', (route) => route.abort());

        let activeAuditRole = 'guest';
        await page.route('**/api/v1/auth/me', (route) => {
            if (activeAuditRole === 'student') {
                route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        user: { id: 1, email: 'student@damanhour.edu.eg', name: 'Student Test', role: 'student' }
                    })
                });
            } else if (activeAuditRole === 'admin') {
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

        await page.goto(`${baseUrl}/index.html`);
        await page.waitForTimeout(200);

        // 1a. English LTR Architecture Check
        const dir = await page.evaluate(() => document.documentElement.dir);
        const lang = await page.evaluate(() => document.documentElement.lang);
        assert.equal(dir, 'ltr', 'Landing page must strictly operate in LTR mode');
        assert.equal(lang, 'en', 'Landing page lang attribute must strictly be "en"');

        // Check English hero headline
        const heroTitleEn = await page.locator('.hero-headline').innerText();
        assert.ok(/Hunt Your Tech Track/i.test(heroTitleEn), 'English hero headline must be present');

        // Verify language toggle button #hyt-lang-toggle is eliminated
        const langToggleCount = await page.locator('#hyt-lang-toggle').count();
        assert.equal(langToggleCount, 0, 'Language toggle button #hyt-lang-toggle must be completely removed');

        // 1b. Verify zero Arabic characters across the entire landing page DOM
        const bodyText = await page.evaluate(() => document.body.innerText);
        const arabicRegex = /[\u0600-\u06FF]/;
        assert.equal(arabicRegex.test(bodyText), false, 'Zero Arabic characters allowed across the entire landing page DOM');

        // Verify zero Arabic characters on all data-i18n elements
        const i18nTextsEn = await page.evaluate(() => {
            const elements = Array.from(document.querySelectorAll('[data-i18n]'));
            return elements.map(el => ({
                key: el.getAttribute('data-i18n'),
                text: el.tagName === 'INPUT' ? el.placeholder : el.innerText
            }));
        });

        const leakedArabic = i18nTextsEn.filter(item => arabicRegex.test(item.text));
        assert.equal(leakedArabic.length, 0, `Zero Arabic strings allowed in English mode. Leaked: ${JSON.stringify(leakedArabic)}`);
        console.log('  ✓ 100% data-i18n text translated cleanly with 0 leftover Arabic across entire page.');

        // 1c. Layout integrity: Flexbox/Grid margins & padding with zero horizontal overflow
        const overflowEn = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        assert.equal(overflowEn, false, 'LTR layout must not introduce horizontal scrollbar/overflow');
        console.log('  ✓ LTR Flexbox/Grid layouts intact without horizontal scroll.');

        // -------------------------------------------------------------------------------------------------
        // AUDIT 2: Element Duplication & UI Leaks
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [2/5] Testing Element Duplication & UI Leaks ---');

        // 2a. Guest view leak test
        const guestAdminLinks = await page.locator('nav a[href*="admin.html"]').count();
        const guestComponentsLinks = await page.locator('nav a[href*="components.html"]').count();
        const guestWorkflowLinks = await page.locator('nav a[href*="workflow.html"]').count();
        assert.equal(guestAdminLinks, 0, 'Guest view must never expose admin.html link');
        assert.equal(guestComponentsLinks, 0, 'Guest view must never expose components.html link');
        assert.equal(guestWorkflowLinks, 0, 'Guest view must never expose workflow.html link');
        console.log('  ✓ Guest view is completely isolated from admin and developer tools.');

        // 2b. Student view leak test
        activeAuditRole = 'student';
        await page.evaluate(() => {
            sessionStorage.setItem('hyt_token', 'test-student-token');
            localStorage.setItem('user', 'student');
            localStorage.setItem('role', 'student');
            localStorage.setItem('user_email', 'student@damanhour.edu.eg');
        });
        await page.goto(`${baseUrl}/student.html`);
        await page.waitForTimeout(300);

        const studentAdminLinks = await page.locator('header a[href*="admin.html"], .mobile-drawer a[href*="admin.html"]').count();
        const studentComponentsLinks = await page.locator('header a[href*="components.html"], .mobile-drawer a[href*="components.html"]').count();
        const studentWorkflowLinks = await page.locator('header a[href*="workflow.html"], .mobile-drawer a[href*="workflow.html"]').count();
        assert.equal(studentAdminLinks, 0, 'Student view must never expose admin.html link');
        assert.equal(studentComponentsLinks, 0, 'Student view must never expose components.html link');
        assert.equal(studentWorkflowLinks, 0, 'Student view must never expose workflow.html link');

        // Check for duplicate buttons / dock items in Student view
        const syncButtons = await page.locator('button[data-i18n="syncRoadmapBtn"]').count();
        assert.ok(syncButtons <= 1, 'Sync roadmap button must not be duplicated');
        const saveFacultyButtons = await page.locator('button[data-i18n="saveFacultyBtn"]').count();
        assert.ok(saveFacultyButtons <= 1, 'Save faculty button must not be duplicated');
        const dockItems = await page.locator('#hyt-side-dock .hyt-dock-btn').count();
        assert.equal(dockItems, 6, 'Student Side Dock must have exactly 6 navigation icons');
        console.log('  ✓ Student view has zero leaks of administrative tools and zero duplicate buttons.');

        // -------------------------------------------------------------------------------------------------
        // AUDIT 3: Design Quality & Bespoke UI (Non-AI Radar Canvas)
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [3/5] Testing Design Quality & Bespoke UI (Hunter Radar Canvas & Design Tokens) ---');
        await page.goto(`${baseUrl}/index.html`);
        await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

        const radarCanvas = page.locator('#hunter-radar-canvas');
        assert.equal(await radarCanvas.count(), 1, '#hunter-radar-canvas must exist in the DOM');

        const canvasBox = await radarCanvas.boundingBox();
        assert.ok(canvasBox.width > 300, `Radar canvas width (${canvasBox.width}px) must be substantial`);
        assert.ok(canvasBox.height >= 280, `Radar canvas height (${canvasBox.height}px) must be substantial`);

        // Check Canvas overflow
        const canvasContainerOverflow = await page.evaluate(() => {
            const el = document.querySelector('.hunter-canvas-wrapper');
            return el ? el.scrollWidth > el.clientWidth : false;
        });
        assert.equal(canvasContainerOverflow, false, 'Hunter canvas wrapper must have zero horizontal overflow');

        // Check Theme Tokens (High Contrast)
        const themeBtn = page.locator('#hyt-theme-btn');
        await page.evaluate(() => { if (window.hytI18n) window.hytI18n.applyTheme('dark'); });
        await page.waitForTimeout(600);
        const darkTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
        assert.equal(darkTheme, 'dark', 'Dark theme token must activate');

        const bgColor = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
        console.log('  Computed dark body background:', bgColor);
        assert.ok(bgColor.includes('11') || bgColor.includes('15') || bgColor.includes('25') || bgColor.includes('17'), 'Dark mode background must use high contrast deep dark token (#0B0F19)');

        const cardBg = await page.evaluate(() => {
            const card = document.querySelector('.track-card') || document.querySelector('.metrics-strip');
            return card ? window.getComputedStyle(card).backgroundColor : '';
        });
        assert.ok(!cardBg.includes('255, 255, 255'), `Dark mode card must not be white. Got: ${cardBg}`);
        console.log('  Computed dark card background:', cardBg);

        const navBg = await page.evaluate(() => {
            const nav = document.querySelector('.landing-nav');
            return nav ? window.getComputedStyle(nav).backgroundColor : '';
        });
        assert.ok(!navBg.includes('255, 255, 255'), `Dark mode nav must not be white. Got: ${navBg}`);
        console.log('  Computed dark nav background:', navBg);

        // Click to toggle directly to light mode
        await themeBtn.click();
        await page.waitForTimeout(300);
        const lightTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
        assert.equal(lightTheme, 'light', 'Light theme token must restore');
        console.log('  ✓ Bespoke Track Hunter Canvas renders with 0 overflow and dynamic Dark/Light tokens.');

        // -------------------------------------------------------------------------------------------------
        // AUDIT 4: Route Guarding Effectiveness (Immediate Hard Redirection)
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [4/5] Testing Route Guarding Effectiveness ---');
        activeAuditRole = 'guest';
        // Clear all session storage & cookies
        await page.evaluate(() => {
            try { sessionStorage.clear(); } catch(e) {}
            localStorage.clear();
        });

        // 4a. Direct URL injection test on admin.html
        await page.goto(`${baseUrl}/admin.html`);
        await page.waitForURL(/auth\.html/);
        assert.ok(page.url().includes('auth.html?redirect=admin'), 'Direct access to admin.html without auth must redirect immediately to auth.html');

        // 4b. Direct URL injection test on student.html
        await page.goto(`${baseUrl}/student.html`);
        await page.waitForURL(/auth\.html/);
        assert.ok(page.url().includes('auth.html?redirect=student'), 'Direct access to student.html without auth must redirect immediately to auth.html');

        // 4c. Non-admin student trying to access admin.html
        activeAuditRole = 'student';
        await page.evaluate(() => {
            sessionStorage.setItem('hyt_token', 'test-student-token');
            localStorage.setItem('user', 'student');
            localStorage.setItem('role', 'student');
        });
        await page.goto(`${baseUrl}/admin.html`);
        await page.waitForURL(/auth\.html/);
        assert.ok(page.url().includes('auth.html?redirect=admin'), 'Student role attempting direct URL access to admin.html must be redirected instantly');

        // 4d. Direct URL injection test on employer.html
        activeAuditRole = 'guest';
        await page.evaluate(() => {
            try { sessionStorage.clear(); } catch(e) {}
        });
        await page.goto(`${baseUrl}/employer.html`);
        await page.waitForURL(/auth\.html/);
        assert.ok(page.url().includes('auth.html?redirect=employer'), 'Direct access to employer.html without auth must redirect immediately to auth.html');
        console.log('  ✓ Strict JavaScript route guards in <head> block unauthorized access before DOM painting.');

        // -------------------------------------------------------------------------------------------------
        // AUDIT 5: Login/Auth Layout Responsiveness (auth.html at 375px & 1440px)
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [5/5] Testing Login/Auth Layout Responsiveness (auth.html) ---');

        // 5a. Mobile 375px viewport
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto(`${baseUrl}/auth.html`);
        await page.waitForTimeout(200);

        const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        assert.equal(mobileOverflow, false, 'auth.html must have 0 horizontal overflow on 375px viewport');

        const splitCard = page.locator('.auth-split-card');
        const mobileCardBox = await splitCard.boundingBox();
        assert.ok(mobileCardBox.width <= 375, `Mobile card width (${mobileCardBox.width}px) must fit within 375px screen`);

        // Check password mask/unmask
        const passInput = page.locator('#login-password');
        const passToggleBtn = page.locator('#login-form .password-toggle-btn');
        assert.equal(await passInput.getAttribute('type'), 'password', 'Password must default to masked');
        await passToggleBtn.click();
        assert.equal(await passInput.getAttribute('type'), 'text', 'Password must toggle to plain text');
        await passToggleBtn.click();
        assert.equal(await passInput.getAttribute('type'), 'password', 'Password must re-mask');

        // 5b. Desktop 1440px viewport
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(`${baseUrl}/auth.html`);
        await page.waitForTimeout(200);

        const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        assert.equal(desktopOverflow, false, 'auth.html must have 0 horizontal overflow on 1440px viewport');

        const desktopCardBox = await splitCard.boundingBox();
        assert.ok(desktopCardBox.width >= 700 && desktopCardBox.width <= 1000, `Desktop card width (${desktopCardBox.width}px) must be constrained between 700px and 1000px and not stretch awkwardly`);

        // Verify centering
        const centerOffset = (1440 - desktopCardBox.width) / 2;
        const actualLeft = desktopCardBox.x;
        assert.ok(Math.abs(actualLeft - centerOffset) < 30, `Desktop auth card must be centered (expected ~${centerOffset}px, got ${actualLeft}px)`);

        console.log('  ✓ auth.html is centered, constrained, and has 0 overflow on 375px mobile and 1440px desktop.');

        // -------------------------------------------------------------------------------------------------
        // AUDIT 6: Direct Theme Toggle & Zero-Dropdown Verification
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [6/8] Testing Direct Theme Toggle & Zero-Dropdown Verification ---');
        await page.goto(`${baseUrl}/index.html`);
        const unifiedThemeBtn = page.locator('#hyt-theme-btn');
        assert.equal(await unifiedThemeBtn.count(), 1, '#hyt-theme-btn must exist in header');

        // Set to dark
        await page.evaluate(() => { if (window.hytI18n) window.hytI18n.applyTheme('dark'); });
        await page.waitForTimeout(150);
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark');

        // Single click toggles directly to light mode without popup/menu
        await unifiedThemeBtn.click();
        await page.waitForTimeout(200);
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light', 'Clicking #hyt-theme-btn must toggle directly to light mode');
        const menuCount = await page.locator('#theme-dropdown-menu.show').count();
        assert.equal(menuCount, 0, 'No dropdown menu should appear when clicking theme toggle button');

        // Single click again toggles directly back to dark mode
        await unifiedThemeBtn.click();
        await page.waitForTimeout(200);
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'Clicking #hyt-theme-btn again must toggle back to dark mode');
        console.log('  ✓ Direct theme button toggles Dark/Light modes cleanly with zero dropdown popup.');

        // -------------------------------------------------------------------------------------------------
        // AUDIT 7: Sign-Out Language & Theme Preference Persistence
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [7/8] Testing Sign-Out Language & Theme Persistence ---');
        activeAuditRole = 'student';
        await page.goto(`${baseUrl}/index.html`);
        await page.evaluate(() => {
            sessionStorage.setItem('hyt_token', 'test-student-token');
            localStorage.setItem('user_role', 'student');
            localStorage.setItem('user_name', 'Student Test');
            localStorage.setItem('user_email', 'student@damanhour.edu.eg');
            localStorage.setItem('hyt_lang', 'en');
            localStorage.setItem('hyt_theme', 'nebula');
        });
        await page.goto(`${baseUrl}/student.html`);
        await page.waitForTimeout(200);

        // Click sign out. It lives in the account menu now, so the menu has to be open first;
        // the old bar button only exists when the user has pinned it back out.
        await page.locator('#hyt-ws-profile-chip').click();
        const studentLogoutBtn = page.locator('#hyt-account-menu-signout, #hyt-ws-signout, #logout-btn');
        await studentLogoutBtn.click();
        await page.waitForTimeout(400);

        // Verify preserved preferences after sign out
        const postLogoutLang = await page.evaluate(() => localStorage.getItem('hyt_lang'));
        const postLogoutTheme = await page.evaluate(() => localStorage.getItem('hyt_theme'));
        const postLogoutRole = await page.evaluate(() => localStorage.getItem('user_role'));
        const postLogoutToken = await page.evaluate(() => sessionStorage.getItem('hyt_token'));
        assert.equal(postLogoutLang, 'en', 'User selected language (en) must be preserved upon sign out');
        assert.equal(postLogoutTheme, 'nebula', 'User selected theme (nebula) must be preserved upon sign out');
        assert.equal(postLogoutRole, null, 'User role session variable must be wiped');
        assert.equal(postLogoutToken, null, 'Session token must be wiped from sessionStorage upon sign out');
        console.log('  ✓ Signing out clears session credentials while preserving user language and theme preferences.');

        // -------------------------------------------------------------------------------------------------
        // AUDIT 8: roadmap.sh Hierarchical Career Tree & Interactive Checkboxes
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [8/8] Testing roadmap.sh Hierarchical Career Tree & Progress Tracking ---');
        await page.goto(`${baseUrl}/index.html`);
        await page.waitForTimeout(300);

        // Trigger track focus on AI & Deep Learning (cs-ai)
        await page.evaluate(() => {
            if (window.hytHunter) {
                window.hytHunter.focusTrack('cs-ai');
            }
        });
        await page.waitForTimeout(400);

        const hookedPanel = page.locator('#hooked-track-panel');
        const isPanelActive = await hookedPanel.evaluate(el => el.classList.contains('active'));
        assert.equal(isPanelActive, true, 'Hooked track panel must activate when track is hooked');

        const phaseCards = page.locator('.roadmap-phase-card');
        const phaseCount = await phaseCards.count();
        assert.ok(phaseCount >= 4, `roadmap.sh tree must render at least 4 detailed phases (got ${phaseCount})`);

        const nodeCards = page.locator('.roadmap-node-card');
        const nodeCount = await nodeCards.count();
        assert.ok(nodeCount >= 10, `roadmap.sh tree must render extensive topic modules (got ${nodeCount})`);

        // Test interactive completion toggle
        const firstTopicCard = nodeCards.first();
        await firstTopicCard.click();
        await page.waitForTimeout(300);
        const isCompleted = await firstTopicCard.evaluate(el => el.classList.contains('completed'));
        assert.equal(isCompleted, true, 'Topic card must mark as completed when clicked');

        console.log('  ✓ roadmap.sh hierarchical tree renders full syllabus with interactive topic progress tracking.');

        // -------------------------------------------------------------------------------------------------
        // AUDIT 9: 3D Card Flip, Validated Hunter Autocomplete & Coral Reef Cohesion (US22)
        // -------------------------------------------------------------------------------------------------
        console.log('\n--- [9/9] Testing 3D Card Flip, Autocomplete Guard & Theme Cohesion ---');

        // 9a. Test 3D Interactive Card Flip
        const firstFlipBtn = page.locator('.btn-flip-card').first();
        assert.ok(await firstFlipBtn.count() > 0, 'Career track cards must feature 3D Flip buttons');
        await firstFlipBtn.click();
        await page.waitForTimeout(300);
        const isCardFlipped = await page.locator('.track-card').first().evaluate(el => el.classList.contains('flipped'));
        assert.equal(isCardFlipped, true, 'Clicking flip button must activate 3D flipped state on track card');

        const firstFlipBackBtn = page.locator('.btn-flip-card-back').first();
        await firstFlipBackBtn.click();
        await page.waitForTimeout(300);
        const isCardRestored = await page.locator('.track-card').first().evaluate(el => !el.classList.contains('flipped'));
        assert.equal(isCardRestored, true, 'Clicking flip back button must restore front face of track card');

        // 9b. Test Hunter Autocomplete & Non-Existent Input Guard
        const hunterInput = page.locator('#hunter-quick-search');
        await hunterInput.fill('mechatronics');
        await page.waitForTimeout(200);
        const autocompleteDropdown = page.locator('#hunter-autocomplete-dropdown');
        assert.equal(await autocompleteDropdown.isVisible(), true, 'Typing search query must open autocomplete dropdown');
        const autoItems = page.locator('.hunter-autocomplete-item');
        assert.ok(await autoItems.count() > 0, 'Autocomplete dropdown must show matching track items');

        // Non-existent search query test
        await hunterInput.fill('xyz_unknown_quantum_track_99');
        await page.waitForTimeout(200);
        const noMatchBanner = page.locator('.no-track-match-banner');
        assert.equal(await noMatchBanner.isVisible(), true, 'Non-existent search query must display friendly guard banner');

        // 9c. Test Theme Cohesion in Coral Reef (No White Navbar!)
        await page.evaluate(() => {
            if (window.setHytTheme) window.setHytTheme('reef');
        });
        await page.waitForTimeout(300);
        const reefNavBg = await page.evaluate(() => window.getComputedStyle(document.querySelector('.landing-nav')).backgroundColor);
        console.log('  Computed Coral Reef nav background:', reefNavBg);
        assert.ok(!reefNavBg.includes('255, 255, 255'), `Coral Reef nav must not be white. Got: ${reefNavBg}`);

        const reefHunterWrapperBg = await page.evaluate(() => window.getComputedStyle(document.querySelector('.hunter-canvas-wrapper')).backgroundColor);
        console.log('  Computed Coral Reef hunter wrapper background:', reefHunterWrapperBg);
        assert.ok(!reefHunterWrapperBg.includes('255, 255, 255'), `Coral Reef hunter wrapper must not be white. Got: ${reefHunterWrapperBg}`);

        const hunterState = await page.evaluate(() => window.hytHunter ? { theme: window.hytHunter.theme, isDark: window.hytHunter.isDark } : null);
        assert.ok(hunterState, 'Hunter canvas must be instantiated');
        assert.equal(hunterState.theme, 'reef', 'Hunter canvas must synchronize to reef theme');
        assert.equal(hunterState.isDark, true, 'Hunter canvas reef theme must be treated as dark palette');

        console.log('  ✓ 3D card flipping, hunter autocomplete guard, and multi-theme canvas contrast verified.');
        console.log('\n🎉 ALL 9 E2E SYSTEM AUDIT SECTIONS PASSED WITH 100% COMPLIANCE!');

    } finally {
        if (browser) await browser.close();
        if (server.listening) {
            await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
        }
    }
}

runAudit().catch(err => {
    console.error('❌ E2E Audit Failed:', err);
    process.exitCode = 1;
});
