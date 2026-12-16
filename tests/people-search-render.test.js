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
        this.html = html;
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

/* The owner's rule is that a search returns accounts wherever it is run, not only on the tab a
   previous pass happened to allow. A reader who narrowed to Jobs has not said they stopped looking
   for people, so the section has to survive every tab. */
for (const tab of ['all', 'courses', 'internships', 'jobs', 'orgs']) {
  test(`the results page shows people on the ${tab} tab`, async () => {
    const { context, window, results } = harness(() => response(200, { people: [{ id: 'student', name: 'Demo Student', role: 'student' }] }));
    await window.HYT_PROVIDER_SEARCH.load();
    vm.runInContext(`setSearchTab(${JSON.stringify(tab)})`, context);
    await new Promise(setImmediate);
    const slot = results.people;
    assert.ok(slot, `no people slot was drawn on the ${tab} tab`);
    assert.ok(slot.innerHTML.includes('Demo Student'), `${tab}: ${slot.innerHTML}`);
  });
}

/* The type is called Students, so it draws students. An employer under that heading is a promise
   the list does not keep, and it is the kind of thing a reader spots in a second. Employers do not
   become unreachable: the All tab and the header box still return every account. */
test('the Students type draws students and leaves every other account out', async () => {
  const { context, window, results } = harness(() => response(200, {
    people: [
      { id: 'a', name: 'Demo Student', role: 'student' },
      { id: 'b', name: 'Hiring Manager', role: 'employer', provider: 'Coursera' },
    ],
  }));
  await window.HYT_PROVIDER_SEARCH.load();
  vm.runInContext('setSearchTab("students")', context);
  await new Promise(setImmediate);
  const slot = results.people;
  assert.ok(slot, 'the Students type drew no people slot');
  assert.ok(slot.innerHTML.includes('Demo Student'), slot.innerHTML);
  assert.ok(!slot.innerHTML.includes('Hiring Manager'), `an employer was drawn under Students: ${slot.innerHTML}`);
  assert.ok(slot.innerHTML.includes('People (1)'), `the heading counts the cards it drew: ${slot.innerHTML}`);
});

test('a query that only matches an employer says so on the Students type instead of showing them', async () => {
  const { context, window, results } = harness(() => response(200, { people: [{ id: 'b', name: 'Hiring Manager', role: 'employer' }] }));
  await window.HYT_PROVIDER_SEARCH.load();
  vm.runInContext('setSearchTab("students")', context);
  await new Promise(setImmediate);
  const slot = results.people;
  assert.ok(slot, 'the Students type drew no people slot');
  assert.ok(slot.innerHTML.includes('No student by that name'), slot.innerHTML);
  assert.ok(!slot.innerHTML.includes('Hiring Manager'), slot.innerHTML);
});

test('a person row says which kind of account it is, and a provider says which provider', async () => {
  const people = [
    { id: 'a', name: 'Mariam Adel', role: 'student', faculty: 'computers-ai', department: 'Computer Science' },
    { id: 'b', name: 'Nadia Fahmy', role: 'employer', faculty: 'computers-ai', department: 'Talent Acquisition' },
    { id: 'c', name: 'Laila Mansour', role: 'provider', provider: 'Coursera' },
  ];
  const { window } = harness(() => response(200, { people }));
  assert.equal(window.HYT_PEOPLE.line(people[0]), 'Student \u00b7 computers-ai \u00b7 Computer Science');
  assert.equal(window.HYT_PEOPLE.line(people[1]), 'Employer \u00b7 Talent Acquisition');
  assert.equal(window.HYT_PEOPLE.line(people[2]), 'Provider \u00b7 Coursera');
  /* An account that arrives with no role at all still reads as something, never as "undefined". */
  assert.equal(window.HYT_PEOPLE.line({ name: 'No Role' }), 'Student');
});

/* A board's own search field is the same search as the header box's, so it answers the same way.
   The panel is drawn only when somebody matched: a query that names a course must not leave a
   sentence about people over a list of courses. */
function boardHarness(reply) {
  const input = { value: '', dataset: {}, addEventListener(name, fn) { this[name] = fn; } };
  const slot = {
    hidden: true,
    isConnected: true,
    innerHTML: '',
    querySelector(selector) {
      return selector === '.hyt-people-grid' && this.innerHTML.includes('hyt-people-grid') ? {} : null;
    },
  };
  const elements = { 'board-q': input, 'board-people': slot };
  const document = {
    readyState: 'complete', addEventListener() {}, querySelectorAll: () => [], querySelector: () => null,
    getElementById: (id) => elements[id] || null,
  };
  const localStorage = { getItem: () => null, setItem() {} };
  const window = {
    location: { pathname: '/pages/courses.html', search: '' }, localStorage, innerHeight: 900,
    sessionStorage: { getItem: (key) => (key === 'hyt_token' ? 'test-session' : null) },
    addEventListener() {}, setTimeout() {}, clearTimeout() {},
  };
  const fetch = async (url, options) => {
    if (url === '/api/v1/people?q=de' || url.startsWith('/api/v1/people?q=')) {
      assert.equal(options.headers.Authorization, 'Bearer test-session');
      return reply();
    }
    return { ok: true, json: async () => [] };
  };
  const context = vm.createContext({ window, document, localStorage, fetch, URLSearchParams, console, Promise, setInterval() {}, setTimeout() {} });
  vm.runInContext(store, context, { filename: 'catalog-store.js' });
  return { window, input, slot };
}

test('a board search field draws the people it finds, and hides the panel when it finds none', async () => {
  const hit = boardHarness(() => response(200, { people: [{ id: 'student', name: 'Demo Student', role: 'student', department: 'Computer Science' }] }));
  hit.window.HYT_PEOPLE.bind('board-q', 'board-people');
  assert.equal(hit.slot.hidden, true, 'an empty field draws no panel');
  hit.input.value = 'de';
  await hit.input.input();
  assert.equal(hit.slot.hidden, false);
  assert.ok(hit.slot.innerHTML.includes('Demo Student'), hit.slot.innerHTML);
  assert.ok(hit.slot.innerHTML.includes('Student \u00b7 Computer Science'), hit.slot.innerHTML);

  const miss = boardHarness(() => response(200, { people: [] }));
  miss.window.HYT_PEOPLE.bind('board-q', 'board-people');
  miss.input.value = 'python';
  await miss.input.input();
  assert.equal(miss.slot.hidden, true, 'a query nobody matches leaves no panel over the board');
  assert.equal(miss.slot.innerHTML, '');
});

test('a board binds its field once, and clears the panel when the query is cleared', async () => {
  const { window, input, slot } = boardHarness(() => response(200, { people: [{ id: 'student', name: 'Demo Student', role: 'student' }] }));
  window.HYT_PEOPLE.bind('board-q', 'board-people');
  window.HYT_PEOPLE.bind('board-q', 'board-people');
  input.value = 'de';
  await input.input();
  assert.ok(slot.innerHTML.includes('Demo Student'));
  input.value = '';
  await input.input();
  assert.equal(slot.hidden, true);
  assert.equal(slot.innerHTML, '');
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
    /* The level is a labelled field in the details page's facts grid now - the form the owner read
       this morning - not the old inline "Level: Intermediate" on the card. What this half of the
       test holds is that the level is still stated, under a label, wherever it prints. */
    assert.ok(/t\.push\(\['Level', item\.level\]\)/.test(details), 'the details facts grid carries the level as its own labelled field');

    assert.equal(tile(value), undefined);
  }
  /* The region left the card with the redesign: the credit line carries the person alone, because a
     card that named the provider beside them said it twice. A recorded region is stated once, in the
     details page's facts grid, which the next line holds. */
  assert.ok(!card('Egypt').includes('hyt-tag-pill'), 'the card carries no region pill');
  assert.equal(tile('Egypt'), 'Egypt');
});

/* The owner's question, as a test: a person is found by name, and the row shows the photo that
   account set - the account's own, not a copy search keeps. An account with no photo is drawn with
   its initials, so no row collapses into a bare name beside an empty slot. */
test('a person row draws the account photo, and initials when the account has none', () => {
  const { window } = harness(() => response(200, { people: [] }));
  const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const withPhoto = window.HYT_PEOPLE.cards([{ id: 'a', name: 'Mariam Adel', role: 'student', avatar: photo }]);
  assert.ok(withPhoto.includes('hyt-person-avatar'), withPhoto);
  assert.ok(withPhoto.includes('src="' + photo + '"'), 'the card carries the account photo: ' + withPhoto);
  assert.ok(!withPhoto.includes('>MA<'), 'a row with a photo does not also print initials: ' + withPhoto);

  const noPhoto = window.HYT_PEOPLE.cards([{ id: 'b', name: 'Mariam Adel', role: 'student', avatar: '' }]);
  assert.ok(noPhoto.includes('hyt-person-avatar'), noPhoto);
  assert.ok(noPhoto.includes('>MA<'), 'an account without a photo shows its initials: ' + noPhoto);
  assert.ok(!noPhoto.includes('<img'), 'an empty photo is not an <img>: ' + noPhoto);

  /* The dock's rule, on the same value: a value that is not a picture is not put in an <img src>. */
  const hostile = window.HYT_PEOPLE.cards([{ id: 'c', name: 'Nadia Fahmy', role: 'employer', avatar: 'javascript:alert(1)' }]);
  assert.ok(!hostile.includes('<img'), 'a value that is not a picture is not drawn as one: ' + hostile);
  assert.ok(hostile.includes('>NF<'), hostile);

  /* The shape a corrupted avatar actually takes: a data URL cut off mid-payload. It still looks
     like a data URL, so a rule that only checks the prefix would put it in an <img> and leave a
     broken image where the face should be. A base64 payload that does not divide into whole
     four-character groups was truncated, and the row falls back to initials. */
  const truncated = 'data:image/png;base64,' + photo.split(',')[1].slice(0, -1);
  assert.notEqual(truncated.split(',')[1].length % 4, 0, 'the fixture has to be a payload cut mid-group to prove anything');
  const cut = window.HYT_PEOPLE.cards([{ id: 'd', name: 'Mariam Adel', role: 'student', avatar: truncated }]);
  assert.ok(!cut.includes('<img'), 'a truncated data URL is not drawn as a picture: ' + cut);
  assert.ok(cut.includes('>MA<'), 'a truncated data URL falls back to initials: ' + cut);

  /* A whole payload still draws, so the length rule refuses damage rather than all data URLs. */
  const whole = window.HYT_PEOPLE.cards([{ id: 'e', name: 'Mariam Adel', role: 'student', avatar: photo }]);
  assert.equal(photo.split(',')[1].length % 4, 0);
  assert.ok(whole.includes('src="' + photo + '"'), whole);
});

test('the dropdown People row draws the same photo as the card', async () => {
  const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const [dropdownHtml] = await rendered(() => response(200, { people: [{ id: 'a', name: 'Mariam Adel', role: 'student', avatar: photo }] }));
  assert.ok(dropdownHtml.includes('hyt-person-avatar'), dropdownHtml);
  assert.ok(dropdownHtml.includes('src="' + photo + '"'), 'the dropdown row carries the photo too: ' + dropdownHtml);
  assert.ok(dropdownHtml.includes('PERSON'), 'the row still says which kind of thing it is: ' + dropdownHtml);
});

/* The see-all line offers the reader's own search. It used to offer the correction instead, so a
   box that read "mariam" said "See all results for martial" - a different question, silently. */
test('the see-all line carries the words the reader typed, not the correction', async () => {
  const { context, window, input, dropdown } = harness(() => response(200, { people: [] }));
  await window.HYT_PROVIDER_SEARCH.load();
  window.HYT_TOPBAR_SEARCH.mount({ hydrateOnFocus: false, hytMobileMirror: true });
  window.HYT_SEARCH.suggestCorrection = () => 'martial';
  input.value = 'mariam';
  input.input();
  vm.runInContext('runUnifiedSearch()', context);
  await new Promise(setImmediate);
  const html = dropdown.html;
  assert.ok(html.includes('See all results for "mariam"'), html);
  assert.ok(!html.includes('See all results for "martial"'), 'the correction is offered on its chip, not as the question: ' + html);
  assert.ok(html.includes('data-sd-apply="martial"'), 'the correction is still offered: ' + html);
});

/* The chip's size has to survive a surface that did not get the stylesheet: the picture carries
   width and height of its own, so a photo can never draw at its natural size inside a row. */
test('the person photo cannot draw larger than its chip', () => {
  const { window } = harness(() => response(200, { people: [] }));
  const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const dropdown = window.HYT_PEOPLE.avatar({ name: 'Mariam Adel', avatar: photo }, true);
  assert.match(dropdown, /<img[^>]*width="26"[^>]*height="26"/, 'the dropdown chip pins the picture to 26: ' + dropdown);
  const card = window.HYT_PEOPLE.avatar({ name: 'Mariam Adel', avatar: photo }, false);
  assert.match(card, /<img[^>]*width="36"[^>]*height="36"/, 'the card chip pins the picture to 36: ' + card);

  /* And the sheet clips whatever is inside the chip, so an oversized picture cannot spill. */
  const sheet = read('css/screens.css');
  const block = /\.hyt-person-avatar \{([\s\S]*?)\}/.exec(sheet);
  assert.ok(block, 'the chip has a rule in screens.css');
  assert.match(block[1], /overflow: hidden/, 'the chip clips its contents');
  assert.match(block[1], /flex: 0 0 auto/, 'the chip never grows to fit the picture');
  assert.match(sheet, /\.hyt-sd-item \.hyt-person-avatar \{ flex: 0 0 26px; \}/, 'the dropdown row pins the chip width');
});
