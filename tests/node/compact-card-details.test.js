'use strict';
/*
 * The Arabic catalogue's card has an in-site details route.
 *
 * The Arabic catalogue is a second catalogue: its rows come from providers the English catalogue
 * does not carry, so a card there is the compact card. That card used to carry exactly two anchors,
 * the title and its one button, and both left for the provider's own site - a reader whose language
 * is Arabic could not see a row's details before being sent off the site.
 *
 * Now the title and the primary control open the details page with catalog=ar, the provider's
 * address is the deliberate second press, and the details page asks the Arabic list for the row
 * because these rows are in neither the catalogue nor its shards.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/js/catalog-store.js'), 'utf8');
const identity = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/js/job-identity.js'), 'utf8');

function harness(arabicRows) {
  const document = {
    readyState: 'complete', addEventListener() {}, querySelectorAll: () => [], querySelector: () => null,
    getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }),
    body: { appendChild() {} },
  };
  const localStorage = { getItem: () => null, setItem() {} };
  const window = {
    location: { pathname: '/pages/courses.html', search: '' }, localStorage, innerHeight: 900,
    sessionStorage: { getItem: () => null, setItem() {} }, addEventListener() {},
    setTimeout() {}, clearTimeout() {}, dispatchEvent() {},
  };
  const fetch = async (url) => {
    if (String(url).includes('courses-arabic.json')) return { ok: true, json: async () => arabicRows };
    return { ok: true, json: async () => [] };
  };
  const context = vm.createContext({ window, document, localStorage, sessionStorage: window.sessionStorage, fetch, URLSearchParams, console, Promise, setInterval() {}, setTimeout() {}, clearTimeout() {}, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } } });
  vm.runInContext(identity, context, { filename: 'job-identity.js' });
  vm.runInContext(store, context, { filename: 'catalog-store.js' });
  return window;
}

const arabicRow = {
  id: 'ar-almentor-708', compact: true, title: 'كورس كيفية التغلب على إدمان الإنترنت',
  provider: 'Almentor', language: 'Arabic',
  enrollmentUrl: 'https://www.almentor.net/courses/How-to-Overcome-Internet-Addiction',
};

function anchors(html) {
  return [...String(html).matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>/g)].map((m) => ({ href: m[1], tag: m[0] }));
}

test('the Arabic card opens the details page from its title, and the provider from its button', () => {
  const window = harness([arabicRow]);
  const html = window.HYT_CARDS.renderUnifiedCard(arabicRow, 'course');
  const list = anchors(html);
  /* His instruction of 26 December settled what the two controls are: the wide button leaves for the
     provider and names the kind, and the compact card's route to our record is its title - the button
     that used to open the record is gone from a compact card. So this counts ONE details anchor, not
     the two it used to count, and it checks that the primary control is the one that leaves. */
  const details = list.filter((a) => a.href.includes('details.html'));
  assert.equal(details.length, 1, 'the title is the compact card\'s route to the details page: ' + list.map((a) => a.tag).join(' | '));
  assert.match(details[0].href, /catalog=ar/, 'the details link says which list it came from: ' + details[0].href);
  const primary = list.find((a) => /btn-primary/.test(a.tag));
  assert.ok(primary, 'the card still carries its primary control: ' + html.slice(0, 300));
  assert.match(primary.href, /^https:\/\//, 'and it is the one that leaves for the provider: ' + primary.tag);
  assert.match(primary.tag, /target="_blank"/, 'opening in a new tab: ' + primary.tag);
  const provider = list.find((a) => /^https:\/\//.test(a.href));
  assert.ok(provider, 'the provider is one press away: ' + html.slice(0, 300));
});

test('one Arabic row can be read by id without swapping the list a page is reading', async () => {
  const window = harness([arabicRow]);
  const before = window.HYT_CATALOG.getAllCourses().map((c) => c.id);
  const found = await window.HYT_CATALOG.getArabicCourseById('ar-almentor-708');
  assert.equal(found && found.id, 'ar-almentor-708');
  assert.strictEqual(await window.HYT_CATALOG.getArabicCourseById('no-such-row'), null);
  /* reading one row must not put the Arabic list into the pool every other surface reads */
  assert.deepEqual(window.HYT_CATALOG.getAllCourses().map((c) => c.id), before, 'the pool is untouched by a one-row read');
});

test('the details page asks the Arabic list when the link says catalog=ar', () => {
  const page = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/pages/details.html'), 'utf8');
  assert.match(page, /const catalogueView = params\.get\('catalog'\) \|\| params\.get\('edition'\)/, 'the page reads which list the link came from');
  assert.match(page, /catalogueView !== 'ar'/, 'it does not read the English catalogue for an Arabic row');
  assert.match(page, /getArabicCourseById\(id\)/, 'it asks the Arabic list for the row before deciding it is missing');
});
