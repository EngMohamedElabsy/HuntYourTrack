/* The track card's two actions, and the roadmap they open, driven in a real browser.
 *
 * What the owner settled at 04:01: the courses are public, so nobody is sent to sign in to look at
 * them. Show Courses opens the catalogue with the card's own track and skills applied; Start
 * Roadmap opens that track's ladder; neither asks for an account. What a signed-in student gets is
 * the record, kept silently - opening a track's roadmap posts it - and a visitor gets the same
 * pages with nothing recorded.
 *
 * This file replaces tests/track-enroll-signed-in-test.js, which tested a capture handler that no
 * longer exists: the card has no Enroll control to intercept.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
let chromium;
try {
    chromium = require('playwright').chromium;
} catch {
    const skillsPlaywright = path.resolve(__dirname, '../.global_skills/node_modules/playwright');
    chromium = require(skillsPlaywright).chromium;
}

const frontendDirectory = fs.existsSync(path.resolve(process.cwd(), 'frontend'))
    ? path.resolve(process.cwd(), 'frontend')
    : path.resolve(__dirname, '../frontend');

const mimeTypes = { '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };

const server = http.createServer((request, response) => {
    const requestedPath = request.url === '/' ? '/index.html' : decodeURIComponent(request.url.split('?')[0]);
    let filePath = path.resolve(frontendDirectory, `.${requestedPath}`);
    if (!fs.existsSync(filePath)) {
        const inPages = path.resolve(frontendDirectory, `pages${requestedPath}`);
        if (fs.existsSync(inPages)) filePath = inPages;
    }
    if (!filePath.startsWith(`${frontendDirectory}${path.sep}`) || !fs.existsSync(filePath)) {
        response.writeHead(404); response.end('Not found'); return;
    }
    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(response);
});

const listen = () => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

(async () => {
    const port = await listen();
    const base = `http://127.0.0.1:${port}`;
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    const page = await context.newPage();
    const seen = [];
    page.on('request', (request) => { if (request.url().includes('/tracks/enroll')) seen.push(request); });

    await page.goto(`${base}/index.html`, { waitUntil: 'load' });
    await page.waitForSelector('article.track-card .track-footer a', { timeout: 45000 });
    const card = await page.evaluate(() => {
        const front = document.querySelector('article.track-card .track-card-front');
        const links = [...front.querySelectorAll('.track-footer a')];
        return {
            labels: links.map((a) => a.textContent.trim()),
            enrol: front.querySelectorAll('a.track-enrol-link').length,
            handler: Boolean(window.HYT_TRACK_ENROLL),
            searchHref: links.map((a) => a.getAttribute('href')).find((h) => h.includes('search.html')),
            roadmapHref: links.map((a) => a.getAttribute('href')).find((h) => h.includes('roadmap.html'))
        };
    });
    assert.deepEqual(card.labels, ['Show Courses →', 'Start Roadmap'], 'the card carries exactly the two actions');
    assert.equal(card.enrol, 0, 'no enrol link is left on the card');
    assert.equal(card.handler, false, 'the capture handler that intercepted enrol is gone');
    assert.match(card.searchHref, /subtrack=[a-z-]+&skills=/, 'Show Courses carries the card\'s own track and skills');
    assert.match(card.roadmapHref, /roadmap\.html\?track=[a-z-]+/, 'Start Roadmap carries the card\'s own track');

    await page.goto(`${base}/${card.searchHref}`, { waitUntil: 'load' });
    await page.waitForTimeout(6000);
    assert.match(page.url(), /search\.html/, 'Show Courses lands on the catalogue');
    assert.ok(!page.url().includes('auth.html'), 'a visitor is never sent to sign in');
    const results = await page.evaluate(() => ({
        count: (document.getElementById('search-facet-count') || {}).textContent || '',
        chips: [...document.querySelectorAll('[data-skill-remove]')].map((chip) => chip.textContent.trim())
    }));
    assert.match(results.count, /[1-9][0-9]* catalogue results/, 'the group is not empty');
    assert.ok(results.chips.length > 0, 'the card\'s skills are applied and clearable');

    await page.goto(`${base}/${card.roadmapHref}`, { waitUntil: 'load' });
    await page.waitForTimeout(6500);
    assert.match(page.url(), /roadmap\.html\?track=/, 'Start Roadmap lands on that track\'s roadmap');
    assert.ok(!page.url().includes('auth.html'), 'a visitor is never sent to sign in');
    const roadmap = await page.evaluate(() => ({
        picker: (document.getElementById('hyt-rm-track') || {}).value,
        enrolButton: Boolean(document.getElementById('hyt-rm-enrol'))
    }));
    assert.ok(roadmap.picker, 'the picker is set to the track the card named');
    assert.equal(roadmap.enrolButton, false, 'the roadmap page carries no enrol control');

    /* A signed-in student's press records the track, silently. The API is stubbed because this
       suite runs without a backend: the contract is that the page posts the track it opened, once,
       and says nothing about it. */
    await page.route('**/api/v1/**', (route) => {
        const url = route.request().url();
        if (url.endsWith('/auth/me')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 1, role: 'student' }, onboarding: {} }) });
        if (url.includes('/tracks/enroll')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, track: 'fintech', changed: true }) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });
    seen.length = 0;
    await page.goto(`${base}/pages/roadmap.html?track=fintech&api=${encodeURIComponent(`${base}/api/v1`)}`, { waitUntil: 'load' });
    await page.waitForTimeout(7000);
    const posted = seen.map((request) => ({ method: request.method(), body: request.postData() || '' }));
    assert.ok(posted.some((entry) => entry.method === 'POST' && entry.body.includes('fintech')), 'opening a track\'s roadmap posts that track');
    const said = await page.evaluate(() => {
        const match = document.body.innerText.match(/[^\n]*(enrol|enroll|sign in to continue)[^\n]*/i);
        return match ? match[0] : '';
    });
    assert.equal(said, '', 'recording the track says nothing on the page');

    await browser.close();
    server.close();
    console.log('track card: Show Courses and Start Roadmap work for a visitor, and the track is recorded silently');
})().catch((error) => {
    console.error(error);
    server.close();
    process.exit(1);
});
