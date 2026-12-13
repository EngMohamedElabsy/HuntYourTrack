'use strict';
/*
 * The first press on a card opens the details page, not the employer's site.
 *
 * The owner's pass of 12 Dec: pressing Apply or View on a card left the site before the reader had
 * seen what they were applying to, and could land them on a dead employer page. So the card's
 * primary control goes to the details page, the off-site address is a deliberate second press, and
 * a posting the collector marked stale - its own page answered 404 or 410 - offers no second press
 * at all.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = fs.readFileSync(path.resolve(__dirname, '../frontend/js/catalog-store.js'), 'utf8');
const identity = fs.readFileSync(path.resolve(__dirname, '../frontend/js/job-identity.js'), 'utf8');

function harness() {
  const document = {
    readyState: 'complete', addEventListener() {}, querySelectorAll: () => [], querySelector: () => null,
    getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }),
    body: { appendChild() {} },
  };
  const localStorage = { getItem: () => null, setItem() {} };
  const window = {
    location: { pathname: '/pages/search.html', search: '' }, localStorage, innerHeight: 900,
    sessionStorage: { getItem: () => null, setItem() {} }, addEventListener() {},
    setTimeout() {}, clearTimeout() {},
  };
  const context = vm.createContext({ window, document, localStorage, sessionStorage: window.sessionStorage, fetch: async () => ({ ok: true, json: async () => [] }), URLSearchParams, console, Promise, setInterval() {}, setTimeout() {}, clearTimeout() {} });
  vm.runInContext(identity, context, { filename: 'job-identity.js' });
  vm.runInContext(store, context, { filename: 'catalog-store.js' });
  return window;
}

/* Every anchor in the card, so a test can say which one the first press lands on rather than
   trusting the order the markup happens to be written in. */
function anchors(html) {
  return [...String(html).matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>/g)].map((m) => ({ href: m[1], tag: m[0] }));
}

test('a course card opens the details page first, and the provider second', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'course-1', title: 'CCNA: Introduction to Networks', provider: 'Cisco',
    enrollmentUrl: 'https://www.netacad.com/courses/networking/ccna-introduction-networks',
  }, 'course');
  const list = anchors(html);
  const details = list.find((a) => a.href.includes('details.html?type=course') && /btn-primary/.test(a.tag));
  assert.ok(details, 'the card has a details button: ' + html.slice(0, 400));
  assert.ok(/btn-primary/.test(details.tag), 'the details route is the primary control: ' + details.tag);
  const external = list.find((a) => a.href.startsWith('https://www.netacad.com'));
  assert.ok(external, 'the provider is still one press away: ' + html.slice(0, 400));
  assert.ok(!/btn-primary/.test(external.tag), 'the off-site route is not the primary control: ' + external.tag);
  assert.ok(/target="_blank"/.test(external.tag) && /rel="noopener noreferrer"/.test(external.tag), external.tag);
});

test('a job card opens the details page first, and the employer second', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-1', title: 'Junior Data Analyst', company: 'Microsoft',
    apply_url: 'https://jobs.example.test/apply/1',
  }, 'job');
  const list = anchors(html);
  const details = list.find((a) => a.href.includes('details.html?type=job') && /btn-primary/.test(a.tag));
  assert.ok(details, 'the details button leads: ' + html.slice(0, 400));
  const external = list.find((a) => a.href === 'https://jobs.example.test/apply/1');
  assert.ok(external && !/btn-primary/.test(external.tag), 'the employer is the second press: ' + html.slice(0, 400));
});

/* The dead-link case: a posting whose own page answered 404 or 410 is marked stale by the
   collector, and a reader must not be sent to it from the card at all. */
test('a stale posting offers the details page and nothing off-site', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-2', title: 'Closed role', company: 'AECOM',
    apply_url: 'https://jobs.example.test/apply/2', stale: true,
  }, 'job');
  assert.ok(!anchors(html).some((a) => a.href === 'https://jobs.example.test/apply/2'), 'a stale posting is not offered: ' + html.slice(0, 400));
  assert.ok(anchors(html).some((a) => a.href.includes('details.html?type=job')), 'the details route is still there');
});

test('a posting with no apply address offers the details page alone', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({ id: 'job-3', title: 'Demo posting', company: 'Microsoft' }, 'job');
  const external = anchors(html).filter((a) => /^https?:/i.test(a.href));
  assert.equal(external.length, 0, 'nothing off-site to press: ' + html.slice(0, 400));
  assert.ok(anchors(html).some((a) => a.href.includes('details.html?type=job')));
});

/* One details control per card face. The action row carries three things - the details button, the
   employer's page, and Save - and no second details button hiding among them. The picture and the
   title stay links, as they are on every card on the site; they are not a third control. */
test('each card face offers exactly one details button', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-4', title: 'Backend Engineer', company: 'Acme',
    apply_url: 'https://jobs.example.test/apply/4',
  }, 'job');
  /* The small info icon is a pointer target out of the tab order, not a second primary control:
     it is what tests/opportunity-link-label.spec.ts holds on the card, so only the primary
     buttons are counted here - one per face. */
  const buttons = anchors(html).filter((a) => a.href.includes('details.html?type=job') && /btn-primary/.test(a.tag));
  assert.equal(buttons.length, 2, 'one primary details control on the front face and one on the back: ' + buttons.map((a) => a.tag).join(' | '));
  for (const button of buttons) assert.ok(/style="flex:1/.test(button.tag), 'each is the face own main control: ' + button.tag);
});

/* The turn-over control says what it does, not where it goes. A visible "Details" label under the
   "View details" button read as a second route to the same page; the words now live in its title
   and aria-label, and the button is an icon. */
test('the turn-over control carries no visible Details label', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({ id: 'course-2', title: 'Machine Learning', provider: 'IBM' }, 'course');
  const trigger = /<button[^>]*class="hyt-flip-trigger"[^>]*>([\s\S]*?)<\/button>/.exec(html);
  assert.ok(trigger, 'the card has a turn-over control: ' + html.slice(0, 300));
  assert.ok(!/hyt-flip-label/.test(trigger[1]), 'the control carries no visible label: ' + trigger[1]);
  assert.match(trigger[0], /aria-label="Turn the card over for more facts"/);
  assert.match(trigger[0], /title="Turn the card over for more facts"/);
});
