'use strict';
/*
 * What the card's controls are, and where the first press goes.
 *
 * The owner's pass of 12 Dec: pressing Apply or View on a card left the site before the reader had
 * seen what they were applying to, and could land them on a dead employer page. So the card's
 * primary control went to the details page and the off-site address became a deliberate second
 * press. A posting the collector marked stale - its own page answered 404 or 410 - still offers
 * nothing off-site.
 *
 * The owner's pass of 13 Dec changed the shape of that: he asked for no button that says "View
 * details" anywhere on the card, and for the primary control to name what it visits - "Visit
 * course", "Visit internship", "Visit job". So the record's page is now the labelled icon
 * (`.hyt-details-btn`, the ⓘ beside Save), which is a real control with a name, and the primary
 * button is the off-site visit. Both routes are still on every face; neither is hidden.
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

test('a course card offers the record page and the provider, and no View details button', () => {
  const window = harness();
  /* A record that carries detail: the card draws its details control only when the page behind it
     holds something the card does not, so a bare fixture would test the gate rather than the control. */
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'course-1', title: 'CCNA: Introduction to Networks', provider: 'Cisco',
    description: 'A course that teaches networking from the first packet to a routed network.',
    enrollmentUrl: 'https://www.netacad.com/courses/networking/ccna-introduction-networks',
  }, 'course');
  const list = anchors(html);
  const details = list.find((a) => a.href.includes('details.html?type=course') && /hyt-details-btn/.test(a.tag));
  assert.ok(details, 'the card carries a labelled details control: ' + html.slice(0, 400));
  assert.match(details.tag, /aria-label="Open the course page: /, 'and it says where it goes: ' + details.tag);
  const external = list.find((a) => a.href.startsWith('https://www.netacad.com'));
  assert.ok(external, 'the provider is still one press away: ' + html.slice(0, 400));
  assert.match(external.tag, /btn-primary/, 'the provider visit is the primary control now: ' + external.tag);
  assert.match(external.tag, /Visit course/, 'and it names the record it visits: ' + external.tag);
  assert.ok(/target="_blank"/.test(external.tag) && /rel="noopener noreferrer"/.test(external.tag), external.tag);
  assert.ok(!/View details/i.test(html), 'no button on the card says View details: ' + html.slice(0, 400));
  /* The control has to land on the record, not merely exist: this is the fault the owner hit - he
     pressed through and found a page that was not about the record. The href carries the record's
     own type and id, details.html reads them, and the id is a row the shipped catalogue holds. */
  assert.match(details.href, /details\.html\?type=course&id=course-1$/, 'the control names the record it opens: ' + details.href);
  const detailsPage = fs.readFileSync(path.resolve(__dirname, '../frontend/pages/details.html'), 'utf8');
  assert.ok(/URLSearchParams|location\.search/.test(detailsPage), 'details.html reads the query it is given');
  const catalogue = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../frontend/data/courses-catalog.json'), 'utf8'));
  const rows = Array.isArray(catalogue) ? catalogue : (catalogue.courses || catalogue.rows || []);
  assert.ok(rows.some((r) => r.id === 'course-ai-02'), 'the shipped catalogue still answers for a course id');
});

test('a record with nothing beyond its title offers no details control, and its title still opens the record page', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({ id: 'course-bare', title: 'Bare Record', provider: 'Nobody' }, 'course');
  const list = anchors(html);
  /* The gate, stated out loud: a button that opens a page holding nothing is worse than no button. */
  assert.equal(list.filter((a) => /hyt-details-btn/.test(a.tag)).length, 0, 'no details control on a record with nothing to show');
  const title = list.find((a) => /hyt-card-title/.test(html.slice(0, html.indexOf(a.tag)) .slice(-200)) || a.href.includes('details.html?type=course'));
  assert.ok(list.some((a) => a.href.includes('details.html?type=course&id=course-bare')), 'the title still opens the record page');
});

test('a job card offers the posting and the employer, and no View details button', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-1', title: 'Junior Data Analyst', company: 'Microsoft',
    description: 'Work with the analytics team on the reports the business runs on.',
    apply_url: 'https://jobs.example.test/apply/1',
  }, 'job');
  const list = anchors(html);
  const details = list.find((a) => a.href.includes('details.html?type=job') && /hyt-details-btn/.test(a.tag));
  assert.ok(details, 'the card carries a labelled details control: ' + html.slice(0, 400));
  assert.match(details.tag, /aria-label="Open the posting: /, 'and it says where it goes: ' + details.tag);
  const external = list.find((a) => a.href === 'https://jobs.example.test/apply/1');
  assert.ok(external, 'the employer is still one press away: ' + html.slice(0, 400));
  assert.match(external.tag, /Visit job/, 'and the primary names the record it visits: ' + external.tag);
  assert.ok(!/View details/i.test(html), 'no button on the card says View details: ' + html.slice(0, 400));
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
test('each card face offers exactly one details control', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-4', title: 'Backend Engineer', company: 'Acme',
    description: 'Build the services behind the product, in a team of six.',
    apply_url: 'https://jobs.example.test/apply/4',
  }, 'job');
  /* The small info icon is a pointer target out of the tab order, not a second primary control:
     it is what tests/opportunity-link-label.spec.ts holds on the card, so only the primary
     buttons are counted here - one per face. */
  const buttons = anchors(html).filter((a) => a.href.includes('details.html?type=job') && /hyt-details-btn/.test(a.tag));
  assert.equal(buttons.length, 2, 'one details control on the front face and one on the back: ' + buttons.map((a) => a.tag).join(' | '));
  for (const button of buttons) assert.match(button.tag, /aria-label="Open the posting: /, 'each is labelled: ' + button.tag);
  const primaries = anchors(html).filter((a) => a.href.includes('details.html?type=job') && /btn-primary/.test(a.tag));
  assert.equal(primaries.length, 0, 'no primary button goes to the record page: ' + primaries.map((a) => a.tag).join(' | '));
});

/* The turn-over control is no longer a visible pill. Pressing the card body turns it, which the
   owner says plainly, and he asked for the pill to go. The control stays in the document as an
   off-screen stop so a keyboard reader, who has no press, can still turn the card; it says what it
   does in its label and in its accessible name, and it is never a route to the record page. */
test('the turn-over control is off screen, still says what it does, and never says Details', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({ id: 'course-2', title: 'Machine Learning', provider: 'IBM' }, 'course');
  const trigger = /<button[^>]*class="hyt-flip-trigger[^"]*"[^>]*>([\s\S]*?)<\/button>/.exec(html);
  assert.ok(trigger, 'the card has a turn-over control: ' + html.slice(0, 300));
  assert.match(trigger[0], /hyt-flip-trigger--sr/, 'it is the off-screen control, not a pill: ' + trigger[0]);
  assert.ok(!/hyt-flip-trigger--labeled/.test(html), 'no visible Flip pill is rendered');
  assert.match(trigger[1], /Turn the card over/, 'the control says what it does: ' + trigger[1]);
  assert.ok(!/Details/i.test(trigger[1]), 'and never says Details: ' + trigger[1]);
  assert.match(trigger[0], /aria-label="Turn the card over for the rest of its facts"/);
  assert.match(trigger[0], /title="Turn the card over for the rest of its facts"/);
});
