'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.resolve(__dirname, '../frontend', file), 'utf8');
const store = read('js/catalog-store.js');
const page = read('pages/search.html').split('<script>').find((script) => script.includes('function runUnifiedSearch')).split('</script>')[0];

function harness(reply) {
  const input = { value: 'de', dataset: {}, closest: () => null, addEventListener(name, fn) { this[name] = fn; }, getBoundingClientRect: () => ({ bottom: 72 }) };
  const slot = () => ({ isConnected: true, innerHTML: '', querySelectorAll: () => [] });
  function container(peopleId) {
    return {
      set innerHTML(html) {
        if (this.people) this.people.isConnected = false;
        this.people = html.includes(`id="${peopleId}"`) ? slot() : null;
      },
      querySelector(selector) { return selector === '#' + peopleId ? this.people : null; },
      classList: { add() {}, remove() {} }, style: {}, setAttribute() {},
      addEventListener() {}, hidden: true
    };
  }
  const dropdown = container('hyt-sd-people');
  const results = container('hyt-search-people');
  const elements = {
    'hyt-topbar-search-input': input, 'hyt-topbar-search-dropdown': dropdown,
    'unified-search-input': { value: 'de' }, 'search-results-root': results,
  };
  const document = {
    readyState: 'loading', addEventListener() {}, querySelectorAll: () => [],
    getElementById(id) {
      if (id === 'hyt-search-people') return results.people;
      return elements[id] || (id.startsWith('tab-count-') ? {} : null);
    }
  };
  const localStorage = { getItem: () => null, setItem() {} };
  const window = {
    location: { pathname: '/pages/search.html', search: '' }, localStorage, innerHeight: 900,
    sessionStorage: { getItem: (key) => key === 'hyt_token' ? 'test-session' : null },
    addEventListener() {},
  };
  const fetch = async (url, options) => {
    if (url === '/api/v1/people?q=de') {
      assert.equal(options.headers.Authorization, 'Bearer test-session');
      return reply();
    }
    return { ok: true, json: async () => [] };
  };
  const context = vm.createContext({ window, document, localStorage, fetch, URLSearchParams, console, Promise, setInterval() {}, setTimeout() {} });
  vm.runInContext(store, context, { filename: 'catalog-store.js' });
  vm.runInContext(page, context, { filename: 'search.html' });
  window.HYT_CATALOG.getAllCourses = () => [];
  window.HYT_CATALOG.getAllOpportunities = () => [];
  window.HYT_SEARCH.searchAndRank = () => [];
  window.HYT_SEARCH.searchWithSuggestion = () => ({ items: [] });
  window.HYT_SEARCH.suggestCorrection = () => null;
  return { context, window, input, dropdown, results };
}

const response = (status, body) => ({ status, ok: status < 300, json: async () => body });
const empty = 'No one by that name';
const full = 'People search needs the full version of the site.';
const error = 'Could not search for people. Try again.';

for (const [name, reply, expected] of [
  ['HTTP 501', () => response(501, { people: [] }), full],
  ['HTTP 503', () => response(503, { people: [] }), error],
  ['network rejection', () => Promise.reject(new Error('offline')), error],
  ['malformed success', () => response(200, {}), error],
  ['invalid JSON', () => ({ ok: true, json: () => Promise.reject(new SyntaxError('bad JSON')) }), error],
  ['HTTP 200 empty', () => response(200, { people: [] }), empty],
  ['HTTP 200 match', () => response(200, { people: [{ id: 'student', name: 'Demo Student' }] }), 'Demo Student'],
]) {
  test(`both People surfaces render the right state for ${name}`, async () => {
    const { context, window, input, dropdown, results } = harness(reply);
    await window.HYT_PROVIDER_SEARCH.load();
    window.HYT_TOPBAR_SEARCH.mount({ hydrateOnFocus: false, hytMobileMirror: true });
    input.input();
    vm.runInContext('runUnifiedSearch()', context);
    await new Promise(setImmediate);

    for (const container of [dropdown, results]) {
      const html = container.people.innerHTML;
      assert.ok(html.includes(expected), html);
      assert.equal(html.includes(empty), expected === empty, html);
      assert.equal(html.includes(full), expected === full, html);
      assert.ok(!html.includes('Searching for people'), html);
      assert.doesNotMatch(html, /data-message-id|role="button"|>Message</);
    }
  });
}

// Search uses the shared card: an unknown-region bucket belongs in the filter, not on a card.
test('cards and internship details omit unrecorded regions without hiding real places or levels', () => {
  const { context, window } = harness(() => response(200, { people: [] }));
  const details = read('pages/details.html');
  const detailTiles = details.slice(details.indexOf('        function detailTiles('), details.indexOf('        function openReportIssueModal('));
  vm.runInContext('const LBL = { language: () => "" };\n' + detailTiles, context);
  const card = (region) => window.HYT_CARDS.renderUnifiedCard({ id: 'course', title: 'Test course', region, level: 'Intermediate' });
  const tile = (region) => vm.runInContext(`detailTiles({ region: ${JSON.stringify(region)} }, 'internship').find(row => row[0] === 'Region')?.[1]`, context);
  for (const value of ['', 'Other', 'Other / Not Recorded', 'Not recorded']) {
    assert.ok(!card(value).includes('hyt-tag-pill'), value);
    assert.match(card(value), /Level:<\/strong> Intermediate/);
    assert.equal(tile(value), undefined);
  }
  assert.match(card('Egypt'), /hyt-tag-pill">Egypt<\/span>/);
  assert.equal(tile('Egypt'), 'Egypt');
});
