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
 * Both files and the search page script run in the same sandbox. The assertions check
 * what storage contains after page setup and where the page sends its people requests.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.resolve(__dirname, '..', '../frontend', file), 'utf8');
const API_CONFIG = read('js/api-config.js');
const STORE = read('js/catalog-store.js');
const PAGE = read('pages/search.html').split('<script>').find((s) => s.includes('function runUnifiedSearch')).split('</script>')[0];

async function peopleSearch(href, stored = '') {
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
    const storage = new Map();
    if (stored) storage.set('hytApiBase', stored);
    const localStorage = {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: (key) => storage.delete(key),
    };
    const fetch = async (address, options) => {
        fetched.push({ address: String(address), authorization: options?.headers?.Authorization });
        return { ok: true, status: 200, json: async () => ({ people: [] }) };
    };
    const window = {
        location: url,
        localStorage,
        innerHeight: 900,
        sessionStorage: { getItem: (key) => (key === 'hyt_token' ? 'test-session' : null) },
        addEventListener() {},
        XMLHttpRequest: function XHR() {
            this.status = 0;
            this.open = () => {};
            this.send = () => {};
        },
    };
    const context = vm.createContext({ window, document, localStorage, fetch, URL, URLSearchParams, console, Promise, setInterval() {}, setTimeout() {} });
    vm.runInContext(API_CONFIG, context, { filename: 'api-config.js' });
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
    return {
        people: fetched.filter(({ address }) => address.includes('/people')),
        storedAfter: localStorage.getItem('hytApiBase'),
    };
}

const PAGE_ORIGIN = 'https://catalog.example';
const PAGE_URL = PAGE_ORIGIN + '/pages/search.html';
const LOOPBACK = 'http://127.0.0.1:4332';
const FOREIGN = 'https://somewhere.example';

function assertPeopleRequests(people, address) {
    assert.ok(people.length, 'the people search never made a request');
    for (const request of people) {
        assert.deepEqual(request, { address, authorization: 'Bearer test-session' });
    }
}

test('a ?api= pointing at a foreign host is refused, and the people search does not follow it', async () => {
    const { people, storedAfter } = await peopleSearch(PAGE_URL + '?api=' + encodeURIComponent(FOREIGN));
    assert.equal(storedAfter, null, 'a foreign host was written to storage');
    assertPeopleRequests(people, '/api/v1/people?q=de');
});

test('a stored foreign host is deleted, and the people search does not follow it either', async () => {
    const { people, storedAfter } = await peopleSearch(PAGE_URL, FOREIGN);
    assert.equal(storedAfter, null, 'the stored foreign host was not deleted');
    assertPeopleRequests(people, '/api/v1/people?q=de');
});

test('a loopback ?api= is accepted, and the people search follows it', async () => {
    const { people, storedAfter } = await peopleSearch(PAGE_URL + '?api=' + encodeURIComponent(LOOPBACK));
    assert.equal(storedAfter, LOOPBACK, 'the accepted override was not written down');
    assertPeopleRequests(people, LOOPBACK + '/api/v1/people?q=de');
});

test('the people search uses stored same-origin and loopback overrides without ?api=', async () => {
    for (const stored of [PAGE_ORIGIN, LOOPBACK]) {
        const { people, storedAfter } = await peopleSearch(PAGE_URL, stored);
        assert.equal(storedAfter, stored, 'the accepted stored override was not kept');
        assertPeopleRequests(people, stored + '/api/v1/people?q=de');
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
