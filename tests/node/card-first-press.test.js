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
 * course", "Visit internship", "Visit job". So the record's page became the labelled icon
 * (`.hyt-details-btn`, the ⓘ beside Save) and the primary button was the off-site visit.
 *
 * The owner's instruction of 22 Dec (#2939) reversed that second half, and this file follows the
 * current rule, not the 13 Dec one: the card's foot opens the record again and says "View details
 * →", and the provider's own page is offered inside the record ("View the course →" for a
 * course, "Apply on partner site →" for a job). Nothing off-site is on the card face, so a
 * reader cannot leave the site before seeing what they are looking at. The title, the ⓘ and the
 * primary all open the record; only the primary is counted as the face's details control.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/js/catalog-store.js'), 'utf8');
const identity = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/js/job-identity.js'), 'utf8');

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

test('a course card opens the record, and the provider is offered inside the record', () => {
  const window = harness();
  /* A record that carries detail: the card draws its controls only when the page behind them holds
     something the card does not, so a bare fixture would test the gate rather than the control. */
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'course-1', title: 'CCNA: Introduction to Networks', provider: 'Cisco',
    description: 'A course that teaches networking from the first packet to a routed network.',
    enrollmentUrl: 'https://www.netacad.com/courses/networking/ccna-introduction-networks',
  }, 'course');
  const list = anchors(html);
  const decode = (v) => String(v).replace(/&amp;/g, '&');
  /* The rule since 22 Dec (#2939): the primary control opens the record and says so, and the
     provider's page is one press further on, inside the record. This is the fault the owner hit on
     12 Dec put the other way round - a reader who left for the provider had never seen the record. */
  const primary = list.find((a) => /hyt-card-primary/.test(a.tag));
  assert.ok(primary, 'the card carries a primary control: ' + html.slice(0, 400));
  assert.match(primary.tag, /btn-primary/, primary.tag);
  /* 23 December, later the same day: the owner settled the words by destination. A control whose
     href is the record says "View details →"; one that leaves the site says "Visit the course /
     internship / job ↗". The earlier shape named the kind on the record's own button, which is how
     the label came to name a destination it did not go to. The assertion keeps its grip on the
     fact that matters: the words describe where the press goes. */
  assert.match(primary.tag, /View details/, 'and it says what it does: ' + primary.tag);
  assert.match(decode(primary.href), /details\.html\?type=course&id=course-1$/, 'the primary names the record it opens: ' + primary.href);
  assert.ok(!list.some((a) => /^https?:/i.test(a.href)), 'nothing off-site is on the card: ' + list.map((a) => a.href).join(' | '));
  /* The provider visit is inside the record, and it is the record's own enrollment address. */
  const detailsPage = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/pages/details.html'), 'utf8');
  assert.ok(/View the course/.test(detailsPage), 'the record offers the provider visit: View the course');
  assert.ok(/item\.enrollmentUrl/.test(detailsPage), 'and the address it opens is the record\'s own enrollment address');
  const catalogue = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '../frontend/data/courses-catalog.json'), 'utf8'));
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

test('a job card opens the record, and the employer is offered inside the record', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-1', title: 'Junior Data Analyst', company: 'Microsoft',
    description: 'Work with the analytics team on the reports the business runs on.',
    apply_url: 'https://jobs.example.test/apply/1',
  }, 'job');
  const list = anchors(html);
  const decode = (v) => String(v).replace(/&amp;/g, '&');
  const primary = list.find((a) => /hyt-card-primary/.test(a.tag));
  assert.ok(primary, 'the card carries a primary control: ' + html.slice(0, 400));
  /* the same rule as the course card: the record's own control says "View details →" (23 Dec) */
  assert.match(primary.tag, /View details/, 'the primary says what it does: ' + primary.tag);
  /* A job's record id is its posting address, so the record page can find the row the card is about. */
  assert.match(decode(primary.href), /details\.html\?type=job&id=https%3A%2F%2Fjobs\.example\.test%2Fapply%2F1$/, 'the primary names the posting it opens: ' + primary.href);
  assert.ok(!list.some((a) => /^https?:/i.test(a.href)), 'nothing off-site is on the card: ' + list.map((a) => a.href).join(' | '));
  /* The employer's page is inside the record, which is where the card sends the reader. */
  const detailsPage = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/pages/details.html'), 'utf8');
  assert.ok(/Apply on partner site/.test(detailsPage), 'the record offers the employer\'s page: Apply on partner site');
  assert.ok(/item\.applyUrl/.test(detailsPage), 'and it opens the posting\'s own apply address');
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
  /* One details control per face, and since 22 Dec (#2939) that control is the primary button that
     says "View details →" and opens the record. Since 23 Dec the ⓘ beside Save is gone as well: it
     was a third route to a page the title and that button already open, one icon apart from the
     control that leaves the site, and the owner's audit removed it on every card in the product. */
  const primaries = anchors(html).filter((a) => a.href.includes('details.html?type=job') && /hyt-card-primary/.test(a.tag));
  assert.equal(primaries.length, 2, 'one details control on the front face and one on the back: ' + primaries.map((a) => a.tag).join(' | '));
  assert.ok(primaries.every((a) => /View details/.test(a.tag)), 'both say what they do: ' + primaries.map((a) => a.tag).join(' | '));
  const offsite = anchors(html).filter((a) => /^https?:/i.test(a.href));
  assert.equal(offsite.length, 0, 'no face sends the reader off-site: ' + offsite.map((a) => a.href).join(' | '));
  const icons = anchors(html).filter((a) => /hyt-card-info--icon/.test(a.tag));
  assert.equal(icons.length, 0, 'no second route to the record page: ' + icons.map((a) => a.tag).join(' | '));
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
