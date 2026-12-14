/* A card that fails to build must not dump its markup into the page.
 *
 * The other lane saw it at 1280 on the home page's courses row: the fourth card at the right edge
 * was a column of stylesheet text - custom properties and declarations - instead of a card. That is
 * what a template does when a value reaches it unescaped, or when a fragment is injected as text
 * rather than parsed: the reader gets the code, and the card it was meant to be is missing.
 *
 * Whatever produced it, the symptom is checkable on any page: no element on the home page may carry
 * a stylesheet declaration as its own text. This walks the document, ignores <script> and <style>
 * (whose text is code by definition), and fails on the first element whose text reads like CSS.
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

/* What stylesheet text looks like when it reaches a reader: a custom property, or a run of
   `property: value;` pairs. Ordinary prose contains neither. */
const CSS_TEXT = /--[a-z][a-z0-9-]*\s*:|[a-z-]+\s*:\s*[^;{}\n]{1,60};\s*[a-z-]+\s*:/i;

(async () => {
    const port = await listen();
    const base = `http://127.0.0.1:${port}`;
    const browser = await chromium.launch();
    const offenders = [];
    for (const width of [1280, 1440]) {
        const context = await browser.newContext({ viewport: { width, height: 1000 } });
        const page = await context.newPage();
        await page.goto(`${base}/index.html`, { waitUntil: 'load' });
        await page.waitForSelector('article.track-card', { timeout: 45000 });
        await page.waitForTimeout(2500);
        for (const section of ['#courses', '#for-you', 'body']) {
            await page.evaluate((selector) => { const el = document.querySelector(selector); if (el) el.scrollIntoView(); }, section);
            await page.waitForTimeout(2500);
            const found = await page.evaluate((source) => {
                const re = new RegExp(source, 'i');
                const out = [];
                const walk = (el) => {
                    for (const child of el.childNodes) {
                        if (child.nodeType === 1) {
                            if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
                            walk(child);
                        } else if (child.nodeType === 3) {
                            const text = (child.textContent || '').trim();
                            if (text && re.test(text)) {
                                const host = child.parentElement;
                                out.push({
                                    tag: host ? host.tagName.toLowerCase() : '#text',
                                    cls: host && typeof host.className === 'string' ? host.className.slice(0, 60) : '',
                                    text: text.slice(0, 160)
                                });
                            }
                        }
                    }
                };
                walk(document.body);
                return out;
            }, CSS_TEXT.source);
            for (const hit of found) offenders.push({ width, section, ...hit });
        }
        await context.close();
    }
    /* A card that half-built is the same failure seen from the other side: the row draws an article
       with no title or no link, and the reader gets a hole where a record should be. */
    const halfBuilt = [];
    {
        const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
        const page = await context.newPage();
        await page.goto(`${base}/index.html`, { waitUntil: 'load' });
        await page.waitForSelector('#courses article', { timeout: 45000 });
        await page.waitForTimeout(3000);
        const cards = await page.evaluate(() => [...document.querySelectorAll('#courses article')].map((card) => ({
            title: Boolean(card.querySelector('.hyt-card-title')),
            link: Boolean(card.querySelector('a[href]')),
            text: (card.textContent || '').trim().length
        })));
        cards.forEach((card, index) => { if (!card.title || !card.link || card.text < 20) halfBuilt.push({ index, ...card }); });
        await context.close();
    }
    /* The rule has to hold for a card drawn after the first paint too, which is where a lazy or
       paged pass would put one: a card whose text is source must leave the row, and the cards
       beside it must stay. */
    const leaked = [];
    {
        const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
        const page = await context.newPage();
        await page.goto(`${base}/index.html`, { waitUntil: 'load' });
        await page.waitForSelector('#courses article', { timeout: 45000 });
        await page.waitForTimeout(3000);
        const before = await page.evaluate(() => document.querySelectorAll('#courses article').length);
        const after = await page.evaluate(async () => {
            const grid = document.getElementById('courses-catalog-container');
            const poisoned = document.createElement('article');
            poisoned.className = 'hyt-unified-card hyt-3d-card cc-card course-card';
            poisoned.id = 'poisoned-card';
            poisoned.textContent = 'data-logo-name="f" value="en" style="--mono-h:24;width:24px;border:1px solid;"';
            grid.appendChild(poisoned);
            await new Promise((resolve) => setTimeout(resolve, 400));
            return { present: Boolean(document.getElementById('poisoned-card')), total: document.querySelectorAll('#courses article').length };
        });
        if (after.present || after.total !== before) leaked.push({ before, ...after });
        await context.close();
    }
    await browser.close();
    server.close();
    assert.deepEqual(halfBuilt, [], 'every card in the courses row is a whole card');
    assert.deepEqual(leaked, [], 'a card that carries source text is removed from the row, not printed');
    assert.deepEqual(offenders, [], 'no element on the home page may render stylesheet text as its own text');
    console.log('home cards: no element renders stylesheet text at 1280 or 1440, and a card that carries source text is dropped');
})().catch((error) => {
    console.error(error);
    server.close();
    process.exit(1);
});
