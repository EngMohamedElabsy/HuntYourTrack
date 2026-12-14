/* The track cards' Enroll action, driven in a real browser with a session.
 *
 * The bug this holds shut: the home page's cards carried a plain link to pages/auth.html, and
 * frontend/js/auth-overlay.js opens the sign-in card for any click on a link to that page. So a
 * student who was signed in pressed "Enroll Track", was asked to sign in, and nothing happened -
 * no request, no enrolment. The API layer was fixed first (#2362) and could not reach it, because
 * the button never called the API.
 *
 * No backend and no database: /api/v1 is answered by the routes below, which is the same shape
 * tests/frontend-smoke-test.js uses for the session. What is under test is the browser's own
 * behaviour - whether the press asks the server, what it does with each answer, and whether the
 * sign-in card opens for somebody who is already signed in.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const frontendDirectory = fs.existsSync(path.resolve(process.cwd(), 'frontend'))
    ? path.resolve(process.cwd(), 'frontend')
    : path.resolve(__dirname, '../frontend');

const mimeTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp'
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

const STUDENT = { id: 'acc-student', uuid: 'u-student', email: 'student@example.test', name: 'Signed In Student', role: 'student', status: 'active' };
const PROVIDER = { id: 'acc-provider', uuid: 'u-provider', email: 'provider@example.test', name: 'Signed In Provider', role: 'provider', status: 'active' };
/* The sentence backend/routes/tracks.api.routes.js answers a signed-in non-student with. It must
   never ask them to sign in: they are signed in, which was the whole complaint. */
const NOT_A_STUDENT = 'Enrolling in a track belongs to a student account. This is a provider account, so nothing was recorded.';

async function openPage(browser, base, options) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const calls = [];
    const session = options.session;

    await page.route('**/api/v1/**', async (route) => {
        const request = route.request();
        const url = request.url();
        const body = request.postData() || '';
        calls.push({ method: request.method(), path: url.replace(base, ''), body });

        if (url.includes('/auth/session-token')) {
            return session
                ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, token: session.token }) })
                : route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, error: 'Authentication required.' }) });
        }
        if (url.includes('/auth/me')) {
            return session
                ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user: session.user }) })
                : route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, error: 'Authentication required.' }) });
        }
        if (url.includes('/tracks/enroll')) {
            const asked = (() => { try { return JSON.parse(body).track; } catch (err) { return ''; } })();
            if (!session) {
                return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, error: 'Authentication required.' }) });
            }
            if (session.user.role !== 'student') {
                return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ success: false, error: NOT_A_STUDENT }) });
            }
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ success: true, track: asked, previousTrack: 'ai-deeplearning', changed: true, savedAt: '2026-12-14T00:00:00.000Z' })
            });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, count: 0, rows: [] }) });
    });

    if (session) {
        /* The browser state a real sign-in leaves: the token api.js writes and the cached account
           object the top bar draws. */
        await page.addInitScript((value) => {
            localStorage.setItem('hyt_token', value.token);
            localStorage.setItem('hyt_mock_user', JSON.stringify(value.user));
            localStorage.setItem('hyt_session_user', JSON.stringify(value.user));
        }, { token: session.token, user: session.user });
    }

    await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);
    return { page, calls };
}

async function run() {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    let browser;

    try {
        browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });

        /* 1. A signed-in student presses Enroll Track on the first card: the server is asked, the
              track that was pressed is the one enrolled, and the browser lands on that track's
              roadmap instead of on a sign-in card. */
        {
            const { page, calls } = await openPage(browser, base, { session: { token: 'aaa.bbb.ccc', user: STUDENT } });
            await page.locator('.track-card-front a[href*="auth.html"]').first().click();
            await page.waitForTimeout(1500);

            const enrolls = calls.filter((call) => call.path.includes('/tracks/enroll'));
            assert.equal(enrolls.length, 1, 'a signed-in student pressing Enroll Track asks the server once');
            assert.equal(enrolls[0].method, 'POST');
            /* The first card names its own track in the markup now (data-track), and that name wins
               over the title map the four cards used to fall back on: the card draws Software
               Engineering, so the press enrolls software-engineering. The assertion follows the card
               rather than the old title key. */
            assert.deepEqual(JSON.parse(enrolls[0].body), { track: 'software-engineering' },
                'the first card enrolls in the track it draws, and nothing else');
            assert.equal(await page.locator('#hyt-auth-overlay').count(), 0,
                'a signed-in student is not shown the sign-in card');
            assert.match(page.url(), /\/pages\/roadmap\.html\?track=software-engineering(&|$)/, 'the press opens that track\'s roadmap');
            await page.close();
        }

        /* 2. A signed-in provider presses the same button: the server's own sentence, in the card.
              Never the sign-in card - they are signed in - and no navigation. */
        {
            const { page, calls } = await openPage(browser, base, { session: { token: 'ddd.eee.fff', user: PROVIDER } });
            const before = page.url();
            await page.locator('.track-card-front a[href*="auth.html"]').first().click();
            await page.waitForTimeout(1200);

            assert.equal(calls.filter((call) => call.path.includes('/tracks/enroll')).length, 1,
                'the press still asks the server, which answers 403');
            assert.equal(await page.locator('#hyt-auth-overlay').count(), 0, 'no sign-in card for an account that is signed in');
            assert.equal(page.url(), before, 'a refusal keeps the reader on the page they were on');
            const said = await page.locator('.track-card .track-enroll-note').first().innerText();
            assert.match(said, /belongs to a student account/, 'the card carries the server\'s sentence');
            assert.doesNotMatch(said, /sign in/i, 'and never asks a signed-in account to sign in');
            await page.close();
        }

        /* 3. A visitor with no session: the sign-in card is the honest answer, and nothing is
              enrolled. */
        {
            const { page, calls } = await openPage(browser, base, { session: null });
            await page.locator('.track-card-front a[href*="auth.html"]').first().click();
            await page.waitForTimeout(1200);

            assert.equal(calls.filter((call) => call.path.includes('/tracks/enroll')).length, 0,
                'nothing is enrolled without a session');
            assert.equal(await page.locator('#hyt-auth-overlay').count(), 1, 'a visitor with no session is offered the sign-in card');
            await page.close();
        }

        console.log('track-enroll: a signed-in student enrolls and opens the roadmap; a provider reads the refusal; a visitor is offered sign in.');
    } finally {
        if (browser) await browser.close();
        server.close();
    }
}

run().catch((error) => {
    console.error(error);
    process.exit(1);
});
