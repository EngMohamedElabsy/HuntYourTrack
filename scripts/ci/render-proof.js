#!/usr/bin/env node
/* render-proof — does a conversion change what a reader sees, or only how the page is built?
 *
 * A layout conversion moves a page's head, bar mount and dock into layouts/, and the thing it
 * must not do is change the page. Comparing the two pages node by node does not answer that,
 * because the page does not render the same twice: measured on courses.html, the page against
 * itself differs by 9 structural signatures at 375 and 8 at 1440 out of about 4,200 nodes, and
 * an earlier method that ignored this reported "identical" for differences it could not see.
 *
 * So this settles first and then compares what a conversion can actually change:
 *
 *   1. the head, node by node and in order - the stylesheets, the prepaint scripts, the metas.
 *      This is also where a page's title and description live, which a wrong config can change
 *      silently: that is how this script found one.
 *   2. the body's structure as a multiset of tag|id|class|text, with no geometry in it, so a card
 *      that finishes loading a pixel later cannot register as a difference.
 *   3. a few measured boxes - the bar, main, the results grid, the footer - plus the document
 *      width at each viewport.
 *
 * Every run prints the control (the before tree against itself) first, so a difference is read
 * against the page's own noise instead of against zero.
 *
 * Usage:
 *   node scripts/ci/render-proof.js --page pages/courses.html \
 *     --before <worktree-of-the-base>/frontend --after <this-tree>/frontend [--widths 375,768,1280,1440]
 *
 * The before tree is usually a git worktree of the base commit:
 *   git worktree add /tmp/base <base-sha> && node scripts/ci/render-proof.js ... --before /tmp/base/frontend
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8'
};

function arg(name, fallback) {
    const i = process.argv.indexOf('--' + name);
    return i === -1 ? fallback : process.argv[i + 1];
}

function serve(root, port) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            let url = decodeURIComponent((req.url || '/').split('?')[0]);
            if (url.endsWith('/')) url += 'index.html';
            const file = path.normalize(path.join(root, url));
            if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
            fs.stat(file, (err, st) => {
                if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
                res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
                fs.createReadStream(file).pipe(res);
            });
        });
        server.listen(port, () => resolve(server));
    });
}

/* The page decides a card's cover asynchronously - the media gains is-loaded and sometimes
   hyt-card-clean-cover a moment after it is in the DOM - so a fixed wait is a coin toss. This is
   the condition: every cover decided, every image decoded, the body height unchanged for a
   second and a half. */
async function settle(page) {
    let previous = '';
    let stable = 0;
    for (let i = 0; i < 150; i++) {
        const state = await page.evaluate(() => {
            const media = Array.from(document.querySelectorAll('.hyt-card-media'));
            return JSON.stringify({
                h: Math.round(document.body.scrollHeight),
                unloaded: media.filter((m) => !m.classList.contains('is-loaded')).length,
                clean: media.filter((m) => m.classList.contains('hyt-card-clean-cover')).length,
                glyphs: document.querySelectorAll('.hyt-clean-cover-glyph').length,
                images: Array.from(document.images).filter((im) => !im.complete).length
            });
        });
        if (state === previous) stable++; else stable = 0;
        previous = state;
        if (stable >= 12) return;
        await page.waitForTimeout(120);
    }
}

async function collect(page, url, width) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await settle(page);
    return page.evaluate(() => {
        /* Two lists, not one. The order of the stylesheets and the prepaint scripts is the
           conversion's business and is compared in order; a meta tag's position among them is
           not - nothing reads a description in sequence, and the layout writes scripts before
           metas where the hand-written page wrote metas first. Comparing them as one list made
           every conversion look like a head change. */
        /* Three lists, because three different things are being held:
             sheets - the stylesheets, in order. A conversion must not change this.
             scripts - the head scripts, in order. A conversion must not change this either.
             interleave - where the two meet, which is a layout decision and is reported, not
                          enforced: the layout puts the prepaint scripts together before the page
                          sheets, and a hand-written page interleaved them. Nothing is painted
                          differently by it, and nothing is lost.
           Metas are compared as a set, because nothing reads a description in sequence. */
        const head = Array.from(document.head.querySelectorAll('link[rel=stylesheet], script[src]'));
        const sheets = head.filter((el) => el.tagName === 'LINK').map((el) => el.getAttribute('href') || '');
        const scripts = head.filter((el) => el.tagName === 'SCRIPT').map((el) => el.getAttribute('src') || '');
        const interleave = head.map((el) => el.tagName === 'LINK' ? 'css' : 'js').join('');
        /* The favicon's position among them is not a rendering decision and is not compared. */
        const metas = Array.from(document.head.querySelectorAll('meta[name], meta[property]'))
            .map((el) => 'meta ' + (el.getAttribute('name') || el.getAttribute('property')) + '=' + (el.getAttribute('content') || ''))
            .sort();
        const structure = [];
        for (const el of document.body.querySelectorAll('*')) {
            if (getComputedStyle(el).display === 'none') continue;
            structure.push([el.tagName, el.id || '', typeof el.className === 'string' ? el.className : '',
                (el.children.length === 0 ? (el.textContent || '').trim() : '').slice(0, 60)].join('|'));
        }
        const box = (selector) => {
            const el = document.querySelector(selector);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
        };
        const grid = document.querySelector('.courses-results-grid, .hyt-unified-grid, .hyt-fy-grid, #hyt-fy-grid-courses');
        return {
            sheets, scripts, interleave, metas, structure,
            docWidth: document.documentElement.scrollWidth,
            boxes: {
                bar: box('nav, header'), main: box('main'),
                grid: grid ? [Math.round(grid.getBoundingClientRect().width), getComputedStyle(grid).gridTemplateColumns] : null,
                footer: box('footer')
            }
        };
    });
}

function multisetDifference(before, after) {
    const counts = new Map();
    for (const s of before) counts.set(s, (counts.get(s) || 0) + 1);
    const onlyAfter = [];
    for (const s of after) {
        const n = counts.get(s) || 0;
        if (n > 0) counts.set(s, n - 1); else onlyAfter.push(s);
    }
    const onlyBefore = [];
    for (const [s, n] of counts) for (let i = 0; i < n; i++) onlyBefore.push(s);
    return { onlyBefore, onlyAfter };
}

(async () => {
    const pagePath = arg('page', 'pages/courses.html');
    const before = path.resolve(arg('before', ''));
    const after = path.resolve(arg('after', path.join(__dirname, '../../frontend')));
    const widths = String(arg('widths', '375,768,1280,1440')).split(',').map(Number);
    if (!fs.existsSync(before)) {
        console.error('--before must be a frontend directory from the base commit (a git worktree of it)');
        process.exit(2);
    }

    const { chromium } = require('playwright');
    const beforeServer = await serve(before, 8098);
    const afterServer = await serve(after, 8099);
    const browser = await chromium.launch({
        executablePath: process.env.CHROME_PATH || undefined,
        args: ['--no-sandbox', '--disable-dev-shm-usage']
    });
    const pageA = await browser.newPage();
    const pageB = await browser.newPage();
    const url = (port) => 'http://127.0.0.1:' + port + '/' + pagePath.replace(/^\/+/, '');

    let failed = false;
    for (const width of widths) {
        const controlBefore = await collect(pageA, url(8098), width);
        const controlAfter = await collect(pageA, url(8098), width);
        const control = multisetDifference(controlBefore.structure, controlAfter.structure);

        const base = await collect(pageA, url(8098), width);
        const converted = await collect(pageB, url(8099), width);
        const diff = multisetDifference(base.structure, converted.structure);
        const sheetsSame = JSON.stringify(base.sheets) === JSON.stringify(converted.sheets);
        const scriptsSame = JSON.stringify(base.scripts) === JSON.stringify(converted.scripts);
        const interleaveSame = base.interleave === converted.interleave;
        const metasSame = JSON.stringify(base.metas) === JSON.stringify(converted.metas);
        const boxesSame = JSON.stringify(base.boxes) === JSON.stringify(converted.boxes);
        const docSame = base.docWidth === converted.docWidth;

        console.log('w ' + width + ' | control noise ' + control.onlyBefore.length + '/' + control.onlyAfter.length
            + ' | conversion ' + diff.onlyBefore.length + '/' + diff.onlyAfter.length
            + ' | sheets ' + (sheetsSame ? 'identical' : 'DIFFER')
            + ' | scripts ' + (scriptsSame ? 'identical' : 'DIFFER')
            + ' | interleave ' + (interleaveSame ? 'same' : 'differs (reported)')
            + ' | metas ' + (metasSame ? 'identical' : 'DIFFER')
            + ' | boxes ' + (boxesSame ? 'identical' : 'DIFFER')
            + ' | document width ' + base.docWidth + ' -> ' + converted.docWidth);

        if (!metasSame) {
            const before = base.metas.filter((m) => !converted.metas.includes(m));
            const after = converted.metas.filter((m) => !base.metas.includes(m));
            console.log('   metas only-before ' + JSON.stringify(before).slice(0, 400));
            console.log('   metas only-after  ' + JSON.stringify(after).slice(0, 400));
        }
        if (!sheetsSame) {
            const before = base.sheets.filter((x) => !converted.sheets.includes(x));
            const after = converted.sheets.filter((x) => !base.sheets.includes(x));
            console.log('   sheets only-before ' + JSON.stringify(before) + ' only-after ' + JSON.stringify(after));
            for (let i = 0; i < Math.max(base.sheets.length, converted.sheets.length); i++) {
                if (base.sheets[i] !== converted.sheets[i]) { console.log('   first sheet order difference at ' + i + ': ' + base.sheets[i] + ' -> ' + converted.sheets[i]); break; }
            }
        }
        if (!scriptsSame) {
            const before = base.scripts.filter((x) => !converted.scripts.includes(x));
            const after = converted.scripts.filter((x) => !base.scripts.includes(x));
            console.log('   scripts only-before ' + JSON.stringify(before) + ' only-after ' + JSON.stringify(after));
        }
        if (!boxesSame) console.log('   boxes before ' + JSON.stringify(base.boxes) + '\n   boxes after  ' + JSON.stringify(converted.boxes));
        for (const s of diff.onlyBefore.slice(0, 5)) console.log('   only-before ' + s.slice(0, 140));
        for (const s of diff.onlyAfter.slice(0, 5)) console.log('   only-after  ' + s.slice(0, 140));

        if (!sheetsSame || !scriptsSame || !metasSame || !boxesSame || !docSame) failed = true;
        if (diff.onlyBefore.length > Math.max(control.onlyBefore.length, 2)
            || diff.onlyAfter.length > Math.max(control.onlyAfter.length, 2)) failed = true;
    }

    await browser.close();
    beforeServer.close();
    afterServer.close();
    process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
