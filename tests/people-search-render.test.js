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

/* Five different facts, and a reader has to be able to tell them apart: a build without the
   feature, a server that is down for now, a request that never reached a server, an answer that
   arrived but could not be read, and a directory with nobody in it. The two unreadable answers
   below are the same fact, so they are the one pair allowed to print the same sentence. */
const STATES = [
  { name: 'HTTP 501', fact: 'not available on this build', reply: () => response(501, { people: [] }), says: 'needs the full version of the site' },
  { name: 'HTTP 503', fact: 'temporarily unavailable', reply: () => response(503, { people: [] }), says: 'temporarily unavailable' },
  { name: 'network rejection', fact: 'the read did not come back', reply: () => Promise.reject(new Error('offline')), says: 'could not reach the server' },
  { name: 'malformed success', fact: 'the answer was malformed', reply: () => response(200, {}), says: 'answer could not be read' },
  { name: 'invalid JSON', fact: 'the answer was malformed', reply: () => ({ ok: true, json: () => Promise.reject(new SyntaxError('bad JSON')) }), says: 'answer could not be read' },
  { name: 'HTTP 200 empty', fact: 'nothing published yet', reply: () => response(200, { people: [] }), says: 'No one by that name' },
];

async function rendered(reply) {
  const { context, window, input, dropdown, results } = harness(reply);
  await window.HYT_PROVIDER_SEARCH.load();
  window.HYT_TOPBAR_SEARCH.mount({ hydrateOnFocus: false, hytMobileMirror: true });
  input.input();
  vm.runInContext('runUnifiedSearch()', context);
  await new Promise(setImmediate);
  return [dropdown.people.innerHTML, results.people.innerHTML];
}

for (const state of STATES) {
  test(`both People surfaces say ${state.fact} for ${state.name}`, async () => {
    const surfaces = await rendered(state.reply);
    for (const html of surfaces) {
      assert.ok(html.includes(state.says), html);
      /* Every other fact stays out of this answer: a page that says two things at once is a page
         that has not decided which one is true. */
      for (const other of STATES) {
        if (other.fact === state.fact) continue;
        assert.ok(!html.includes(other.says), `${state.name} also read as ${other.fact}: ${html}`);
      }
      assert.ok(!html.includes('Searching for people'), html);
      assert.doesNotMatch(html, /data-message-id|role="button"|>Message</);
    }
  });
}

test('the five people-search facts read as five different sentences', () => {
  const facts = [...new Set(STATES.map((state) => state.fact))];
  assert.equal(facts.length, 5, 'the states above have to describe five facts');
  const sentences = new Map();
  for (const state of STATES) {
    if (!sentences.has(state.fact)) sentences.set(state.fact, new Set());
    sentences.get(state.fact).add(state.says);
  }
  for (const [fact, set] of sentences) assert.equal(set.size, 1, `${fact} is described two ways`);
  const oneEach = [...sentences.values()].map((set) => [...set][0]);
  assert.equal(new Set(oneEach).size, 5, 'two facts share a sentence, so a reader cannot tell them apart');
});

test('a match prints the person and none of the five sentences', async () => {
  const surfaces = await rendered(() => response(200, { people: [{ id: 'student', name: 'Demo Student' }] }));
  for (const html of surfaces) {
    assert.ok(html.includes('Demo Student'), html);
    for (const state of STATES) assert.ok(!html.includes(state.says), `${state.fact} leaked into a match: ${html}`);
    assert.ok(!html.includes('Searching for people'), html);
  }
});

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
