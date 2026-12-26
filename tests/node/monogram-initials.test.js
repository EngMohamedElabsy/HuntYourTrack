'use strict';
/**
 * The initials a mark with no file draws.
 *
 * University of Colorado System drew "UO" on its details page: the page built its own initials by
 * taking the first letter of the first two words, and the second word was "of", which names nobody.
 * The store has one rule for this - it skips of, the, and, for, de, du and the rest of the joining
 * words, and folds an accent so a word is not split into two - so the page and the card's cover now
 * read that rule instead of writing their own.
 *
 * The assertion is on the rule and on the two callers: a page that grows a third copy of the
 * expression is the way this comes back.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.resolve(__dirname, '..', '../frontend', file), 'utf8');
const STORE = read('js/catalog-store.js');
const DETAILS = read('pages/details.html');

function loadStore() {
    const document = {
        readyState: 'loading',
        addEventListener() {},
        querySelectorAll: () => [],
        getElementById: () => null,
    };
    const window = {
        location: new URL('https://catalog.example/pages/details.html'),
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        sessionStorage: { getItem: () => null },
        addEventListener() {},
        innerHeight: 900,
        matchMedia: () => ({ matches: false, addEventListener() {} }),
    };
    const context = vm.createContext({
        window, document, console, URL, URLSearchParams, Promise, Math, Date, JSON,
        fetch: async () => ({ ok: false, status: 404, json: async () => null }),
        localStorage: window.localStorage,
        sessionStorage: window.sessionStorage,
        setInterval() {}, setTimeout() {}, clearInterval() {}, clearTimeout() {},
    });
    vm.runInContext(STORE, context, { filename: 'catalog-store.js' });
    return window.HYT_LOGOS;
}

test('a joining word is not an initial', () => {
    const logos = loadStore();
    assert.equal(logos.getMonogramText('University of Colorado System'), 'UC');
    assert.equal(logos.getMonogramText('The University of Chicago'), 'UC');
    assert.equal(logos.getMonogramText('Instituto Tecnológico de Buenos Aires'), 'IT');
    assert.equal(logos.getMonogramText('Université de Genève'), 'UG');
});

test('a single word keeps two letters, and a name made only of joining words keeps them', () => {
    const logos = loadStore();
    assert.equal(logos.getMonogramText('Coursera'), 'CO');
    assert.equal(logos.getMonogramText('de'), 'DE');
    assert.equal(logos.getMonogramText(''), 'HY');
});

test('an accented word is one word, not two fragments', () => {
    const logos = loadStore();
    assert.equal(logos.getMonogramText('Fundação Instituto de Administração'), 'FI');
});

test('the details page and the card cover read that rule instead of writing their own', () => {
    /* the page is 60KB of markup: handed to an assertion, a failure hangs a node 20 job
       (tests/page-assert-hang.test.js), so the same two facts are checked through includes */
    assert.ok(DETAILS.includes('HYT_LOGOS.getMonogramText('), 'the details fallback builds its own initials again');
    assert.ok(!DETAILS.includes('slice(0, 2).map(w => w.charAt(0)'), 'the naive initials expression is back on the details page');
    assert.ok(STORE.includes('const coverGlyph = getMonogramText('), 'the card cover builds its own initials again');
});
