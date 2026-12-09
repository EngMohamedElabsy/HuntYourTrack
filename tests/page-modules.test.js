'use strict';
/**
 * Page modules: a page that loads catalog-store.js without the modules it calls renders, and lies.
 *
 *   node --test tests/page-modules.test.js
 *
 * catalog-store.js builds every card and reads the catalogue through code that lives in two other
 * files, and both failures are silent. Without js/data-cache.js the catalogue read throws, the
 * catch swallows it, the page falls through to an API that is not there, and the grid shows the
 * five-course VERIFIED_CORE_SEED while the page says "Showing 1-5 of 5 records". Without
 * js/opportunity-label.js every card quietly takes the old two-way label. Both shipped that way:
 * the code was merged, the tags were not, and nothing failed.
 *
 * The doc in docs/ui-ux/header-search.md carries the two greps. This is the gate that runs.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGES_DIR = path.join(ROOT, 'frontend', 'pages');

function pageFiles() {
    const pages = fs.readdirSync(PAGES_DIR)
        .filter((name) => name.endsWith('.html'))
        .map((name) => path.join('frontend', 'pages', name));
    return ['frontend/index.html'].concat(pages);
}

function reads(file) {
    return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

function indexOfScript(html, script) {
    return html.indexOf(script);
}

const cardPages = pageFiles().filter((file) => indexOfScript(reads(file), 'js/catalog-store.js') >= 0);

test('at least one page loads catalog-store.js, so this gate is looking at something', () => {
    assert.ok(cardPages.length >= 10, `expected the card pages, found ${cardPages.length}`);
});

test('every page that loads catalog-store.js also loads data-cache.js, before it', () => {
    const missing = [];
    const late = [];
    for (const file of cardPages) {
        const html = reads(file);
        const store = indexOfScript(html, 'js/catalog-store.js');
        const cache = indexOfScript(html, 'js/data-cache.js');
        if (cache < 0) missing.push(file);
        else if (cache > store) late.push(file);
    }
    assert.deepStrictEqual(missing, [], 'these pages read the catalogue without js/data-cache.js, so they render the 5-course seed');
    assert.deepStrictEqual(late, [], 'js/data-cache.js has to load before js/catalog-store.js, or the first caller still misses it');
});

test('every page that loads catalog-store.js also loads opportunity-label.js', () => {
    // Presence, not order: the label file only has to define window.HYT_OPP_LABEL before the cards
    // are built, which happens after every script has parsed. index.html, employer.html and
    // student.html tag it after catalog-store.js and render the right label, so an order rule here
    // would fail pages that work.
    const missing = cardPages.filter((file) => indexOfScript(reads(file), 'js/opportunity-label.js') < 0);
    assert.deepStrictEqual(missing, [], 'these pages build cards without js/opportunity-label.js, so every label falls back to the old wording');
});
