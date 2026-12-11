'use strict';
/**
 * One bar: the guard that keeps a page from growing its own.
 *
 *   node --test tests/shell-markup-guard.test.js      (and `npm test` runs it)
 *
 * Before this file there were three bars - js/shared-shell.js, js/topbar-account.js and
 * twelve pages carrying a copy of the markup - and no two of them agreed on the account
 * chip's id, its menu's id, or whether Log out did anything. The site was unified on
 * js/shell.js; this is what stops it drifting back one page at a time.
 *
 * What it fails on:
 *   - a page that carries bar markup of its own (landing-nav, auth-top-bar, hyt-ws-topbar,
 *     #main-nav, a second chip or menu id);
 *   - a page that loads a bar script other than js/shell.js, or mounts a bar by hand;
 *   - a page that paints but has no #hyt-shell host or no data-page-role;
 *   - a page on disk that is neither covered nor named below with a reason, which is how a
 *     new page gets counted rather than forgotten.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');

/* Pages that paint and carry the bar. Every one of these must mount it. */
const BARRED = [
    'index.html', '404.html',
    'pages/admin.html', 'pages/auth.html', 'pages/courses.html', 'pages/cv-match.html',
    'pages/details.html', 'pages/employer.html', 'pages/internships.html', 'pages/jobs.html',
    'pages/onboarding.html', 'pages/provider.html', 'pages/providers.html', 'pages/reset.html',
    'pages/roadmap.html', 'pages/search.html', 'pages/splash.html', 'pages/student.html',
];

/* Pages that are deliberately not in the list, each with the reason. */
const NOT_BARRED = {
    'pages/explore.html': 'a redirect stub: it replaces itself before anything paints',
};

/* Bar markup, by the names the three old bars used. Any of these in a page means the page
   grew a bar of its own again. */
const BAR_MARKUP = [
    /<nav[^>]*class="[^"]*\blanding-nav\b/,
    /<header[^>]*class="[^"]*\blanding-nav\b/,
    /<header[^>]*class="[^"]*\bauth-top-bar\b/,
    /<header[^>]*class="[^"]*\bhyt-ws-topbar\b/,
    /id="main-nav"/,
    /id="hyt-shared-topbar"/,
    /id="hyt-public-topbar"/,
    /id="subpage-auth-actions"/,
    /id="nav-account-mount"/,
    /id="hyt-account-chip"/,
    /id="hyt-account-menu"/,
    /class="[^"]*\bhyt-account-menu\b/,
];

const BAR_SCRIPTS = [/shared-shell\.js/, /topbar-account\.js/, /header-auth\.js/, /mobile-nav\.js/];

const pages = [];
for (const name of fs.readdirSync(FRONTEND).filter((f) => f.endsWith('.html'))) pages.push(name);
for (const name of fs.readdirSync(path.join(FRONTEND, 'pages')).filter((f) => f.endsWith('.html'))) {
    pages.push('pages/' + name);
}
const read = (file) => fs.readFileSync(path.join(FRONTEND, file), 'utf8');

test('every page on disk is either covered by this guard or named as an exception', () => {
    const unlisted = pages.filter((f) => !BARRED.includes(f) && !NOT_BARRED[f]);
    assert.deepStrictEqual(unlisted, [], 'these pages are neither in BARRED nor in NOT_BARRED with a reason');
    const stale = BARRED.filter((f) => !pages.includes(f));
    assert.deepStrictEqual(stale, [], 'BARRED names pages that do not exist');
    const pointless = Object.keys(NOT_BARRED).filter((f) => BARRED.includes(f));
    assert.deepStrictEqual(pointless, [], 'a page is both barred and excused');
});

test('no page carries bar markup of its own', () => {
    const found = [];
    for (const file of BARRED) {
        const html = read(file);
        for (const pattern of BAR_MARKUP) {
            const m = html.match(pattern);
            if (m) found.push(`${file}: ${m[0].slice(0, 60)}`);
        }
    }
    assert.deepStrictEqual(found, [], 'bar markup belongs in js/shell.js, not in a page');
});

test('no page loads a bar script other than js/shell.js', () => {
    const found = [];
    for (const file of BARRED) {
        const html = read(file);
        for (const pattern of BAR_SCRIPTS) {
            if (pattern.test(html)) found.push(`${file}: ${pattern}`);
        }
    }
    assert.deepStrictEqual(found, [], 'one bar module; these are the retired ones');
});

test('every barred page has the host and the role the module reads', () => {
    const missing = [];
    for (const file of BARRED) {
        const html = read(file);
        if (!/id="hyt-shell"/.test(html)) missing.push(`${file}: no #hyt-shell host`);
        if (!/data-page-role="(public|student|employer|admin)"/.test(html)) missing.push(`${file}: no data-page-role`);
        if (!/js\/shell\.js/.test(html)) missing.push(`${file}: does not load js/shell.js`);
        if (!/css\/shell\.css/.test(html) && file !== '404.html') missing.push(`${file}: does not load css/shell.css`);
    }
    assert.deepStrictEqual(missing, [], 'a page that paints mounts the one bar, with its role');
});

test('the retired bar modules are gone, not just unreferenced', () => {
    const still = ['shared-shell.js', 'topbar-account.js', 'header-auth.js', 'mobile-nav.js']
        .filter((f) => fs.existsSync(path.join(FRONTEND, 'js', f)));
    assert.deepStrictEqual(still, [], 'these files were the second and third bars');
    assert.ok(fs.existsSync(path.join(FRONTEND, 'js', 'shell.js')), 'js/shell.js is the one bar');
    assert.ok(fs.existsSync(path.join(FRONTEND, 'css', 'shell.css')), 'css/shell.css is the one bar sheet');
    assert.ok(!fs.existsSync(path.join(FRONTEND, 'css', 'topbar.css')), 'css/topbar.css was the second copy');
});
