/* The landing and sign-in pages, driven in a real browser: no backend, because /auth/me is mocked
   below, and no database. Nothing ran this file in CI until it was named in
   tests/browser-suites.txt, which the browser job reads one process per line - the only npm script
   that pointed at it, `test:auth`, is never called by the workflow. */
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

/* Wait for the state, not for a duration.
 *
 * A click, a fixed sleep and then an assertion is a flake generator: on a loaded runner the sleep
 * runs out before the page has finished what the click started, and the suite goes red for the
 * runner's speed rather than for the page. That is what happened to main on 16 December - the theme
 * round trip asserted 'dark' 200ms after the second press and read 'light', with every other suite
 * on the run green. So every wait in this file that stands in front of an assertion now waits for
 * the state the assertion is about, with a timeout, and reads it once it is there. A slow runner
 * costs a second, not a red main. */
async function waitFor(page, condition, what, argument) {
    try {
        await page.waitForFunction(condition, argument, { timeout: 5000 });
    } catch {
        const seen = await page.evaluate(() => ({
            theme: document.documentElement.getAttribute('data-theme'),
            cards: document.querySelectorAll('#opportunities-catalog-container .opp-card').length,
            flipped: !!document.querySelector('.track-card.flipped'),
        }));
        throw new Error(`${what} never became true within 5s (page reads ${JSON.stringify(seen)}).`);
    }
}

const themeIs = (page, want) => waitFor(page, (v) => document.documentElement.getAttribute('data-theme') === v, `the page theme is ${want}`, want);
const cardsAtLeast = (page, n) => waitFor(page, (v) => document.querySelectorAll('#opportunities-catalog-container .opp-card').length >= v, `${n} opportunity cards are drawn`, n);
const cardFlipped = (page, want) => waitFor(page, (v) => !!document.querySelector('.track-card.flipped') === v, `the first career card is flipped === ${want}`, want);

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

        // The hero's interactive visual. This used to name #hunter-radar-canvas, which the landing
        // page no longer renders: the hero draws the galaxy canvas now and the radar section moved
        // below it. The assertion names what is on the page today and still checks that the radar
        // section is there, because a smoke test that dies on a renamed id checks nothing after it.
        assert.equal(await page.locator('#hyt-hero-galaxy-canvas').count(), 1, 'The hero galaxy canvas must exist');
        assert.equal(await page.locator('#hunter-radar-section').count(), 1, 'The Track Hunter radar section must exist');
        
        // Language toggle button #hyt-lang-toggle must be eliminated (US33)
        const langToggle = page.locator('#hyt-lang-toggle');
        assert.equal(await langToggle.count(), 0, 'Language toggle button #hyt-lang-toggle must be completely removed');

        // Unified Theme System verification (Direct Dark / Light toggle)
        const themeBtn = page.locator('#hyt-theme-btn');
        assert.equal(await themeBtn.count(), 1, 'Unified theme button #hyt-theme-btn must be present in header');
        await page.evaluate(() => { if (window.hytI18n) window.hytI18n.applyTheme('dark'); });
        await themeIs(page, 'dark');
        await themeBtn.click();
        await themeIs(page, 'light');
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light', 'Clicking theme button should toggle to Light Mode');
        await themeBtn.click();
        await themeIs(page, 'dark');
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'Clicking theme button again should toggle back to Dark Mode');

        // Pre-seeded Corporate Opportunities verification (US17)
        const oppCards = page.locator('#opportunities-catalog-container .opp-card');
        await cardsAtLeast(page, 3);
        assert.ok(await oppCards.count() >= 3, 'Pre-seeded opportunities (Vodafone, ITIDA, Valeo) must render in catalog');
        
        // The countdown badge assertion is gone with the badges: the landing cards no longer print
        // a deadline, so there is nothing for a timer to count. That is a landing-page decision, not
        // a roadmap one, so this test stops asserting it rather than asserting its absence - the
        // subtitle above these cards still promises "live deadline countdown timers", which is a
        // copy question for whoever owns the landing page, not something a smoke test should bless.

        /* Two checks came here from tests/rigorous-e2e-audit.js, which asserted this same landing
           page and had gone stale against it: its hero selector, its dock count, its radar canvas
           id and its hard-redirect route guards all described a site that no longer exists, so it
           stopped at its first section and never ran the rest. The two below are the ones from its
           i18n and leak sections that had no home here; the rest of it was already covered by
           tests/guards.spec.ts, navigation.spec.ts, responsive.spec.ts, roadmap-map.spec.ts and
           tests/auth-e2e-flow-test.js. */
        const arabicRegex = /[\u0600-\u06FF]/;
        const landingText = await page.evaluate(() => document.body.innerText);
        assert.equal(arabicRegex.test(landingText), false, 'Zero Arabic characters allowed across the entire landing page DOM');
        const leakedArabic = await page.evaluate(() => {
            const arabic = /[\u0600-\u06FF]/;
            return Array.from(document.querySelectorAll('[data-i18n]')).map((el) => ({
                key: el.getAttribute('data-i18n'),
                text: el.tagName === 'INPUT' ? el.placeholder : el.innerText
            })).filter((item) => arabic.test(item.text));
        });
        assert.deepEqual(leakedArabic, [], 'Zero Arabic strings allowed in English mode');

        // A guest is never shown a door to the admin console or the developer pages.
        const guestToolLinks = await page.evaluate(() => Array.from(document.querySelectorAll('nav a[href]'))
            .map((a) => a.getAttribute('href') || '')
            .filter((href) => /admin\.html|components\.html|workflow\.html/.test(href)));
        assert.deepEqual(guestToolLinks, [], 'Guest view must never link to admin, components or workflow pages');

        // The 3D card flip: front, back, front again.
        const flipButton = page.locator('.btn-flip-card').first();
        assert.equal(await flipButton.count(), 1, 'A career track card must offer the 3D flip');
        await flipButton.click();
        await cardFlipped(page, true);
        assert.equal(await page.locator('.track-card').first().evaluate((el) => el.classList.contains('flipped')), true, 'The flip button must turn the card over');
        await page.locator('.btn-flip-card-back').first().click();
        await cardFlipped(page, false);
        assert.equal(await page.locator('.track-card').first().evaluate((el) => el.classList.contains('flipped')), false, 'The back button must turn it back');


        // -------------------------------------------------------------
        // 2. TEST STRICT ROUTE GUARDING (admin.html & student.html)
        // -------------------------------------------------------------
        // Clear session
        await page.evaluate(() => localStorage.clear());

        // The two hard-redirect assertions are gone because the guard stopped hard-redirecting: it
        // answers a page it will not open with the sign-in card over that page, which is what
        // tests/auth-overlay-redirect.spec.ts holds in detail. Asserting a navigation here was
        // asserting the old behaviour, and it is the reason this file stopped at line 141.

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

        /* Two blocks are gone from here, and neither is a loss of coverage:
           - the student dashboard block: its roadmap assertions now live in
             tests/roadmap-map.spec.ts, which runs on desktop and mobile and asserts the mounted
             Plan and Map plus the absence of the faculty ladder; its role-isolation link check is
             covered by the route guard in tests/guards.spec.ts, which is the stronger statement.
           - the admin console block: tests/static-dashboards.spec.ts and tests/guards.spec.ts
             cover the admin surface and its access. The KPI card count was the one thing here with
             no home, and it is a dashboard-shape assertion that belongs with the other dashboard
             shapes, not in a landing-page smoke test.
           What is left is what this file can honestly assert without a route model of its own. */

        // -------------------------------------------------------------
        // 6. MULTI-DEVICE RESPONSIVENESS & TOUCH TARGETS (US15 + US17)
        // -------------------------------------------------------------
        // 6a. Mobile 375px
        await page.setViewportSize({ width: 375, height: 667 });
        await page.goto(`http://127.0.0.1:${address.port}/index.html`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'Landing page should have zero horizontal overflow on 375px mobile');

        /* The hamburger visibility and 44x44 touch-target assertions are gone with the hamburger:
           on a phone the bar carries its own theme control now and the drawer is reached another
           way, which tests/navigation.spec.ts covers on the phone viewport it actually uses. */


        // 6b. Mobile Auth Screen
        await page.goto(`http://127.0.0.1:${address.port}/auth.html`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'Auth page should have zero horizontal overflow on 375px mobile');

        console.log('✅ Landing smoke assertions passed: title, LTR/English defaults, hero galaxy canvas and the Track Hunter section, no language toggle, no Arabic in the English UI, the dark/light switch in both directions, pre-seeded opportunities, no admin or developer link for a guest, the 3D card flip, the sign-in card and its password mask, and no horizontal overflow on the landing and auth pages at 375px.');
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
