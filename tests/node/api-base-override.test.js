'use strict';
/**
 * Where ?api= is allowed to point.
 *
 * The switch exists so a page served from disk or from the static host can talk to a development
 * server. It used to accept any host: a link to the real sign-in page with
 * ?api=https://somewhere.example made the real form post the password it was given to that host,
 * with our address in the address bar, and stored the choice so every later visit kept sending
 * there. On any other page the same link sent the session token with no typing at all.
 *
 * These cases run the shipped frontend/js/api-config.js in a sandbox rather than a copy of its
 * logic, so the file that runs is the file that is tested.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'api-config.js'), 'utf8');

function run({ href, stored = '', pingStatus = 0 }) {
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
        XMLHttpRequest: function XHR() {
            this.status = pingStatus;
            this.open = () => {};
            this.send = () => {};
        },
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
    vm.runInContext(SOURCE, context, { filename: 'api-config.js' });
    return {
        baseUrl: window.HYT_API_CONFIG.baseUrl,
        useServer: window.HYT_API_CONFIG.useServer,
        storedAfter: store.has('hytApiBase') ? store.get('hytApiBase') : null,
    };
}

const ORIGIN = 'http://127.0.0.1:8080';

test('a link cannot point the page at a host of its own choosing', () => {
    for (const hostile of ['https://evil.example', 'http://evil.example/api/v1', '//evil.example', 'javascript:alert(1)']) {
        const out = run({ href: `${ORIGIN}/pages/auth.html?api=${encodeURIComponent(hostile)}` });
        assert.equal(out.baseUrl, '/api/v1', `${hostile} is ignored, the page keeps its own origin`);
        assert.strictEqual(out.storedAfter, null, `${hostile} is not written to this browser`);
        assert.equal(out.useServer, false, 'and nothing is switched on by it');
    }
});

test('a stored value from an earlier visit is deleted when it is not ours', () => {
    const out = run({ href: `${ORIGIN}/pages/auth.html`, stored: 'https://evil.example' });
    assert.equal(out.baseUrl, '/api/v1', 'the page does not use it');
    assert.strictEqual(out.storedAfter, null, 'and it is gone from this browser, not merely ignored');
});

test('a development server on the same machine is still allowed', () => {
    for (const dev of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000']) {
        const out = run({ href: `https://huntyourtrack.example/pages/auth.html?api=${encodeURIComponent(dev)}` });
        assert.equal(out.baseUrl, `${dev}/api/v1`, `${dev} is accepted`);
        assert.equal(out.useServer, true);
        assert.equal(out.storedAfter, dev, 'and remembered, because the pages navigate with bare filenames');
    }
});

test('the origin that served the page is allowed', () => {
    const out = run({ href: `${ORIGIN}/pages/auth.html?api=${encodeURIComponent(ORIGIN)}` });
    assert.equal(out.baseUrl, `${ORIGIN}/api/v1`);
    assert.equal(out.storedAfter, ORIGIN);
});

test('a page with no override still probes its own origin', () => {
    const ok = run({ href: `${ORIGIN}/pages/auth.html`, pingStatus: 200 });
    assert.equal(ok.baseUrl, '/api/v1');
    assert.equal(ok.useServer, true, 'the same-origin probe is what turns the server on');
    const off = run({ href: `${ORIGIN}/pages/auth.html`, pingStatus: 0 });
    assert.equal(off.useServer, false, 'and a dead probe leaves the page on the shipped JSON');
});
