'use strict';
/*
 * What the back of a card says, and how it says it.
 *
 * The owner's brief of 14 Dec: the back is a summary a person can act on. Skills are chips he can
 * scan - "Python in a blue circle" was his example - rather than a comma list; the record's length
 * and its weekly hours are two facts, because the catalogue states them in one string; and a record
 * that carries nothing beyond its title says so instead of rendering an empty panel.
 *
 * These hold the rendering rules, not the copy: every fact printed here comes off the record.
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

function backOf(window, record) {
  const html = window.HYT_CARDS.renderUnifiedCard(record, record.type || 'course');
  const start = html.indexOf('hyt-3d-back');
  return html.slice(start);
}

test('skills are one chip each, coloured by the skill', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-chips', title: 'Python for Data', provider: 'IBM', skills: ['Python', 'SQL', 'Machine Learning'] });
  const chips = back.match(/<span class="hyt-back-chip"[^>]*>/g) || [];
  assert.equal(chips.length, 3, 'one chip per skill: ' + chips.join(' | '));
  assert.match(chips[0], /--chip-hue:\d+/, 'each chip carries its own hue');
  assert.match(back, />Python</, 'the skill name is the chip');
  assert.ok(!/Python, SQL/.test(back), 'no comma list is printed next to the chips');
});

test('the record length and its hours are two facts, not one string', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-hours', title: 'Leadership', provider: 'Coursera', duration: '4 weeks of study, 2-3 hours/week' });
  assert.match(back, /Length<\/em><b>4 weeks of study/, 'the length is its own fact: ' + back.slice(0, 400));
  assert.match(back, /Hours<\/em><b>2-3 hours\/week/, 'the weekly hours are their own fact');
});

test('a record with a plain duration prints one Duration fact and invents nothing', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-plain', title: 'Short Course', provider: 'IBM', duration: '2 hours' });
  assert.match(back, /Duration<\/em><b>2 hours/, 'the duration is printed as it stands');
  assert.ok(!/Hours<\/em>/.test(back), 'no hours fact is invented');
});

test('a record with nothing beyond its title says so', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-bare', title: 'Bare Record', provider: 'Nobody' });
  assert.match(back, /no more detail on this record yet/i, 'the back states the gap: ' + back.slice(-400));
});
