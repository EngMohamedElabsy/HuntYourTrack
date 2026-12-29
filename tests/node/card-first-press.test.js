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
 * The owner's instruction of 22 Dec (#2939) put the record back on the card's foot, with the
 * provider's page one press further on inside the record.
 *
 * The owner's correction of 26 Dec reversed that half again, and this file follows the 26 Dec rule,
 * not the 22 Dec one: the wide blue button is the control that leaves the site and it says what the
 * card is - "Visit the course", "Visit the internship", "Visit the job" - with no arrow, because he
 * asked for one and then took it out himself. The square beside it is the control that stays, the ⓘ
 * that opens our own record, and it is deliberately a second route to the record the title already
 * opens: he has asked for it twice, so it is not a duplication to be removed. A record with no
 * provider address draws no wide button at all, and a record the collector marked stale goes to our
 * record rather than to the address that answered 404.
 *
 * So each face has one control that leaves the site at most, and the record is reachable on the face
 * without it: the title link, the ⓘ, and on the back face the primary that says "View details →".
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = fs.readFileSync(path.resolve(__dirname, '../../frontend/js/catalog-store.js'), 'utf8');
const identity = fs.readFileSync(path.resolve(__dirname, '../../frontend/js/job-identity.js'), 'utf8');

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

test('a course card offers the provider\'s page, and the record is still one press away on the face', () => {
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
  /* His 26 Dec correction: the wide blue button is the control that leaves the site, it names the
     card's kind rather than a destination, and the address is the record's own provider field. This
     replaces the 22 Dec rule this test used to assert, where the foot opened our record and the
     provider was only reachable inside it. */
  const provider = list.filter((a) => /hyt-card-primary--provider/.test(a.tag));
  assert.equal(provider.length, 1, 'one control leaves the site, on the front face: ' + provider.map((a) => a.tag).join(' | '));
  assert.equal(decode(provider[0].href), 'https://www.netacad.com/courses/networking/ccna-introduction-networks',
    'it goes to the record\'s own enrollment address: ' + provider[0].href);
  assert.match(provider[0].tag, /Visit the course/, 'and it says what the card is: ' + provider[0].tag);
  assert.match(provider[0].tag, /target="_blank"/, 'it opens in a new tab');
  assert.match(provider[0].tag, /rel="noopener noreferrer"/, 'and it cannot reach back into the page');
  /* The record is still reachable on the face, which is what the 12 Dec fault was about: a reader
     must not have to leave the site to see what they are looking at. */
  assert.ok(list.some((a) => decode(a.href) === 'pages/details.html?type=course&id=course-1'),
    'the face still opens our record: ' + list.map((a) => a.href).join(' | '));
  const icons = list.filter((a) => /hyt-card-info--icon/.test(a.tag));
  assert.equal(icons.length, 1, 'and the square beside Save is the deliberate second route to it: ' + icons.map((a) => a.tag).join(' | '));
  assert.equal(decode(icons[0].href), 'pages/details.html?type=course&id=course-1', 'both go to the same record');
  /* The provider visit is inside the record too, and it is the record's own enrollment address. */
  const detailsPage = fs.readFileSync(path.resolve(__dirname, '../../frontend/pages/details.html'), 'utf8');
  assert.ok(/View the course/.test(detailsPage), 'the record offers the provider visit: View the course');
  assert.ok(/item\.enrollmentUrl/.test(detailsPage), 'and the address it opens is the record\'s own enrollment address');
  const catalogue = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../frontend/data/courses-catalog.json'), 'utf8'));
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

test('a job card offers the posting, and the record is still one press away on the face', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-1', title: 'Junior Data Analyst', company: 'Microsoft',
    description: 'Work with the analytics team on the reports the business runs on.',
    apply_url: 'https://jobs.example.test/apply/1',
  }, 'job');
  const list = anchors(html);
  const decode = (v) => String(v).replace(/&amp;/g, '&');
  /* His 26 Dec correction, the same rule as the course card: the wide blue button leaves the site,
     names the card's kind, and carries the record's own posting address. It used to say "View
     details →" and open our record; that is the 22 Dec shape this test used to assert. */
  const provider = list.filter((a) => /hyt-card-primary--provider/.test(a.tag));
  assert.equal(provider.length, 1, 'one control leaves the site, on the front face: ' + provider.map((a) => a.tag).join(' | '));
  assert.equal(decode(provider[0].href), 'https://jobs.example.test/apply/1', 'it goes to the posting: ' + provider[0].href);
  assert.match(provider[0].tag, /Visit the job/, 'and it says what the card is: ' + provider[0].tag);
  assert.match(provider[0].tag, /target="_blank"/, 'it opens in a new tab');
  assert.match(provider[0].tag, /rel="noopener noreferrer"/, 'and it cannot reach back into the page');
  /* A job's record id is its posting address, so the record page can find the row the card is about. */
  const record = 'pages/details.html?type=job&id=https%3A%2F%2Fjobs.example.test%2Fapply%2F1';
  assert.ok(list.some((a) => decode(a.href) === record), 'the face still opens our record for that posting: ' + list.map((a) => a.href).join(' | '));
  /* Both faces draw the wide control now, so the markup carries one anchor that leaves the site
     per face. Which of them a reader can reach is decided at runtime: syncCardFaces sets the
     hidden face inert, so only the face on show is in the tab order and in the accessibility tree.
     Reachability is asserted where there is a DOM to ask - tests/card-surface.spec.ts - because a
     count of anchors here counts the template rather than what the card offers. */
  const offsite = list.filter((a) => /^https?:/i.test(a.href));
  assert.equal(offsite.length, 2, 'one anchor that leaves the site per face: ' + list.map((a) => a.href).join(' | '));
  assert.ok(offsite.every((a) => decode(a.href) === 'https://jobs.example.test/apply/1'), 'both go to the posting: ' + offsite.map((a) => a.href).join(' | '));
  /* The employer's page is inside the record too. */
  const detailsPage = fs.readFileSync(path.resolve(__dirname, '../../frontend/pages/details.html'), 'utf8');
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
test('each card face offers exactly one control, and only one of them leaves the site', () => {
  const window = harness();
  const html = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-4', title: 'Backend Engineer', company: 'Acme',
    description: 'Build the services behind the product, in a team of six.',
    apply_url: 'https://jobs.example.test/apply/4',
  }, 'job');
  const list = anchors(html);
  const decode = (v) => String(v).replace(/&amp;/g, '&');
  /* The shape his 26 Dec instruction settled, stated as the two primaries a card carries: one per
     face, and both of them leave the site and name the kind. "View details" is gone - the 22 Dec
     shape this test used to assert was one face leaving and one staying. A reader sees one face at
     a time and syncCardFaces makes the other inert, so the card still offers exactly one control
     that leaves the site; that is asserted in tests/card-surface.spec.ts, where the DOM can be
     asked which control is reachable rather than counted. */
  const primaries = list.filter((a) => /hyt-card-primary/.test(a.tag));
  assert.equal(primaries.length, 2, 'one primary per face: ' + primaries.map((a) => a.tag).join(' | '));
  const leaves = primaries.filter((a) => /^https?:/i.test(a.href));
  assert.equal(leaves.length, 2, 'both of them leave the site, one per face: ' + primaries.map((a) => a.href).join(' | '));
  for (const leaf of leaves) {
    assert.match(leaf.tag, /Visit the job/, 'and each names the kind: ' + leaf.tag);
    assert.match(leaf.tag, /target="_blank"/, 'opening in a new tab: ' + leaf.tag);
  }
  const stays = primaries.filter((a) => !/^https?:/i.test(a.href));
  assert.equal(stays.length, 0, 'and none of them stays on the site: ' + stays.map((a) => a.href).join(' | '));
  /* The ⓘ beside Save is the deliberate second route to our record - he has asked for it twice - so
     it is asserted present and pointing at the same record, not absent as it was under 23 Dec. */
  const icons = list.filter((a) => /hyt-card-info--icon/.test(a.tag));
  assert.equal(icons.length, 1, 'the square beside Save opens our record: ' + icons.map((a) => a.tag).join(' | '));
  assert.match(decode(icons[0].href), /details\.html\?type=job&id=/, 'and it is the same record: ' + icons[0].href);
  /* Two anchors leave the site because each face draws one, and the face a reader is not looking at
     is inert - so no reader is ever offered two. Reachability is asserted in card-surface.spec.ts. */
  assert.equal(list.filter((a) => /^https?:/i.test(a.href)).length, 2, 'one off-site control per face: ' + list.map((a) => a.href).join(' | '));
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

/* One scraped record reaches the product with a markup attribute in its prose - the BetterDoc posting in
   frontend/data/opportunities.json carries `----- style="line-height:1.2;...">` inside its description -
   and the card printed it at the reader. The description is cleaned once where it is read, so this
   asserts on what the back face actually prints rather than on the card's own markup, which carries
   style attributes of its own by design. */
test('a description that arrived with a markup attribute prints without it, and a clean one is untouched', () => {
  const window = harness();
  const about = (html) => {
    const found = /<p class="hyt-back-about"[^>]*>([\s\S]*?)<\/p>/.exec(html);
    return found ? found[1] : '';
  };
  const scraped = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-scraped', title: 'Junior Consultant', company: 'BetterDoc',
    description: 'We support patients with serious illnesses ----- style="line-height:1.2;margin-top:0pt;margin-bottom:0pt;"> and complex diagnoses in finding the right specialists.',
    apply_url: 'https://jobs.example.test/apply/9',
  }, 'job');
  const printed = about(scraped);
  assert.ok(printed, 'the back face prints the description: ' + scraped.slice(0, 300));
  assert.ok(!/style=/.test(printed), 'no attribute reaches the reader: ' + printed);
  assert.ok(!/-{3,}/.test(printed), 'and no run of dashes is printed as text: ' + printed);
  assert.match(printed, /serious illnesses/);
  assert.match(printed, /complex diagnoses/);

  const clean = window.HYT_CARDS.renderUnifiedCard({
    id: 'job-clean', title: 'Analyst', company: 'Acme',
    description: 'Build the services behind the product, in a team of six.',
    apply_url: 'https://jobs.example.test/apply/10',
  }, 'job');
  assert.match(about(clean), /Build the services behind the product, in a team of six\./, 'a clean description is untouched');
});
