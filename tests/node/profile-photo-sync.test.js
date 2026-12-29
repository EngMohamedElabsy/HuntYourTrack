'use strict';
/**
 * A saved photo reaches the page that draws it.
 *
 * The account photo used to be a data URL inside the account row, so every surface that drew a face
 * only had to know two shapes: `https://...` and `data:image/...`. The bytes moved to account_media
 * (058_account_media.sql) and the row kept the address that serves them,
 * `/api/v1/media/<22 characters>` (backend/lib/media.js). Every gate still asked the old question,
 * so a photo a student saved was drawn nowhere - not in the top bar, not in a search result, not on
 * their own profile - and the profile's own "Save" button threw a ReferenceError on top of it.
 *
 * Three cases here:
 *   - the codec (frontend/js/profile-share.js), which decides what a photo may be and what address
 *     a page loads it from;
 *   - the page-wide rule (frontend/js/api-config.js, HYT_MEDIA), run as the shipped file;
 *   - the wiring of the two surfaces that own their own avatar (the people card and the top bar),
 *     because those two files cannot be loaded without a browser.
 *
 *   node --test tests/profile-photo-sync.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = require('../paths').ROOT;
const SHARE = require('../../frontend/js/profile-share');
const API_CONFIG = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'api-config.js'), 'utf8');

const MEDIA = '/api/v1/media/LwyYN_9H4SdPdjX5-q92PA';
const DATA_IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';

/* api-config.js as a page runs it. Only what that file touches is provided. */
function page({ href, stored = '' }) {
    const url = new URL(href);
    const store = new Map();
    if (stored) store.set('hytApiBase', stored);
    const window = {
        location: { href: url.href, search: url.search, protocol: url.protocol, hostname: url.hostname, origin: url.origin },
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        addEventListener: () => {},
        removeEventListener: () => {},
        XMLHttpRequest: function XHR() { this.status = 0; this.open = () => {}; this.send = () => {}; },
    };
    window.window = window;
    const noop = () => {};
    const document = {
        body: { innerText: '' },
        documentElement: { classList: { contains: () => false, add: noop, remove: noop } },
        createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop, classList: { add: noop, remove: noop } }),
        getElementById: () => null,
        querySelector: () => null,
        addEventListener: noop,
        removeEventListener: noop,
    };
    const context = vm.createContext({ window, document, URL, URLSearchParams, console });
    vm.runInContext(API_CONFIG, context, { filename: 'api-config.js' });
    return window;
}

test('a photo the server keeps is a picture the codec carries, not a blank', () => {
    assert.equal(SHARE.safeImage(MEDIA), MEDIA);
    const payload = SHARE.encode({
        name: 'Salma Ibrahim', department: 'Computer Science', country: 'Egypt', photo: MEDIA,
    });
    const back = SHARE.decode(payload);
    assert.equal(back.ok, true);
    assert.equal(back.profile.photo, MEDIA, 'the link carries the photo, not a dropped field');
    const summary = SHARE.summary('abc', payload, null);
    assert.equal(summary.photo, MEDIA, 'and the directory row a published profile makes carries it too');
});

test('the codec still refuses anything that is not a picture', () => {
    for (const value of [
        'javascript:alert(1)',
        'http://example.com/photo.png',                 // not https: mixed content on an https page
        '/api/v1/media/short',                          // not an id this server mints
        '/api/v1/media/LwyYN_9H4SdPdjX5-q92PA?x=1',     // not the route's own shape
        'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',   // script in a file served back
        '',
    ]) {
        assert.equal(SHARE.safeImage(value), '', `${value} is not a picture the page may draw`);
    }
});

test('a photo keeps working for the two shapes it always had', () => {
    assert.equal(SHARE.safeImage('https://example.com/me.jpg'), 'https://example.com/me.jpg');
    assert.equal(SHARE.safeImage(DATA_IMAGE), DATA_IMAGE);
});

test('the media path is loaded from the API origin, and every other address is left alone', () => {
    assert.equal(SHARE.mediaSrc(MEDIA), MEDIA, 'with no page to ask, the path is the path');

    /* A page the API serves: the path is already right. */
    const served = page({ href: 'http://127.0.0.1:3000/pages/profile.html' });
    assert.equal(served.HYT_MEDIA.isImage(MEDIA), true);
    assert.equal(served.HYT_MEDIA.src(MEDIA), 'http://127.0.0.1:3000/api/v1/media/LwyYN_9H4SdPdjX5-q92PA');

    /* A page pointed at an API on another origin: the bytes are there, not here. */
    const pointed = page({ href: 'http://localhost:8080/pages/profile.html', stored: 'http://127.0.0.1:3000' });
    assert.equal(pointed.HYT_MEDIA.src(MEDIA), 'http://127.0.0.1:3000/api/v1/media/LwyYN_9H4SdPdjX5-q92PA');

    /* A link and a data image are already absolute and are handed back untouched. */
    assert.equal(served.HYT_MEDIA.src('https://example.com/me.jpg'), 'https://example.com/me.jpg');
    assert.equal(served.HYT_MEDIA.src(DATA_IMAGE), DATA_IMAGE);
    assert.equal(served.HYT_MEDIA.src('javascript:alert(1)'), '');
});

/* The two surfaces that own their avatar ask the page-wide rule instead of keeping their own copy
   of it: the people card in the catalogue store (search results and a person's page) and the top
   bar's chip. Reading the file is the only way to test them without a browser, so the assertion is
   the delegation itself, which is the thing that was missing. */
test('the people card and the top bar ask the one rule before they draw a face', () => {
    const store = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'catalog-store.js'), 'utf8');
    const shell = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'shared-shell.js'), 'utf8');
    const share = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'profile-share.js'), 'utf8');
    for (const [name, source] of [['catalog-store.js', store], ['shared-shell.js', shell]]) {
        assert.match(source, /HYT_MEDIA\.isImage/, `${name} asks HYT_MEDIA whether a value is a picture`);
        assert.match(source, /HYT_MEDIA\.src/, `${name} asks HYT_MEDIA for the address to load`);
    }
    assert.match(share, /MEDIA_PATH/, 'the codec knows the server media path');
});

test('the profile page repaints through a function that exists', () => {
    const profile = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'student-profile.js'), 'utf8');
    /* A saved photo used to call renderSide(), which this file has never defined: the save threw,
       printed the ReferenceError in the status line, and nothing repainted. */
    assert.doesNotMatch(profile, /\brenderSide\s*\(/, 'no call to a function the file does not define');
    for (const name of ['render', 'renderMain', 'renderFigures', 'renderControls']) {
        assert.match(profile, new RegExp('function ' + name + '\\s*\\('), `${name} is defined`);
    }
});
