'use strict';
/**
 * Which origin the people search sends the session token to.
 *
 * catalog-store.js used to derive the API base itself: it read ?api= off the page and hytApiBase
 * out of storage and used whichever it found. api-config.js reads the same two sources but puts
 * them through a sanitiser first - a value is accepted only when it is the origin that served the
 * page or a loopback address, and a stored value that is neither is deleted on sight, because a
 * link that once pointed the page at a foreign host kept sending the session token there.
 *
 * So the input api-config.js rejects was the input catalog-store.js accepted. A page opened with
 * ?api=https://somewhere.example, which api-config ignores and does not store, still had the
 * people search send its bearer token to that host.
 *
 * Both files run here as shipped. api-config.js runs in the sandbox tests/api-base-override.test.js
 * already uses, so the sanitised base in each case is the one the page really computes. The store
 * then runs in the harness tests/people-search-render.test.js uses, and the assertion is on the
 * address it actually fetches - not on a copy of its logic.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.resolve(__dirname, '../frontend', file), 'utf8');
const API_CONFIG = read('js/api-config.js');
const STORE = read('js/catalog-store.js');
const PAGE = read('pages/search.html').split('<script>').find((s) => s.includes('function runUnifiedSearch')).split('</script>')[0];

/* ── api-config.js, as the page runs it ──────────────────────────────────────────────── */
function sanitised(href, stored = '') {
    const url = new URL(href);
    const box = new Map();
    if (stored) box.set('hytApiBase', stored);
    const window = {
        location: { href: url.href, search: url.search, protocol: url.protocol, hostname: url.hostname, origin: url.origin },
        localStorage: {
            getItem: (k) => (box.has(k) ? box.get(k) : null),
            setItem: (k, v) => box.set(k, String(v)),
            removeItem: (k) => box.delete(k),
        },
        addEventListener: () => {},
        removeEventListener: () => {},
        XMLHttpRequest: function XHR() {
            this.status = 0;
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
    vm.runInContext(API_CONFIG, vm.createContext({ window, document, URL, URLSearchParams, console }), { filename: 'api-config.js' });
    return { baseUrl: window.HYT_API_CONFIG.baseUrl, storedAfter: box.has('hytApiBase') ? box.get('hytApiBase') : null };
}

/* ── catalog-store.js, driven through the people search ──────────────────────────────── */
async function peopleSearch(href, stored = '') {
    /* What the page looks like by the time the store runs: api-config.js has already answered,
       and a stored value it refused has already been deleted. */
    const config = sanitised(href, stored);
    const url = new URL(href);
    const fetched = [];
    const input = { value: 'de', dataset: {}, closest: () => null, addEventListener(name, fn) { this[name] = fn; }, getBoundingClientRect: () => ({ bottom: 72 }) };
    const slot = () => ({ isConnected: true, innerHTML: '', querySelectorAll: () => [] });
    const container = (peopleId) => ({
        set innerHTML(html) {
            this.html = html;
            if (this.people) this.people.isConnected = false;
            this.people = html.includes(`id="${peopleId}"`) ? slot() : null;
        },
        querySelector: () => liveSlot(),
        classList: { add() {}, remove() {} },
        style: {},
        setAttribute() {},
        addEventListener() {},
        hidden: true,
    });
    const dropdown = container('hyt-sd-people');
    const results = container('hyt-search-people');
    const elements = {
        'hyt-topbar-search-input': input,
        'hyt-topbar-search-dropdown': dropdown,
        'unified-search-input': { value: 'de' },
        'search-results-root': results,
    };
    /* The page script writes its answer into these slots; this test only cares about the address
       the store asked, so the slots stay live rather than being rebuilt with each render. */
    const liveSlot = () => ({ isConnected: true, innerHTML: '', querySelectorAll: () => [], querySelector: () => null, classList: { add() {}, remove() {} }, addEventListener() {} });
    const resultsSlot = liveSlot();
    const document = {
        readyState: 'loading',
        addEventListener() {},
        querySelectorAll: () => [],
        getElementById(id) {
            if (id === 'hyt-search-people') return resultsSlot;
            return elements[id] || (id.startsWith('tab-count-') ? {} : null);
        },
    };
    const localStorage = {
        getItem: (key) => (key === 'hytApiBase' ? config.storedAfter : null),
        setItem() {},
        removeItem() {},
    };
    const fetch = async (address) => {
        fetched.push(String(address));
        return { ok: true, status: 200, json: async () => ({ people: [] }) };
    };
    const window = {
        location: { pathname: '/pages/search.html', href: url.href, search: url.search, protocol: url.protocol, hostname: url.hostname, origin: url.origin },
        /* the one decision api-config.js made, handed over as the page hands it over */
        HYT_API_CONFIG: { baseUrl: config.baseUrl, useServer: false },
        localStorage,
        innerHeight: 900,
        sessionStorage: { getItem: (key) => (key === 'hyt_token' ? 'test-session' : null) },
        addEventListener() {},
    };
    const context = vm.createContext({ window, document, localStorage, fetch, URL, URLSearchParams, console, Promise, setInterval() {}, setTimeout() {} });
    vm.runInContext(STORE, context, { filename: 'catalog-store.js' });
    vm.runInContext(PAGE, context, { filename: 'search.html' });
    window.HYT_CATALOG.getAllCourses = () => [];
    window.HYT_CATALOG.getAllOpportunities = () => [];
    window.HYT_SEARCH.searchAndRank = () => [];
    window.HYT_SEARCH.searchWithSuggestion = () => ({ items: [] });
    window.HYT_SEARCH.suggestCorrection = () => null;
    window.HYT_PROVIDER_SEARCH.load();
    window.HYT_TOPBAR_SEARCH.mount({ hydrateOnFocus: false, hytMobileMirror: true });
    input.input();
    vm.runInContext('runUnifiedSearch()', context);
    /* the search is a promise chain: let it settle before the address it asked for is read */
    await new Promise(setImmediate);
    /* the store reads its own catalogue files through the same fetch, so only the people search
       addresses are the subject here */
    return { fetched, people: fetched.filter((a) => a.includes('/people')), config };
}

const PAGE_URL = 'http://localhost:4321/pages/search.html';
const FOREIGN = 'https://somewhere.example';

test('a ?api= pointing at a foreign host is refused, and the people search does not follow it', async () => {
    const { people, config } = await peopleSearch(PAGE_URL + '?api=' + encodeURIComponent(FOREIGN));
    assert.equal(config.baseUrl, '/api/v1', 'api-config did not refuse the foreign host');
    assert.equal(config.storedAfter, null, 'a foreign host was written to storage');
    assert.ok(people.length, 'the people search never asked anything, so nothing here is proved');
    for (const address of people) {
        assert.equal(address, '/api/v1/people?q=de',
            'the people search did not stay on this origin: ' + address);
        assert.ok(!address.includes('somewhere.example'), 'the token was sent to a foreign host: ' + address);
    }
});

test('a stored foreign host is deleted, and the people search does not follow it either', async () => {
    const { people, config } = await peopleSearch(PAGE_URL, FOREIGN);
    assert.equal(config.storedAfter, null, 'the stored foreign host was not deleted');
    assert.equal(config.baseUrl, '/api/v1');
    assert.ok(people.length, 'the people search never asked anything, so nothing here is proved');
    for (const address of people) {
        assert.equal(address, '/api/v1/people?q=de',
            'the people search used a stored host api-config had deleted: ' + address);
    }
});

test('a loopback ?api= is accepted, and the people search follows it', async () => {
    const { people, config } = await peopleSearch(PAGE_URL + '?api=' + encodeURIComponent('http://127.0.0.1:4332'));
    assert.equal(config.baseUrl, 'http://127.0.0.1:4332/api/v1', 'api-config did not accept the loopback override');
    assert.equal(config.storedAfter, 'http://127.0.0.1:4332', 'the accepted override was not written down');
    assert.ok(people.length, 'the people search never asked anything, so nothing here is proved');
    for (const address of people) {
        assert.equal(address, 'http://127.0.0.1:4332/api/v1/people?q=de',
            'the people search did not follow the accepted override: ' + address);
    }
});

test('the store reads the one sanitised base and has no second copy of the check', () => {
    /* The two ways this file could quietly grow the fault back: deriving the base again from the
       page or from storage, or carrying its own allowlist. */
    assert.ok(!/getItem\(\s*['"]hytApiBase['"]\s*\)/.test(STORE),
        'catalog-store.js reads hytApiBase itself again instead of using the sanitised base');
    assert.ok(!/URLSearchParams\([^)]*\)\.get\(\s*['"]api['"]\s*\)/.test(STORE),
        'catalog-store.js reads ?api= itself again instead of using the sanitised base');
    assert.ok(!/loopbackHost|acceptableBase/.test(STORE),
        'catalog-store.js carries a second copy of the sanitiser');
    assert.match(STORE, /const base = \(config && config\.baseUrl\) \|\| window\.HYT_API_BASE \|\| '\/api\/v1';/,
        'the store does not take its base from the sanitised switch');
});
