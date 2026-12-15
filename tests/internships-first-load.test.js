'use strict';
/* The internships page gives up on its first read, and a reload is not a fix.
 *
 * Measured on the deployed build on 2026-12-12, fresh session, cold cache: /pages/internships.html
 * ended on its own sentence - "The internships list did not answer. Reload the page to try again."
 * - with an empty grid and an empty count line, and the reload it asked for then drew 18 cards and
 * "Showing 1-18 of 310 internships & programs". The data was never missing: the page wrapped its
 * one read in one 10s deadline, and a cold cache or a slow link spent it. Telling the reader to
 * reload is the expensive half of the bug, because the reload downloads the page again.
 *
 * This drives the shipped OpportunitiesManager in a VM over a stubbed fetch, so the retry, the
 * deadline and the "nothing honest to draw" decision are the code the browser runs, not a copy of
 * it. The page's own wiring is held by source assertions: a page cannot be run here, and the two
 * things that regressed are visible in its text.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const MODULE = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'opportunities.js'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'internships.html'), 'utf8');
const SENTENCE = 'The internships list did not answer. Reload the page to try again.';

const ROWS = [
  { id: 'opp-a', title: 'A', orgName: 'Org A', type: 'internship', endDate: '2099-01-01' },
  { id: 'opp-b', title: 'B', orgName: 'Org B', type: 'internship', endDate: '2099-01-01' },
];

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; },
  };
}

class FakeCustomEvent {
  constructor(type, options) { this.type = type; this.detail = options && options.detail; }
}

/* One context per case. `answer(n)` returns a promise for the n-th read of the data file (1-based),
   so a case can fail once, answer late, or never answer at all. */
function loadManager(answer) {
  const store = makeStorage();
  const win = {
    location: { pathname: '/pages/internships.html', href: 'https://example.test/pages/internships.html' },
    dispatchEvent: () => true,
    addEventListener: () => {},
    localStorage: store,
  };
  const context = vm.createContext({
    window: win,
    document: { getElementById: () => null, addEventListener: () => {} },
    localStorage: store,
    fetch: (url) => answer(calls += 1, url),
    CustomEvent: FakeCustomEvent,
    JSON, Promise, Date, Math, String, Number, Boolean, Object, Array, RegExp, Error,
    setTimeout, clearTimeout, console,
  });
  let calls = 0;
  vm.runInContext(MODULE, context, { filename: 'opportunities.js' });
  assert.ok(vm.runInContext('typeof window.hytOpportunities', context) === 'object',
    'loading the module still publishes the manager the pages use');
  /* The module starts its own read as it loads; this test counts the reads ensureLoaded makes. */
  calls = 0;
  return {
    run: (code) => vm.runInContext(code, context),
    readCount: () => calls,
    reset: () => { calls = 0; },
  };
}

const ok = (rows) => Promise.resolve({ ok: true, json: () => Promise.resolve(rows) });
const dead = () => Promise.reject(new Error('net::ERR_CONNECTION_RESET'));

test('one dropped read is retried, and the list still lands', async () => {
  const m = loadManager((n) => (n === 1 ? dead() : ok(ROWS)));
  const read = await m.run('window.hytOpportunities.ensureLoaded({ attempts: 3, attemptTimeoutMs: 500, backoffMs: 10 })');
  assert.strictEqual(m.readCount(), 2, 'the second attempt is the retry');
  assert.strictEqual(read.ok, true, 'the caller is told the list arrived');
  assert.strictEqual(read.count, 2);
  assert.strictEqual(m.run('window.hytOpportunities.getAll().length'), 2,
    'the retried read is applied to the list the page draws from');
});

test('a read slower than one deadline still lands on the next attempt', async () => {
  /* This is the measured failure: the file answers, just after the page's patience ran out. */
  const m = loadManager((n) => new Promise((resolve) => {
    setTimeout(() => resolve({ ok: true, json: () => Promise.resolve(ROWS) }), n === 1 ? 400 : 20);
  }));
  const started = Date.now();
  const read = await m.run('window.hytOpportunities.ensureLoaded({ attempts: 3, attemptTimeoutMs: 250, backoffMs: 10 })');
  assert.strictEqual(read.ok, true);
  assert.strictEqual(m.readCount(), 2, 'the first attempt timed out and the second answered');
  assert.ok(Date.now() - started < 2000, 'the page waits, it does not hang');
  assert.strictEqual(m.run('window.hytOpportunities.getAll().length'), 2);
});

test('a read that never answers ends in the page\u2019s sentence, after every attempt', async () => {
  const m = loadManager(() => dead());
  await assert.rejects(
    m.run('window.hytOpportunities.ensureLoaded({ attempts: 3, attemptTimeoutMs: 250, backoffMs: 10 })'),
    /opportunities\.json/,
    'the rejection carries the file name so the page can say which read failed',
  );
  assert.strictEqual(m.readCount(), 3, 'three attempts, not one');
});

test('while it is still retrying, the page is told, so the grid is never silently empty', async () => {
  /* tests/held-read-pages.spec.ts holds data/opportunities.json open and fails any page that leaves
     its container empty and says nothing about why. A retry that keeps quiet for three attempts is
     exactly that state, so the caller is told about each failed attempt as it happens. */
  const m = loadManager(() => dead());
  m.run('window.__seen = []; window.hytOpportunities.ensureLoaded({ attempts: 3, attemptTimeoutMs: 250, backoffMs: 10, onAttempt: function (attempt, err, attempts) { window.__seen.push(attempt + "/" + attempts); } }).catch(function () {});');
  await new Promise((resolve) => setTimeout(resolve, 900));
  assert.strictEqual(JSON.stringify(m.run('window.__seen.slice()')), JSON.stringify(['1/3', '2/3']),
    'every attempt but the last one reports itself, and the last one is the page\u2019s sentence');
});

test('a stored list is not thrown away when the read is dead', async () => {
  const m = loadManager(() => dead());
  m.run(`window.hytOpportunities.opportunities = ${JSON.stringify(ROWS)};
         window.hytOpportunities.fromStored = true;`);
  const read = await m.run('window.hytOpportunities.ensureLoaded({ attempts: 3, attemptTimeoutMs: 250, backoffMs: 10 })');
  assert.strictEqual(read.ok, true, 'an earlier visit\u2019s list is still a list to draw');
  assert.strictEqual(m.readCount(), 1, 'and there is nothing to retry for');
  assert.strictEqual(m.run('window.hytOpportunities.getAll().length'), 2);
});

test('the page asks for the list with retries instead of one deadline', () => {
  assert.match(PAGE, /hytOpportunities\.ensureLoaded\(\s*\{[^}]*attempts:\s*[2-9]/,
    'the first load asks for more than one attempt');
  assert.ok(!/withDeadline\(\s*window\.hytOpportunities\.syncFromBackend\(\)/.test(PAGE),
    'the single 10s deadline around one read is gone');
  const ask = PAGE.indexOf('ensureLoaded(');
  const sentence = PAGE.indexOf(SENTENCE);
  const caught = PAGE.indexOf('} catch (err) {', ask);
  assert.ok(ask > -1 && sentence > -1, 'the page still asks for the list and still has its sentence');
  assert.ok(caught > ask && caught < sentence,
    'the sentence is what is left after every attempt, not the first answer');
});

test('the page says it is still trying instead of leaving the grid empty', () => {
  assert.match(PAGE, /onAttempt:\s*paintOppRetrying/, 'the page is told about a failed attempt');
  assert.match(PAGE, /function paintOppRetrying/, 'and it has something to say about it');
  const notice = PAGE.slice(PAGE.indexOf('function paintOppRetrying'), PAGE.indexOf('function paintOppList'));
  assert.match(notice, /did not answer yet/, 'the sentence names what is happening rather than saying "loading"');
  assert.match(notice, /grid\.children\.length > 0/, 'and it never overwrites a list that is already drawn');
});

test('a list that lands after the page has drawn its answer still paints', () => {
  assert.match(PAGE, /addEventListener\('hyt:opportunitiesUpdated'/,
    'the page listens for the list arriving late');
  /* paintOppList now takes no argument: the page draws from the stream's own position rather than
     a page number, so the call is paintOppList() inside the listener. The behaviour the assertion
     is for is unchanged - a list that lands late still repaints the grid - and the length guard
     that decides whether a repaint is needed is asserted with it. */
  assert.match(PAGE, /paintOppList\(\)/,
    'and repaints the grid it owns when the list arrives late');
  assert.match(PAGE, /now === oppPaintedFrom/,
    'only when the list it would draw is different from the one already painted');
});
